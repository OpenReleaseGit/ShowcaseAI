// Using the app. Windows gives real mouse and keyboard input only to the desktop a person is looking at, so on a hidden
// one the app is asked directly: press this button, pick this item, take this text. What offers no such thing gets the
// messages a mouse would have caused. When the stage is on the person's screen, the real mouse and keys are used.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Automation;

namespace Showcase
{
    using Bag = Dictionary<string, object>;

    public class Hands
    {
        readonly Screen film; readonly Eyes eyes; IntPtr held = IntPtr.Zero;
        public Hands(Screen film, Eyes eyes) { this.film = film; this.eyes = eyes; }
        // A button that opens a dialog only returns once that dialog is closed, so nobody waits for it.
        static bool Ask(Action f) { Exception bad = null; var t = Task.Run(() => { try { f(); } catch (Exception e) { bad = e; } }); if (t.Wait(1200) && bad != null) { if (bad is ElementNotEnabledException) throw new Exception("That item is disabled right now."); return false; } return true; }
        static T Way<T>(AutomationElement e, AutomationPattern p) where T : BasePattern => Eyes.Within(1500, () => e.TryGetCurrentPattern(p, out object o) ? (T)o : null, null);

        public Bag Bring(int n) { if (eyes.Picks.ContainsKey(n)) return new Bag(); var e = eyes.Of(n); var s = Way<ScrollItemPattern>(e, ScrollItemPattern.Pattern); if (s != null) Ask(() => s.ScrollIntoView()); return new Bag(); }

        // The classic text box is a window of its own. Letters are sent to it the way a keyboard would.
        IntPtr box = IntPtr.Zero; int boxOf = -1; AutomationElement boxed;
        IntPtr BoxOf(AutomationElement e, int n)
        {
            if (boxOf == n && ReferenceEquals(boxed, e)) return box; boxOf = n; boxed = e; var h = (IntPtr)Eyes.Within(1500, () => e.Current.NativeWindowHandle, 0); string c = h == IntPtr.Zero ? "" : Win.ClassOf(h);
            return box = c.IndexOf("Edit", StringComparison.OrdinalIgnoreCase) >= 0 && (Win.Style(h) & 0x800) == 0 ? h : IntPtr.Zero;
        }
        public Bag Act(Bag q)
        {
            int num = Program.Num(q, "ref", 0);
            if (eyes.Picks.TryGetValue(num, out var pick))
            {
                // An open menu looks for the real pointer, which is elsewhere. It is told which entry is meant, and Enter takes it.
                if (film.Front) { Press(pick.R.X + pick.R.Width / 2, pick.R.Y + pick.R.Height / 2); return new Bag(); }
                Win.SendMessageTimeoutW(pick.H, 0x1E5, (IntPtr)pick.At, IntPtr.Zero, 2, 800, out _); Thread.Sleep(160); if (Program.Str(q, "do") != "hover") Key("Enter"); return new Bag();
            }
            var e = eyes.Of(num); string what = Program.Str(q, "do"), text = Program.Str(q, "text");
            if (!film.Front && (what == "value" || what == "empty"))
            {
                var h = BoxOf(e, num);
                if (h != IntPtr.Zero && what == "empty") { Focus(e, -1, -1); Win.SendMessageTimeoutW(h, 0xB1, IntPtr.Zero, (IntPtr)(-1), 2, 800, out _); Win.SendMessageTimeoutW(h, 0x303, IntPtr.Zero, IntPtr.Zero, 2, 800, out _); return new Bag(); }
                if (h != IntPtr.Zero && text != "") { char ch = text[text.Length - 1]; Win.PostMessageW(h, 0x102, (IntPtr)(ch == '\n' ? '\r' : ch), (IntPtr)1); return new Bag { ["took"] = true }; }
            }
            var b = Eyes.Within(2000, () => e.Current.BoundingRectangle, System.Windows.Rect.Empty); int x = b.IsEmpty ? -1 : (int)(b.X + b.Width / 2), y = b.IsEmpty ? -1 : (int)(b.Y + b.Height / 2);
            if (what == "click") Click(e, x, y);
            else if (what == "double") { if (film.Front) { Press(x, y); Press(x, y); } else { var i = Way<InvokePattern>(e, InvokePattern.Pattern); if (i == null || !Ask(() => i.Invoke())) { Post(x, y, 0x201, 1); Post(x, y, 0x202, 0); Post(x, y, 0x203, 1); Post(x, y, 0x202, 0); } } }
            else if (what == "focus") Focus(e, x, y);
            else if (what == "empty") { Focus(e, x, y); var v = Way<ValuePattern>(e, ValuePattern.Pattern); if (v == null || !Ask(() => { if (!v.Current.IsReadOnly) v.SetValue(""); })) { Send(e, 0xB1, IntPtr.Zero, (IntPtr)(-1)); Send(e, 0x303, IntPtr.Zero, IntPtr.Zero); } }
            else if (what == "value")
            {
                // The text so far, one letter more each time. True when the app took it, so the caller knows whether to send keys instead.
                var v = Way<ValuePattern>(e, ValuePattern.Pattern); bool ok = !film.Front && v != null && Ask(() => { if (v.Current.IsReadOnly) throw new InvalidOperationException(); v.SetValue(text); }); return new Bag { ["took"] = ok };
            }
            else if (what == "choose") Choose(e, text, x, y);
            else if (what == "scroll")
            {
                double by = Program.Num(q, "by", 300); var at = e; ScrollPattern s = null; for (int i = 0; i < 12 && at != null; i++) { var p = Way<ScrollPattern>(at, ScrollPattern.Pattern); if (p != null && Eyes.Within(800, () => p.Current.VerticallyScrollable, false)) { s = p; break; } at = Eyes.Within(800, () => TreeWalker.ControlViewWalker.GetParent(at), null); }
                if (s == null || film.Front) { Wheel(x, y, by); return new Bag(); }
                var box = Eyes.Within(800, () => at.Current.BoundingRectangle, new System.Windows.Rect(0, 0, film.W, film.H)); double view = Math.Max(5, s.Current.VerticalViewSize), from = s.Current.VerticalScrollPercent, whole = box.Height * 100 / view, step = by / Math.Max(1, whole - box.Height) * 100, to = Math.Max(0, Math.Min(100, from + step));
                int n = Math.Max(10, (int)Math.Abs(by) / 24); for (int i = 1; i <= n; i++) { double p = i / (double)n, z = from + (to - from) * (p * p * (3 - 2 * p)); try { s.SetScrollPercent(ScrollPattern.NoScroll, z); } catch { break; } Thread.Sleep(16); }
            }
            else throw new Exception("There is no action called " + what);
            return new Bag();
        }
        void Click(AutomationElement e, int x, int y)
        {
            if (film.Front && x >= 0) { Press(x, y); return; }
            var c = Eyes.Within(1500, () => e.Current.ControlType, null);
            if (c == ControlType.Edit || c == ControlType.Document) { Focus(e, x, y); return; }
            // The classic kinds of window take a mouse's messages at their word, and unlike a request to "invoke", a message
            // never keeps the app busy answering while the dialog it opened is waiting for the next click.
            string kind = x < 0 ? "" : Win.ClassOf(Under(x, y, out _)); bool forms = kind.StartsWith("WindowsForms10"), off = Eyes.Within(800, () => e.Current.IsOffscreen, true);
            if (x >= 0 && !off && (forms && c == ControlType.MenuItem || (forms || kind == "Button") && (c == ControlType.Button || c == ControlType.CheckBox || c == ControlType.RadioButton || c == ControlType.Hyperlink))) { Tapped(x, y); return; }
            // Programs made with Qt or Delphi do as their mouse says too, and asking them would hold them up in the same way.
            if (x >= 0 && !off && (kind.StartsWith("Qt") || kind.Length > 2 && kind[0] == 'T' && char.IsUpper(kind[1]) && char.IsLower(kind[2]))) { Tapped(x, y); return; }
            if (x >= 0 && !off && c == ControlType.MenuItem && Unfold(x, y)) return;
            var ex = Way<ExpandCollapsePattern>(e, ExpandCollapsePattern.Pattern); var state = ex == null ? ExpandCollapseState.LeafNode : Eyes.Within(800, () => ex.Current.ExpandCollapseState, ExpandCollapseState.LeafNode);
            if (ex != null && state != ExpandCollapseState.LeafNode && (c == ControlType.MenuItem || c == ControlType.ComboBox || c == ControlType.SplitButton)) { if (Ask(() => { if (state == ExpandCollapseState.Expanded) ex.Collapse(); else ex.Expand(); })) return; }
            var t = Way<TogglePattern>(e, TogglePattern.Pattern); if (t != null && (c == ControlType.CheckBox || c == ControlType.Button) && Ask(() => t.Toggle())) return;
            var s = Way<SelectionItemPattern>(e, SelectionItemPattern.Pattern); if (s != null && c != ControlType.Button) { Eyes.Within(800, () => { e.SetFocus(); return 0; }, 0); if (Ask(() => s.Select())) return; }
            var i = Way<InvokePattern>(e, InvokePattern.Pattern); if (i != null && Ask(() => i.Invoke())) return;
            if (x < 0) throw new Exception("That item has no place on the screen."); Post(x, y, 0x200, 0); Post(x, y, 0x201, 1); Thread.Sleep(50); Post(x, y, 0x202, 0);
        }
        // The classic menu bar belongs to Windows, which opens it for the keyboard without asking where the pointer is.
        bool Unfold(int x, int y)
        {
            var top = film.Windows().AsEnumerable().Reverse().FirstOrDefault(w => !w.Menu && Win.GetMenu(w.H) != IntPtr.Zero && x >= w.R.L && x < w.R.R && y >= w.R.T && y < w.R.B); if (top == null) return false;
            IntPtr menu = Win.GetMenu(top.H); int n = Win.GetMenuItemCount(menu), at = -1; for (int i = 0; i < n; i++) if (Win.GetMenuItemRect(top.H, menu, (uint)i, out var r) && x >= r.L && x < r.R && y >= r.T && y < r.B) { at = i; break; } if (at < 0) return false;
            if (film.Windows().Any(w => w.Menu)) { Key("Escape"); Key("Escape"); Thread.Sleep(120); }
            Win.PostMessageW(top.H, 0x112, (IntPtr)0xF100, IntPtr.Zero); Thread.Sleep(150); for (int i = 0; i < at; i++) { Key("ArrowRight"); Thread.Sleep(20); } Thread.Sleep(60); Key("Enter"); return true;
        }
        void Tapped(int x, int y) { Post(x, y, 0x200, 0); Thread.Sleep(30); Post(x, y, 0x201, 1); Thread.Sleep(50); Post(x, y, 0x202, 0); }
        void Focus(AutomationElement e, int x, int y)
        {
            if (film.Front && x >= 0) { Press(x, y); return; }
            bool ok = Eyes.Within(1200, () => { e.SetFocus(); return e.Current.HasKeyboardFocus; }, false); if (!ok && x >= 0) { Post(x, y, 0x201, 1); Post(x, y, 0x202, 0); }
        }
        void Choose(AutomationElement e, string text, int x, int y)
        {
            var ex = Way<ExpandCollapsePattern>(e, ExpandCollapsePattern.Pattern); if (ex != null) Ask(() => ex.Expand()); else Click(e, x, y); Thread.Sleep(500);
            var all = Eyes.Within(3000, () => e.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ListItem)).Cast<AutomationElement>().Select(o => (o, o.Current.Name)).ToList(), new List<(AutomationElement, string)>());
            var hit = all.FirstOrDefault(o => string.Equals(o.Item2.Trim(), text.Trim(), StringComparison.OrdinalIgnoreCase)); if (hit.Item1 == null) { if (ex != null) Ask(() => ex.Collapse()); throw new Exception("\"" + text + "\" is not one of the options" + (all.Count > 0 ? ": " + string.Join(", ", all.Take(8).Select(o => o.Item2)) : "") + "."); }
            var s = Way<SelectionItemPattern>(hit.Item1, SelectionItemPattern.Pattern); if (s != null) Ask(() => s.Select()); Thread.Sleep(250); if (ex != null) Ask(() => ex.Collapse());
        }
        static void Send(AutomationElement e, uint m, IntPtr w, IntPtr l) { int h = Eyes.Within(800, () => e.Current.NativeWindowHandle, 0); if (h != 0) Win.SendMessageTimeoutW((IntPtr)h, m, w, l, 2, 500, out _); }

        // ---------- A mouse and a keyboard ----------
        IntPtr Under(int x, int y, out POINT p)
        {
            p = new POINT { X = x, Y = y }; var top = film.Windows().AsEnumerable().Reverse().FirstOrDefault(w => x >= w.R.L && x < w.R.R && y >= w.R.T && y < w.R.B); if (top == null) return IntPtr.Zero;
            for (IntPtr h = top.H; ;) { var q = new POINT { X = x, Y = y }; Win.ScreenToClient(h, ref q); var c = Win.ChildWindowFromPointEx(h, q, 7); if (c == IntPtr.Zero || c == h) { p = q; return h; } h = c; }
        }
        static IntPtr Pack(int x, int y) => (IntPtr)((y << 16) | (x & 0xFFFF));
        void Post(int x, int y, uint m, int w)
        {
            POINT p; IntPtr h; if (held != IntPtr.Zero && m != 0x201 && m != 0x204) { h = held; p = new POINT { X = x, Y = y }; Win.ScreenToClient(h, ref p); } else h = Under(x, y, out p); if (h == IntPtr.Zero) return;
            if (m == 0x201 || m == 0x203 || m == 0x204) { held = h; Eyes.Within(400, () => Win.SetForegroundWindow(h), false); } if (m == 0x202 || m == 0x205) held = IntPtr.Zero; Win.PostMessageW(h, m, (IntPtr)w, Pack(p.X, p.Y));
        }
        void Wheel(int x, int y, double by) { for (int left = (int)Math.Round(-by / 100.0 * 120), n = 0; Math.Abs(left) >= 40 && n < 40; n++) { int d = Math.Max(-120, Math.Min(120, left)); left -= d; Mouse("wheel", x, y, -d); Thread.Sleep(45); } }
        void Real(int x, int y, int flags, int data = 0) { var i = new INPUT { type = 0, mouse = new MOUSEINPUT { dx = (int)((x * 65535L + film.ScreenW / 2) / Math.Max(1, film.ScreenW - 1)), dy = (int)((y * 65535L + film.ScreenH / 2) / Math.Max(1, film.ScreenH - 1)), flags = flags | 0x8001, data = data } }; Win.SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT))); }
        void Press(int x, int y) { Real(x, y, 0); Thread.Sleep(20); Real(x, y, 2); Thread.Sleep(50); Real(x, y, 4); }
        public Bag Mouse(string type, int x, int y, int dy)
        {
            if (film.Front) Real(x, y, type == "down" ? 2 : type == "up" ? 4 : type == "rdown" ? 8 : type == "rup" ? 16 : type == "wheel" ? 0x800 : 0, type == "wheel" ? -dy : 0);
            else if (type == "wheel") { var h = Under(x, y, out _); if (h != IntPtr.Zero) Win.PostMessageW(h, 0x20A, (IntPtr)(-dy << 16), Pack(x, y)); }
            else Post(x, y, type == "down" ? 0x201u : type == "up" ? 0x202u : type == "rdown" ? 0x204u : type == "rup" ? 0x205u : 0x200u, type == "rdown" ? 2 : type == "down" || (type == "move" && held != IntPtr.Zero) ? 1 : 0);
            return new Bag();
        }
        IntPtr Focused(out int tid)
        {
            var top = film.Windows().AsEnumerable().Reverse().FirstOrDefault(w => w.Class != "tooltips_class32" && Win.IsWindowEnabled(w.H)); tid = 0; if (top == null) return IntPtr.Zero; tid = Win.GetWindowThreadProcessId(top.H, out _);
            var g = new GUITHREADINFO(); g.cb = Marshal.SizeOf(g); if (Win.GetGUIThreadInfo(tid, ref g)) { if (g.menuOwner != IntPtr.Zero) return g.menuOwner; if (g.focus != IntPtr.Zero) return g.focus; if (g.active != IntPtr.Zero) return g.active; } return top.H;
        }
        static readonly Dictionary<string, byte> Named = new Dictionary<string, byte>(StringComparer.OrdinalIgnoreCase) { ["Enter"] = 0x0D, ["Tab"] = 9, ["Escape"] = 0x1B, ["Esc"] = 0x1B, ["Backspace"] = 8, ["Delete"] = 0x2E, ["Insert"] = 0x2D, ["Space"] = 0x20, ["Home"] = 0x24, ["End"] = 0x23, ["PageUp"] = 0x21, ["PageDown"] = 0x22, ["ArrowLeft"] = 0x25, ["ArrowUp"] = 0x26, ["ArrowRight"] = 0x27, ["ArrowDown"] = 0x28 };
        static byte Code(string k) { if (Named.TryGetValue(k, out byte v)) return v; if (k.Length > 1 && (k[0] == 'F' || k[0] == 'f') && int.TryParse(k.Substring(1), out int n) && n > 0 && n < 25) return (byte)(0x6F + n); if (k.Length == 1) return (byte)(Win.VkKeyScanW(k[0]) & 0xFF); throw new Exception("There is no key called " + k); }
        public Bag Key(string key)
        {
            var parts = key.Length > 1 ? key.Split(new[] { '+' }, StringSplitOptions.RemoveEmptyEntries) : new[] { key }; var mods = parts.Take(parts.Length - 1).Select(m => m == "Control" || m == "Ctrl" ? (byte)0x11 : m == "Shift" ? (byte)0x10 : m == "Alt" ? (byte)0x12 : throw new Exception("There is no key called " + m)).ToList(); byte vk = Code(parts.Last());
            if (film.Front) { foreach (var m in mods) Tap(m, false); Tap(vk, false); Thread.Sleep(30); Tap(vk, true); foreach (var m in mods.AsEnumerable().Reverse()) Tap(m, true); return new Bag(); }
            if (mods.Count == 0 && key.Length == 1) return Text(key);
            var h = Focused(out int tid); if (h == IntPtr.Zero) throw new Exception("There is no window to type into."); uint scan = Win.MapVirtualKeyW(vk, 0) << 16; if (vk >= 0x21 && vk <= 0x2E) scan |= 1 << 24; bool alt = mods.Contains(0x12); int me = Win.GetCurrentThreadId(); byte[] was = new byte[256], down = new byte[256];
            // Which of Ctrl, Shift and Alt are held is something a window looks up, so it is set where it looks.
            bool tied = mods.Count > 0 && Win.AttachThreadInput(me, tid, true); if (tied) { Win.GetKeyboardState(was); Array.Copy(was, down, 256); foreach (var m in mods) down[m] = 0x80; Win.SetKeyboardState(down); }
            Win.PostMessageW(h, alt ? 0x104u : 0x100u, (IntPtr)vk, (IntPtr)(int)(scan | 1 | (alt ? 1u << 29 : 0))); Thread.Sleep(tied ? 90 : 25); Win.PostMessageW(h, alt ? 0x105u : 0x101u, (IntPtr)vk, (IntPtr)unchecked((int)(scan | 0xC0000001)));
            if (tied) { Thread.Sleep(30); Win.SetKeyboardState(was); Win.AttachThreadInput(me, tid, false); } return new Bag();
        }
        static void Tap(byte vk, bool up) { var i = new INPUT { type = 1, key = new KEYBDINPUT { vk = vk, scan = (short)Win.MapVirtualKeyW(vk, 0), flags = (up ? 2 : 0) | (vk >= 0x21 && vk <= 0x2E ? 1 : 0) } }; Win.SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT))); }
        public Bag Text(string text)
        {
            if (film.Front) { foreach (char c in text) { var d = new INPUT { type = 1, key = new KEYBDINPUT { scan = (short)c, flags = 4 } }; var u = d; u.key.flags = 6; Win.SendInput(2, new[] { d, u }, Marshal.SizeOf(typeof(INPUT))); } return new Bag(); }
            var h = Focused(out _); if (h == IntPtr.Zero) throw new Exception("There is no window to type into."); foreach (char c in text) Win.PostMessageW(h, 0x102, (IntPtr)(c == '\n' ? '\r' : c), (IntPtr)1); return new Bag();
        }
    }
}
