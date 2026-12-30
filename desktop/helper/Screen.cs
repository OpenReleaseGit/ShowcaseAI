// What the stage looks like. Nobody sees this desktop, so Windows never puts it together as one picture. Every window is
// asked for its own picture instead, and they are laid over each other the way they stand: the app, its dialogs, its menus.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Threading;

namespace Showcase
{
    using Bag = Dictionary<string, object>;

    public class Shown { public IntPtr H; public RECT R; public string Class; public bool Menu; public IntPtr Owner; }

    public unsafe class Screen
    {
        readonly string name; readonly object gate = new object(); readonly HashSet<IntPtr> placed = new HashSet<IntPtr>(); readonly Dictionary<IntPtr, Bitmap> last = new Dictionary<IntPtr, Bitmap>();
        readonly ImageCodecInfo jpeg = ImageCodecInfo.GetImageEncoders().First(x => x.MimeType == "image/jpeg"); readonly EncoderParameters good = new EncoderParameters(1);
        Bitmap now, was; Thread hand; volatile bool rolling, open = true; int fps = 20; long moved = Program.Now; Rectangle touched = Rectangle.Empty; bool blank = true;
        public int W = 1440, H = 810; public readonly int ScreenW, ScreenH; public readonly double Scale; public volatile bool Front; public volatile IntPtr Main;
        public List<Rectangle> Veils = new List<Rectangle>(); // where a key or a password shows; painted over in every picture

        public Screen(string name)
        {
            this.name = name; good.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 91L);
            ScreenW = Win.GetSystemMetrics(0); ScreenH = Win.GetSystemMetrics(1); var dc = Win.GetDC(IntPtr.Zero); Scale = Math.Max(1, Win.GetDeviceCaps(dc, 88) / 96.0); Win.ReleaseDC(IntPtr.Zero, dc);
            // Menus that fade in would be filmed half there.
            foreach (uint a in new uint[] { 0x1003, 0x1005, 0x1007, 0x1013, 0x1017, 0x1019 }) Win.SystemParametersInfoW(a, 0, IntPtr.Zero, 0);
            hand = new Thread(Loop) { IsBackground = true, Priority = ThreadPriority.AboveNormal }; hand.Start();
        }
        public Bag Canvas(int w, int h)
        {
            double k = Math.Min(Scale, Math.Min(ScreenW / (double)w, ScreenH / (double)h)); lock (gate) { W = (int)(w * k) & ~1; H = (int)(h * k) & ~1; now?.Dispose(); was?.Dispose(); now = was = null; placed.Clear(); }
            return new Bag { ["size"] = new[] { W, H } };
        }
        public Bag Roll(bool on, int rate) { fps = Math.Max(4, Math.Min(30, rate)); rolling = on; if (on) lock (gate) { was?.Dispose(); was = null; } return new Bag(); }
        public Bag Fresh() { lock (gate) touched = Rectangle.Empty; return new Bag(); }
        public Bag State()
        {
            // The app may be too busy to be filmed right now; that is no reason to make the caller wait too.
            return new Bag { ["quiet"] = Program.Now - moved, ["blank"] = blank, ["windows"] = Windows().Count, ["list"] = Windows().Select(x => (x.H == Main ? "*" : "") + x.Class + (Win.IsWindowEnabled(x.H) ? "" : " (off)")).ToArray(), ["title"] = Main != IntPtr.Zero ? Win.TextOf(Main) : "", ["changed"] = touched.IsEmpty ? null : new[] { touched.X, touched.Y, touched.Width, touched.Height }, ["front"] = Front };
        }
        public Bag ToFront(bool on)
        {
            IntPtr d = Win.OpenDesktopW(on ? name : "Default", 0, false, Program.ALL); if (!Win.SwitchDesktop(d)) throw new Exception("Windows would not switch the screen."); Win.CloseDesktop(d); Front = on; return new Bag();
        }
        public void Close() { open = false; if (Front) ToFront(false); hand.Join(800); }

        // A link in the app can open a browser or a folder window here. That is not the app: it is closed and never looked at.
        public readonly HashSet<string> Own = new HashSet<string>(StringComparer.OrdinalIgnoreCase); readonly Dictionary<int, bool> strange = new Dictionary<int, bool>(); readonly HashSet<IntPtr> shut = new HashSet<IntPtr>();
        static readonly HashSet<string> Others = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "msedge", "chrome", "firefox", "iexplore", "brave", "opera", "vivaldi", "arc", "explorer", "SystemSettings", "ApplicationFrameHost", "OpenWith" };
        bool Stranger(IntPtr h)
        {
            Win.GetWindowThreadProcessId(h, out int pid); lock (strange)
            {
                if (!strange.TryGetValue(pid, out bool odd)) { string n = ""; try { using var p = System.Diagnostics.Process.GetProcessById(pid); n = p.ProcessName; } catch { } strange[pid] = odd = Others.Contains(n) && !Own.Contains(n); }
                if (odd && Win.ClassOf(h) != "#32768" && shut.Add(h)) Win.PostMessageW(h, 0x10, IntPtr.Zero, IntPtr.Zero); return odd;
            }
        }
        // Everything on this desktop that can be seen, the lowest first.
        public List<Shown> Windows()
        {
            var all = new List<Shown>();
            Win.EnumWindows((h, _) =>
            {
                if (!Win.IsWindowVisible(h) || Win.IsIconic(h)) return true;
                string c = Win.ClassOf(h); if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "IME" || c == "MSCTFIME UI" || c.StartsWith("ForegroundStaging") || c == "ConsoleWindowClass" || c == "PseudoConsoleWindow") return true;
                if (Win.DwmGetInt(h, 14, out int cloak, 4) == 0 && (cloak & 1) != 0) return true; // the app hides it itself
                var r = Win.Seen(h); if (r.W < 3 || r.H < 3) return true;
                if ((Win.ExStyle(h) & 0x80000) != 0 && Win.GetLayeredWindowAttributes(h, out int ck, out byte alpha, out int f) && (f & 2) != 0 && alpha < 20) return true;
                if (Stranger(h)) return true;
                all.Add(new Shown { H = h, R = r, Class = c, Menu = IsMenu(h, c), Owner = Win.GetWindow(h, 4) }); return true;
            }, IntPtr.Zero);
            all.Reverse(); return all;
        }
        // A menu or a list that dropped down: a window without a title that floats above the app's own.
        bool IsMenu(IntPtr h, string c)
        {
            if (c == "#32768" || c == "ComboLBox" || c == "tooltips_class32" || c.Contains("DropDown")) return true; long st = Win.Style(h);
            return Main != IntPtr.Zero && h != Main && (st & 0x80000000L) != 0 && (st & 0xC00000) != 0xC00000 && (Win.ExStyle(h) & 0x8000088L) != 0 && Win.TextOf(h) == "";
        }
        // The app's own window fills the stage. What it opens on top is brought into the picture when it falls outside.
        void Arrange(List<Shown> all)
        {
            var mains = all.Where(x => !x.Menu && x.Owner == IntPtr.Zero && (Win.ExStyle(x.H) & 0x80) == 0 && x.R.W > 120 && x.R.H > 80).ToList();
            if (Main == IntPtr.Zero || !Win.IsWindow(Main) || !Win.IsWindowVisible(Main) || !mains.Any(x => x.H == Main)) Main = mains.OrderByDescending(x => (long)x.R.W * x.R.H).FirstOrDefault()?.H ?? IntPtr.Zero;
            else { var big = mains.OrderByDescending(x => (long)x.R.W * x.R.H).First(); var mine = mains.First(x => x.H == Main); if ((long)big.R.W * big.R.H > 2L * mine.R.W * mine.R.H) Main = big.H; } // a splash screen came first
            foreach (var x in all)
            {
                if (x.Menu || !placed.Add(x.H)) continue;
                Win.GetWindowRect(x.H, out var o); int l = x.R.L - o.L, t = x.R.T - o.T, r = o.R - x.R.R, b = o.B - x.R.B; long st = Win.Style(x.H);
                if (x.H == Main && (st & 0x40000) != 0) { if (Win.IsZoomed(x.H)) Win.ShowWindowAsync(x.H, 9); Win.SetWindowPos(x.H, IntPtr.Zero, -l, -t, W + l + r, H + t + b, 0x4014); }
                else if ((st & 0xC00000) != 0 || x.H == Main) { int w = Math.Min(x.R.W, W), h = Math.Min(x.R.H, H); if (x.H == Main || x.R.L < 0 || x.R.T < 0 || x.R.R > W || x.R.B > H) Win.SetWindowPos(x.H, IntPtr.Zero, (W - w) / 2 - l, (H - h) / 2 - t, 0, 0, 0x4015); }
            }
            placed.RemoveWhere(h => !Win.IsWindow(h)); foreach (var h in last.Keys.Where(h => !Win.IsWindow(h)).ToList()) { last[h].Dispose(); last.Remove(h); }
        }

        void Loop()
        {
            while (open)
            {
                long t0 = Program.Now;
                try { lock (gate) Shoot(); } catch (Exception e) { Program.Say(new Bag { ["ev"] = "out", ["text"] = "camera: " + e.Message }); Thread.Sleep(300); }
                Thread.Sleep((int)Math.Max(8, 1000 / (rolling ? fps : 8) - (Program.Now - t0)));
            }
        }
        void Shoot()
        {
            now ??= new Bitmap(W, H, PixelFormat.Format32bppRgb); var all = Windows(); Arrange(all);
            using (var g = Graphics.FromImage(now))
            {
                if (Front) { var src = Win.GetDC(IntPtr.Zero); var dc = g.GetHdc(); Win.BitBlt(dc, 0, 0, W, H, src, 0, 0, 0x40CC0020); g.ReleaseHdc(dc); Win.ReleaseDC(IntPtr.Zero, src); }
                else
                {
                    g.Clear(Color.FromArgb(32, 35, 42));
                    foreach (var x in all)
                    {
                        if (!Win.GetWindowRect(x.H, out var o) || o.W < 1 || o.H < 1 || o.W > 8000 || o.H > 8000 || o.L >= W || o.T >= H || o.R <= 0 || o.B <= 0) continue;
                        if (!last.TryGetValue(x.H, out var pic) || pic.Width != o.W || pic.Height != o.H) { pic?.Dispose(); last[x.H] = pic = new Bitmap(o.W, o.H, PixelFormat.Format32bppRgb); }
                        using (var pg = Graphics.FromImage(pic)) { var dc = pg.GetHdc(); if (!Win.PrintWindow(x.H, dc, 2)) Win.PrintWindow(x.H, dc, 0); pg.ReleaseHdc(dc); }
                        var part = new Rectangle(x.R.L - o.L, x.R.T - o.T, x.R.W, x.R.H);
                        if (x.H != Main) for (int i = 6; i > 0; i--) using (var b = new SolidBrush(Color.FromArgb(9, 0, 0, 0))) g.FillRectangle(b, x.R.L - i, x.R.T - i + 3, x.R.W + 2 * i, x.R.H + 2 * i); // a soft edge, so a dialog stands off from what is under it
                        g.DrawImage(pic, new Rectangle(x.R.L, x.R.T, x.R.W, x.R.H), part, GraphicsUnit.Pixel);
                    }
                }
                List<Rectangle> veils; lock (Veils) veils = Veils.ToList(); foreach (var v in veils) using (var b = new SolidBrush(Color.FromArgb(150, 155, 165))) g.FillRectangle(b, v);
            }
            var d = Diff(); if (d.IsEmpty && was != null) return;
            // A blinking cursor is not something happening.
            if (was == null || d.Width > 4 || d.Height > 48) { moved = Program.Now; touched = touched.IsEmpty ? d : Rectangle.Union(touched, d); }
            blank = Flat(); if (was == null) was = new Bitmap(W, H, PixelFormat.Format32bppRgb); Copy();
            if (rolling) using (var m = new MemoryStream(300000)) { now.Save(m, jpeg, good); Program.Say(new Bag { ["ev"] = "frame", ["at"] = Program.Now, ["jpg"] = Convert.ToBase64String(m.GetBuffer(), 0, (int)m.Length) }); }
        }
        T With<T>(Bitmap b, ImageLockMode how, Func<BitmapData, T> f) { var d = b.LockBits(new Rectangle(0, 0, W, H), how, PixelFormat.Format32bppRgb); try { return f(d); } finally { b.UnlockBits(d); } }
        void Copy() => With(now, ImageLockMode.ReadOnly, a => With(was, ImageLockMode.WriteOnly, b => { Buffer.MemoryCopy((void*)a.Scan0, (void*)b.Scan0, (long)b.Stride * H, (long)a.Stride * H); return 0; }));
        // The box around everything that is different from the last picture.
        Rectangle Diff() => was == null ? new Rectangle(0, 0, W, H) : With(now, ImageLockMode.ReadOnly, a => With(was, ImageLockMode.ReadOnly, b =>
        {
            int x0 = W, x1 = -1, y0 = H, y1 = -1;
            for (int y = 0; y < H; y++)
            {
                uint* p = (uint*)((byte*)a.Scan0 + (long)y * a.Stride), q = (uint*)((byte*)b.Scan0 + (long)y * b.Stride); int i = 0; ulong* pp = (ulong*)p, qq = (ulong*)q; while (i + 1 < W && *pp == *qq) { pp++; qq++; i += 2; }
                while (i < W && ((p[i] ^ q[i]) & 0xFFFFFF) == 0) i++; if (i >= W) continue;
                int j = W - 1; while (j > i && ((p[j] ^ q[j]) & 0xFFFFFF) == 0) j--; if (i < x0) x0 = i; if (j > x1) x1 = j; if (y < y0) y0 = y; y1 = y;
            }
            return x1 < 0 ? Rectangle.Empty : Rectangle.FromLTRB(x0, y0, x1 + 1, y1 + 1);
        }));
        // One colour nearly everywhere: the app draws in a way that only works on a real screen.
        bool Flat() => With(now, ImageLockMode.ReadOnly, a =>
        {
            var n = new Dictionary<uint, int>(); int all = 0; for (int y = H / 12; y < H; y += Math.Max(1, H / 60)) for (int x = 0; x < W; x += Math.Max(1, W / 80)) { uint c = *(uint*)((byte*)a.Scan0 + (long)y * a.Stride + x * 4L) & 0xFFFFFF; n[c] = n.TryGetValue(c, out int k) ? k + 1 : 1; all++; }
            var top = n.OrderByDescending(x => x.Value).First(); return top.Value > all * 0.997 && (top.Key == 0 || n.Count < 3);
        });
    }
}
