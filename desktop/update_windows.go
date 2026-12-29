// Puts in a new version. The app lives in Program Files, which only an administrator may change, so the installer that
// was downloaded does the work and Windows asks the person first. A copy of this program stays behind to open the app
// again once the installer is done: started from here it runs as the person, not as the administrator.
package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const uninstallKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\ShowcaseAI_is1`

// installed says for whom this copy was installed, as the installer's own switch, or nothing for a copy that wasn't.
func installed(exe string) string {
	for scope, root := range map[string]registry.Key{"/ALLUSERS": registry.LOCAL_MACHINE, "/CURRENTUSER": registry.CURRENT_USER} {
		k, e := registry.OpenKey(root, uninstallKey, registry.QUERY_VALUE)
		if e != nil {
			continue
		}
		dir, _, _ := k.GetStringValue("InstallLocation")
		k.Close()
		if dir != "" && strings.EqualFold(filepath.Clean(dir), filepath.Dir(exe)) {
			return scope
		}
	}
	return ""
}

func notThere(f string) bool { _, e := os.Lstat(f); return os.IsNotExist(e) }

// tidy removes what the portable versions, up to 0.1.1, unpacked. One that is running can't be renamed and stays.
func tidy(data string) {
	old, _ := filepath.Glob(filepath.Join(data, "app-*"))
	for i, o := range old {
		os.Rename(o, filepath.Join(data, fmt.Sprintf("gone-%d-%d", os.Getpid(), i)))
	}
	gone, _ := filepath.Glob(filepath.Join(data, "gone-*"))
	for _, o := range gone {
		os.RemoveAll(o)
	}
}

type updater struct {
	exe, data, scope string
	mu               sync.Mutex
	window           uintptr
}

func (u *updater) opened(window uintptr) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.window = window
}

func (u *updater) env(args []string) (env []string) {
	if u.scope != "" {
		env = append(env, "SHOWCASE_INSTALLED=1")
	}
	if len(args) == 2 && args[0] == "--updated" {
		env = append(env, "SHOWCASE_UPDATED="+args[1])
	}
	if len(args) == 2 && args[0] == "--update-failed" {
		env = append(env, "SHOWCASE_UPDATE_FAILED="+args[1])
	}
	return
}

// answer handles one "SHOWCASE_UPDATE <id> <sha256> <version> <base64 path>" line from the service.
func (u *updater) answer(line string, reply io.Writer) {
	f := strings.Fields(line)
	if len(f) != 5 {
		return
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	path, _ := base64.StdEncoding.DecodeString(f[4])
	file, e := sealed(string(path), f[2])
	if e != nil {
		fmt.Fprintf(reply, "%s changed\n", f[1])
		return
	}
	defer windows.CloseHandle(file)
	setup, e := u.run(string(path))
	if e != nil {
		said := "failed"
		if errors.Is(e, windows.ERROR_CANCELLED) {
			said = "declined"
		}
		fmt.Fprintf(reply, "%s %s\n", f[1], said)
		return
	}
	// From here the installer is waiting for this window to close.
	if e = u.leave(setup, f[3]); e != nil {
		fmt.Fprintln(os.Stderr, e)
	}
	fmt.Fprintf(reply, "%s ok\n", f[1])
	time.Sleep(900 * time.Millisecond) // the page hears about it first
	closeWindow(u.window)
}

// closeWindow closes the window the way a person does. A message to the thread alone, which is what the window's own
// Dispatch and Terminate use, is lost when Windows runs a message loop of its own at that moment, and then the
// installer waits for nothing. A window that doesn't answer at all is not waited for either: the leash ends the service.
func closeWindow(window uintptr) {
	const wmClose = 0x10
	windows.NewLazySystemDLL("user32.dll").NewProc("PostMessageW").Call(window, wmClose, 0, 0)
	time.Sleep(4 * time.Second)
	b := make([]byte, 1<<20)
	os.WriteFile(filepath.Join(stateDir(), "hung.txt"), b[:runtime.Stack(b, true)], 0600) // temporary
	time.Sleep(8 * time.Second)
	os.Exit(0)
}

// sealed opens the installer so that nothing can write to it or replace it while the handle is open, and checks it.
func sealed(path, sum string) (windows.Handle, error) {
	p, e := windows.UTF16PtrFromString(path)
	if e != nil {
		return 0, e
	}
	h, e := windows.CreateFile(p, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil, windows.OPEN_EXISTING, 0, 0)
	if e != nil {
		return 0, e
	}
	hash, buf := sha256.New(), make([]byte, 1<<20)
	for {
		var n uint32
		if e = windows.ReadFile(h, buf, &n, nil); e != nil || n == 0 {
			break
		}
		hash.Write(buf[:n])
	}
	if e != nil || hex.EncodeToString(hash.Sum(nil)) != sum {
		windows.CloseHandle(h)
		return 0, errors.New("changed")
	}
	return h, nil
}

type shellExecuteInfo struct {
	size, mask                    uint32
	window                        uintptr
	verb, file, params, directory *uint16
	show                          int32
	app, list                     uintptr
	class                         *uint16
	key                           uintptr
	hot                           uint32
	icon                          uintptr
	process                       windows.Handle
}

// run starts the installer and returns its process. It blocks while Windows asks for permission.
func (u *updater) run(path string) (windows.Handle, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED|windows.COINIT_DISABLE_OLE1DDE) == nil {
		defer windows.CoUninitialize()
	}
	verb := "runas"
	if u.scope == "/CURRENTUSER" {
		verb = "open"
	}
	w := func(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }
	const noCloseProcess, noAsync = 0x40, 0x100
	i := shellExecuteInfo{mask: noCloseProcess | noAsync, window: u.window, verb: w(verb), file: w(path), params: w("/SILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /LOG " + u.scope), directory: w(filepath.Dir(u.exe)), show: windows.SW_SHOWNORMAL}
	i.size = uint32(unsafe.Sizeof(i))
	if ok, _, e := windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW").Call(uintptr(unsafe.Pointer(&i))); ok == 0 {
		return 0, e
	}
	if i.process == 0 {
		return 0, errors.New("no process")
	}
	return i.process, nil
}

// leave starts the copy that waits for the installer. It is a copy because the installer replaces the original.
func (u *updater) leave(setup windows.Handle, version string) error {
	b, e := os.ReadFile(u.exe)
	if e != nil {
		return e
	}
	after := filepath.Join(u.data, "update", "after.exe")
	if e = os.WriteFile(after, b, 0700); e != nil {
		return e
	}
	if e = windows.SetHandleInformation(setup, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT); e != nil {
		return e
	}
	cmd := exec.Command(after, "--after-update", strconv.FormatUint(uint64(setup), 10), u.exe, version)
	cmd.Dir = u.data
	cmd.SysProcAttr = &syscall.SysProcAttr{AdditionalInheritedHandles: []syscall.Handle{syscall.Handle(setup)}}
	return cmd.Start()
}

func afterUpdate(handle, exe, version string) {
	n, _ := strconv.ParseUint(handle, 10, 64)
	code, said := uint32(1), "--update-failed"
	if _, e := windows.WaitForSingleObject(windows.Handle(n), windows.INFINITE); e == nil && windows.GetExitCodeProcess(windows.Handle(n), &code) == nil && code == 0 {
		said = "--updated"
	}
	cmd := exec.Command(exe, said, version)
	cmd.Dir = filepath.Dir(exe)
	cmd.Start()
}
