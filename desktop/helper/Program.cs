// The virtual desktop. Windows lets a program make desktops of its own next to the one the person sees. This one makes
// such a desktop, runs the app on it and films it there: the person keeps working, and nothing of theirs can get into the
// picture, because their windows live on another desktop.
//
//   stage.exe            the keeper. Makes the desktop, starts itself again on it, and cleans up whatever happens.
//   stage.exe --back     puts the window of Windows Sandbox behind all others, as large as the screen allows.
//   stage.exe --on NAME  the one on that desktop. Takes one command per line on stdin and answers per line on stdout.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace Showcase
{
    using Bag = Dictionary<string, object>;

    public static class Program
    {
        public const uint ALL = 0x10000000; // GENERIC_ALL
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        static readonly object Door = new object();
        static StreamWriter Out;

        public static void Say(Bag b) { string s = Json.Serialize(b); lock (Door) { Out.Write(s); Out.Write('\n'); Out.Flush(); } }
        public static long Now => (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000L;

        [MTAThread]
        static int Main(string[] args)
        {
            try { Win.SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch { }
            if (args.Length == 1 && args[0] == "--back") return Back();
            return args.Length == 2 && args[0] == "--on" ? Actor(args[1]) : Keeper();
        }

        // The virtual machine draws its screen for a window on the person's desktop. It can stay open there without being in
        // the way: behind everything, never minimised, and large, because the screen inside is as large as that window.
        static int Back()
        {
            int w = Win.GetSystemMetrics(0), h = Win.GetSystemMetrics(1), n = 0;
            Win.EnumWindows((win, _) =>
            {
                if (!Win.IsWindowVisible(win) || Win.IsIconic(win) || Win.GetWindow(win, 4) != IntPtr.Zero) return true; Win.GetWindowThreadProcessId(win, out int pid);
                try { if (!Process.GetProcessById(pid).ProcessName.StartsWith("WindowsSandbox", StringComparison.OrdinalIgnoreCase)) return true; } catch { return true; }
                Win.SetWindowPos(win, (IntPtr)1, 0, 0, w, h - 48, 0x4010); n++; return true;
            }, IntPtr.Zero);
            return n > 0 ? 0 : 1;
        }

        // ---------- The keeper ----------
        static int Keeper()
        {
            string name = "Showcase-" + Process.GetCurrentProcess().Id;
            IntPtr stage = Win.CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, ALL, IntPtr.Zero), home = Win.OpenDesktopW("Default", 0, false, ALL);
            if (stage == IntPtr.Zero) { Console.Out.WriteLine("{\"ev\":\"gone\",\"why\":\"Windows would not make a desktop (" + Marshal.GetLastWin32Error() + ").\"}"); return 2; }
            // Everything that starts on the stage joins this job and ends with it, even after a crash.
            IntPtr job = Win.CreateJobObjectW(IntPtr.Zero, null); var l = new JOBLIMITS { flags = 0x2000 }; Win.SetInformationJobObject(job, 9, ref l, Marshal.SizeOf(l));
            var si = new STARTUPINFO { desktop = "WinSta0\\" + name, flags = 0x100, stdin = Win.GetStdHandle(-10), stdout = Win.GetStdHandle(-11), stderr = Win.GetStdHandle(-12) }; si.cb = Marshal.SizeOf(si);
            foreach (var h in new[] { si.stdin, si.stdout, si.stderr }) Win.SetHandleInformation(h, 1, 1);
            var cmd = new StringBuilder("\"" + Process.GetCurrentProcess().MainModule.FileName + "\" --on " + name);
            if (!Win.CreateProcessW(null, cmd, IntPtr.Zero, IntPtr.Zero, true, 0x4 | 0x08000000, IntPtr.Zero, null, ref si, out var pi)) { Console.Out.WriteLine("{\"ev\":\"gone\",\"why\":\"The stage could not start (" + Marshal.GetLastWin32Error() + ").\"}"); return 3; }
            Win.AssignProcessToJobObject(job, pi.process); Win.ResumeThread(pi.thread);
            Win.WaitForSingleObject(pi.process, -1);
            // Whatever went wrong, the person gets their own screen back.
            Win.SwitchDesktop(home); Win.TerminateProcess(pi.process, 0); Win.CloseDesktop(stage);
            return 0;
        }

        // ---------- The one on the stage ----------
        static int Actor(string name)
        {
            ThreadPool.SetMinThreads(24, 24); // an app that does not answer keeps a thread waiting; the next question must not wait for it
            Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false), 1 << 16);
            var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
            var film = new Screen(name); var eyes = new Eyes(film); var hands = new Hands(film, eyes); var crew = new List<Process>();
            // A way back for the person while the stage is on their screen.
            new Thread(() => { Win.RegisterHotKey(IntPtr.Zero, 1, 0x4000 | 2 | 4, 0x7B); while (Win.GetMessageW(out var m, IntPtr.Zero, 0, 0) > 0) if (m.m == 0x312 && film.Front) { film.ToFront(false); Say(new Bag { ["ev"] = "left" }); } }) { IsBackground = true }.Start();
            Say(new Bag { ["ev"] = "ready", ["screen"] = new[] { film.ScreenW, film.ScreenH }, ["scale"] = film.Scale });
            for (string line; (line = input.ReadLine()) != null;)
            {
                Bag q; try { q = Json.Deserialize<Bag>(line); } catch { continue; }
                object id = Get(q, "id"); string op = Str(q, "op");
                // Looking and acting take turns; everything else answers at once.
                if (op == "stop") break;
                try
                {
                    Bag a = op switch
                    {
                        "canvas" => film.Canvas(Num(q, "w", 1440), Num(q, "h", 810)),
                        "open" => Open(q, crew, film),
                        "roll" => film.Roll(Num(q, "on", 1) == 1, Num(q, "fps", 20)),
                        "front" => film.ToFront(Num(q, "on", 1) == 1),
                        "state" => State(film, crew),
                        "fresh" => film.Fresh(),
                        "look" => eyes.Look(),
                        "at" => eyes.At(Num(q, "ref", 0)),
                        "bring" => hands.Bring(Num(q, "ref", 0)),
                        "act" => hands.Act(q),
                        "mouse" => hands.Mouse(Str(q, "type"), Num(q, "x", 0), Num(q, "y", 0), Num(q, "dy", 0)),
                        "key" => hands.Key(Str(q, "key")),
                        "text" => hands.Text(Str(q, "text")),
                        _ => throw new Exception("There is no command called " + op),
                    };
                    a["id"] = id; Say(a);
                }
                catch (Exception e) { Say(new Bag { ["id"] = id, ["error"] = Plain(e) }); }
            }
            film.Close(); foreach (var p in crew) try { if (!p.HasExited) p.Kill(); } catch { }
            Environment.Exit(0); return 0;
        }
        static string Plain(Exception e) => (e is AggregateException a && a.InnerException != null ? a.InnerException : e).Message.Split('\n')[0].Trim();
        public static object Get(Bag b, string k) => b.TryGetValue(k, out var v) ? v : null;
        public static string Str(Bag b, string k) => Get(b, k)?.ToString() ?? "";
        public static int Num(Bag b, string k, int or) { var v = Get(b, k); return v == null ? or : v is bool t ? (t ? 1 : 0) : (int)Math.Round(Convert.ToDouble(v)); }

        static Bag State(Screen film, List<Process> crew)
        {
            int left = 0, code = 0; foreach (var p in crew) try { if (!p.HasExited) left++; else code = p.ExitCode; } catch { }
            var s = film.State(); s["running"] = left; s["code"] = code; return s;
        }

        // Starts a program or a command on the stage. A program started here appears here.
        static Bag Open(Bag q, List<Process> crew, Screen film)
        {
            string path = Str(q, "path"), args = Str(q, "args"), cwd = Str(q, "cwd"), command = Str(q, "command");
            if (path.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase))
            {
                dynamic link = ((dynamic)Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"))).CreateShortcut(path);
                string to = link.TargetPath, extra = link.Arguments, dir = link.WorkingDirectory; if (string.IsNullOrEmpty(to)) throw new Exception("That shortcut leads to a Store app or nowhere. Point to the program itself.");
                path = to; args = (extra + " " + args).Trim(); if (cwd == "" && Directory.Exists(dir)) cwd = dir;
            }
            var si = new ProcessStartInfo { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true };
            if (command != "") { si.FileName = Environment.GetEnvironmentVariable("COMSPEC") ?? "cmd.exe"; si.Arguments = "/d /s /c \"" + command + "\""; }
            else { if (!File.Exists(path)) throw new Exception("That program is not there: " + path); si.FileName = path; si.Arguments = args; }
            film.Own.Add(Path.GetFileNameWithoutExtension(si.FileName)); si.WorkingDirectory = cwd != "" ? cwd : command != "" ? Environment.CurrentDirectory : Path.GetDirectoryName(path);
            if (Get(q, "clean") is bool c && c) si.EnvironmentVariables.Clear();
            if (Get(q, "env") is Bag env) foreach (var kv in env) si.EnvironmentVariables[kv.Key] = kv.Value?.ToString() ?? "";
            // A question about administrator rights could only be answered on the other desktop, so the app runs with the person's own.
            si.EnvironmentVariables["__COMPAT_LAYER"] = "RunAsInvoker";
            Process p; try { p = Process.Start(si); } catch (System.ComponentModel.Win32Exception e) { throw new Exception(e.NativeErrorCode == 740 ? "This program only runs as administrator, which a hidden desktop can't ask for." : e.NativeErrorCode == 193 ? "Windows can't run that file." : e.Message); }
            DataReceivedEventHandler hear = (_, e) => { if (!string.IsNullOrWhiteSpace(e.Data)) Say(new Bag { ["ev"] = "out", ["text"] = e.Data.Length > 400 ? e.Data.Substring(0, 400) : e.Data }); };
            p.OutputDataReceived += hear; p.ErrorDataReceived += hear; p.BeginOutputReadLine(); p.BeginErrorReadLine(); crew.Add(p);
            return new Bag { ["pid"] = p.Id, ["program"] = si.FileName };
        }
    }
}
