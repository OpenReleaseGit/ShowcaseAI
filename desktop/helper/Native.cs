// The parts of Windows this program talks to.
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace Showcase
{
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; public int W => R - L; public int H => B - T; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct STARTUPINFO { public int cb; public string reserved, desktop, title; public int x, y, cx, cy, xc, yc, fill, flags; public short show, cb2; public IntPtr reserved2, stdin, stdout, stderr; }
    [StructLayout(LayoutKind.Sequential)] public struct PROCESS_INFORMATION { public IntPtr process, thread; public int pid, tid; }
    [StructLayout(LayoutKind.Sequential)] public struct GUITHREADINFO { public int cb, flags; public IntPtr active, focus, capture, menuOwner, moveSize, caret; public RECT caretRect; }
    [StructLayout(LayoutKind.Sequential)] public struct JOBLIMITS { public long perProcess, perJob; public int flags; public UIntPtr min, max; public int active; public UIntPtr affinity; public int priority, scheduling; public ulong a, b, c, d, e, f; public UIntPtr m1, m2, m3, m4; }
    [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy, data, flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public short vk, scan; public int flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] public struct INPUT { [FieldOffset(0)] public int type; [FieldOffset(8)] public MOUSEINPUT mouse; [FieldOffset(8)] public KEYBDINPUT key; }

    public static class Win
    {
        public delegate bool EnumProc(IntPtr h, IntPtr p);
        const string U = "user32.dll", K = "kernel32.dll", G = "gdi32.dll";
        [DllImport(U, CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr CreateDesktopW(string name, IntPtr dev, IntPtr mode, int flags, uint access, IntPtr sa);
        [DllImport(U, CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr OpenDesktopW(string name, int flags, bool inherit, uint access);
        [DllImport(U, SetLastError = true)] public static extern bool SwitchDesktop(IntPtr h);
        [DllImport(U)] public static extern bool CloseDesktop(IntPtr h);
        [DllImport(U)] public static extern bool EnumWindows(EnumProc f, IntPtr p);
        [DllImport(U)] public static extern bool IsWindow(IntPtr h);
        [DllImport(U)] public static extern bool IsWindowVisible(IntPtr h);
        [DllImport(U)] public static extern bool IsWindowEnabled(IntPtr h);
        [DllImport(U)] public static extern bool IsIconic(IntPtr h);
        [DllImport(U)] public static extern bool IsZoomed(IntPtr h);
        [DllImport(U)] public static extern bool ShowWindowAsync(IntPtr h, int how);
        [DllImport(U)] public static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport(U)] public static extern IntPtr GetWindow(IntPtr h, int what);
        [DllImport(U)] public static extern IntPtr GetWindowLongPtrW(IntPtr h, int i);
        [DllImport(U)] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
        [DllImport(U)] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
        [DllImport(U)] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport(U, CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
        [DllImport(U, CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
        [DllImport(U, CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")] public static extern IntPtr GetText(IntPtr h, uint m, IntPtr w, StringBuilder l, uint flags, uint ms, out IntPtr result);
        [DllImport(U)] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
        [DllImport(U)] public static extern bool ScreenToClient(IntPtr h, ref POINT p);
        [DllImport(U)] public static extern IntPtr ChildWindowFromPointEx(IntPtr h, POINT p, uint flags);
        [DllImport(U)] public static extern bool GetGUIThreadInfo(int tid, ref GUITHREADINFO i);
        [DllImport(U)] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport(U)] public static extern bool AttachThreadInput(int a, int b, bool on);
        [DllImport(U)] public static extern bool GetKeyboardState(byte[] s);
        [DllImport(U)] public static extern bool SetKeyboardState(byte[] s);
        [DllImport(U)] public static extern uint MapVirtualKeyW(uint code, uint how);
        [DllImport(U)] public static extern short VkKeyScanW(char c);
        [DllImport(U, SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] i, int size);
        [DllImport(U)] public static extern int GetSystemMetrics(int i);
        [DllImport(U)] public static extern IntPtr GetMenu(IntPtr h);
        [DllImport(U)] public static extern int GetMenuItemCount(IntPtr m);
        [DllImport(U)] public static extern bool GetMenuItemRect(IntPtr h, IntPtr m, uint i, out RECT r);
        [DllImport(U)] public static extern uint GetMenuState(IntPtr m, uint i, uint how);
        [DllImport(U, CharSet = CharSet.Unicode)] public static extern int GetMenuStringW(IntPtr m, uint i, StringBuilder s, int n, uint how);
        [DllImport(U)] public static extern IntPtr GetDC(IntPtr h);
        [DllImport(U)] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
        [DllImport(U)] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
        [DllImport(U)] public static extern bool GetLayeredWindowAttributes(IntPtr h, out int key, out byte alpha, out int flags);
        [DllImport(U, CharSet = CharSet.Unicode)] public static extern bool SystemParametersInfoW(uint a, uint b, IntPtr c, uint d);
        [DllImport(U)] public static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
        [DllImport(U)] public static extern int GetMessageW(out MSG m, IntPtr h, uint a, uint b);
        [StructLayout(LayoutKind.Sequential)] public struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public int t; public POINT p; }
        [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int n);
        [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] public static extern int DwmGetInt(IntPtr h, int a, out int r, int n);
        [DllImport(G)] public static extern bool BitBlt(IntPtr to, int x, int y, int w, int h, IntPtr from, int sx, int sy, int op);
        [DllImport(G)] public static extern int GetDeviceCaps(IntPtr dc, int i);
        [DllImport(K)] public static extern int GetCurrentThreadId();
        [DllImport(K)] public static extern IntPtr GetStdHandle(int n);
        [DllImport(K)] public static extern bool SetHandleInformation(IntPtr h, int mask, int flags);
        [DllImport(K, CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CreateProcessW(string app, StringBuilder cmd, IntPtr a, IntPtr b, bool inherit, int flags, IntPtr env, string dir, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
        [DllImport(K)] public static extern int ResumeThread(IntPtr t);
        [DllImport(K)] public static extern int WaitForSingleObject(IntPtr h, int ms);
        [DllImport(K, CharSet = CharSet.Unicode)] public static extern IntPtr CreateJobObjectW(IntPtr a, string n);
        [DllImport(K)] public static extern bool SetInformationJobObject(IntPtr j, int c, ref JOBLIMITS l, int n);
        [DllImport(K)] public static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
        [DllImport(K)] public static extern bool TerminateProcess(IntPtr p, int code);

        public static string ClassOf(IntPtr h) { var s = new StringBuilder(200); GetClassNameW(h, s, 200); return s.ToString(); }
        public static string TextOf(IntPtr h) { var s = new StringBuilder(300); GetText(h, 0x0D, (IntPtr)300, s, 2, 250, out _); return s.ToString(); }
        public static long Style(IntPtr h) => GetWindowLongPtrW(h, -16).ToInt64();
        public static long ExStyle(IntPtr h) => GetWindowLongPtrW(h, -20).ToInt64();
        // What a person sees of a window: without the invisible border Windows 10 and 11 put around it.
        public static RECT Seen(IntPtr h) { GetWindowRect(h, out var w); if (DwmGetWindowAttribute(h, 9, out var r, 16) == 0 && r.W > 0 && r.L >= w.L && r.T >= w.T && r.R <= w.R && r.B <= w.B) return r; return w; }
    }
}
