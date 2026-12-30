// What can be read and used on the stage, from the same source a screen reader has: Windows UI Automation. Everything
// that can be used gets a number, which the hands take.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Automation;

namespace Showcase
{
    using Bag = Dictionary<string, object>;

    public class Eyes
    {
        static readonly Regex Keys = new Regex(@"\b(sk-[\w-]{16,}|sk_(live|test)_\w{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abprs]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+|glpat-[\w-]{16,})");
        readonly Screen film; public List<AutomationElement> Refs = new List<AutomationElement>(); readonly CacheRequest want = new CacheRequest { AutomationElementMode = AutomationElementMode.Full, TreeScope = TreeScope.Element };
        // The entries of an open classic menu, which Windows itself knows: where they are and which one it is.
        public class Pick { public IntPtr H; public int At; public Rectangle R; public string Name; public bool Off; }
        public readonly Dictionary<int, Pick> Picks = new Dictionary<int, Pick>();
        public static string Said(IntPtr menu, int i) { var s = new System.Text.StringBuilder(200); Win.GetMenuStringW(menu, (uint)i, s, 200, 0x400); return Regex.Replace(s.ToString().Split('\t')[0], "&(.)", "$1"); }
        static IntPtr MenuOf(IntPtr h) { Win.SendMessageTimeoutW(h, 0x1E1, IntPtr.Zero, IntPtr.Zero, 2, 500, out var m); return m; }
        readonly Dictionary<IntPtr, int> slow = new Dictionary<IntPtr, int>(); // windows that did not answer, and how often
        public Eyes(Screen film)
        {
            this.film = film;
            foreach (var p in new AutomationProperty[] { AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty, AutomationElement.IsEnabledProperty, AutomationElement.IsOffscreenProperty, AutomationElement.IsPasswordProperty, AutomationElement.AutomationIdProperty, AutomationElement.ClassNameProperty, AutomationElement.NativeWindowHandleProperty, AutomationElement.HelpTextProperty, AutomationElement.HasKeyboardFocusProperty,
                AutomationElement.IsInvokePatternAvailableProperty, AutomationElement.IsValuePatternAvailableProperty, AutomationElement.IsExpandCollapsePatternAvailableProperty, AutomationElement.IsSelectionItemPatternAvailableProperty, AutomationElement.IsTogglePatternAvailableProperty,
                ValuePattern.ValueProperty, ValuePattern.IsReadOnlyProperty, TogglePattern.ToggleStateProperty, SelectionItemPattern.IsSelectedProperty, ExpandCollapsePattern.ExpandCollapseStateProperty }) want.Add(p);
        }
        // Some apps never answer. They get a few seconds, not forever.
        public static T Within<T>(int ms, Func<T> f, T or) { var t = Task.Run(f); try { return t.Wait(ms) ? t.Result : or; } catch (AggregateException) { return or; } }

        static string RoleOf(AutomationElement e)
        {
            var c = e.Cached.ControlType; bool can(AutomationProperty p) => e.GetCachedPropertyValue(p) is bool b && b;
            if (c == ControlType.Button || c == ControlType.SplitButton) return "button"; if (c == ControlType.MenuItem) return "menuitem"; if (c == ControlType.Edit) return "textbox"; if (c == ControlType.ComboBox) return "combobox";
            if (c == ControlType.CheckBox) return "checkbox"; if (c == ControlType.RadioButton) return "radio"; if (c == ControlType.TabItem) return "tab"; if (c == ControlType.Hyperlink) return "link"; if (c == ControlType.Slider) return "slider"; if (c == ControlType.Spinner) return "spinbutton";
            if (c == ControlType.ListItem || c == ControlType.DataItem) return "option"; if (c == ControlType.TreeItem) return "treeitem";
            if (c == ControlType.Document) return can(AutomationElement.IsValuePatternAvailableProperty) && !can(ValuePattern.IsReadOnlyProperty) || e.Cached.ClassName.IndexOf("Edit", StringComparison.OrdinalIgnoreCase) >= 0 ? "textbox" : "";
            if ((c == ControlType.Custom || c == ControlType.Image || c == ControlType.HeaderItem || c == ControlType.Group) && can(AutomationElement.IsInvokePatternAvailableProperty)) return "button";
            return "";
        }
        static string Cut(string s, int n) { s = Regex.Replace(Keys.Replace(s ?? "", "••••"), @"\s+", " ").Trim(); return s.Length > n ? s.Substring(0, n - 1) + "…" : s; }
        static int[] Box(Rectangle r) => new[] { r.X, r.Y, r.Width, r.Height };

        public Bag Look() => Within(14000, LookNow, null) ?? throw new Exception("The app does not answer right now.");
        Bag LookNow()
        {
            var all = film.Windows(); var items = new List<object>(); var refs = new List<AutomationElement>(); var picks = new Dictionary<int, Pick>(); var veils = new List<Rectangle>(); var canvas = new Rectangle(0, 0, film.W, film.H); object popup = null; bool more = false;
            // From the top down. A dialog that keeps the rest from being used is all there is to see.
            var order = all.AsEnumerable().Reverse().Where(x => x.Class != "tooltips_class32").ToList(); var top = order.FirstOrDefault();
            if (top != null && top.H != film.Main) popup = Box(Rectangle.Intersect(canvas, Rectangle.FromLTRB(top.R.L, top.R.T, top.R.R, top.R.B)));
            var used = new List<Rectangle>(); var panes = new List<object>(); var bars = new List<object>();
            foreach (var w in order)
            {
                panes.Add(new Bag { ["rect"] = Box(Rectangle.Intersect(canvas, Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B))), ["on"] = Win.IsWindowEnabled(w.H) });
                // The title bar, also of a window that does not answer.
                if ((Win.Style(w.H) & 0xC00000) == 0xC00000) { var c0 = new POINT(); Win.ScreenToClient(w.H, ref c0); int tall = -c0.Y - w.R.T; if (tall > 8 && tall < 90 * film.Scale) bars.Add(new[] { w.R.L, w.R.T, w.R.R - w.R.L, Math.Min(tall, (int)(34 * film.Scale)) }); }
                if (!Win.IsWindowEnabled(w.H)) continue;
                if (w.Class == "#32768")
                {
                    IntPtr menu = MenuOf(w.H); int n = menu == IntPtr.Zero ? 0 : Win.GetMenuItemCount(menu); bool any = false;
                    for (int i = 0; i < n && i < 90; i++)
                    {
                        uint st = Win.GetMenuState(menu, (uint)i, 0x400); if (st == 0xFFFFFFFF || (st & 0x10) == 0 && (st & 0x800) != 0 || !Win.GetMenuItemRect(IntPtr.Zero, menu, (uint)i, out var q)) continue; var r = Rectangle.FromLTRB(q.L, q.T, q.R, q.B); if (r.Height < 5 || !canvas.IntersectsWith(r)) continue;
                        string name = Cut(Said(menu, i), 90); bool dim = (st & 3) != 0; refs.Add(null); picks[refs.Count] = new Pick { H = w.H, At = i, R = r, Name = name, Off = dim }; any = true;
                        var x = new Bag { ["ref"] = refs.Count, ["role"] = "menuitem", ["name"] = name, ["key"] = "", ["rect"] = Box(Rectangle.Intersect(canvas, r)) }; if (dim) x["disabled"] = true; if ((st & 8) != 0) x["on"] = true; items.Add(x);
                    }
                    if (any) { used.Add(Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B)); break; }
                }
                AutomationElement root = null; AutomationElementCollection found;
                // One window that does not answer is no reason to see nothing at all.
                found = Within(slow.TryGetValue(w.H, out int late) && late > 1 ? 600 : 4000, () => { root = AutomationElement.FromHandle(w.H); using (want.Activate()) return root.FindAll(TreeScope.Descendants, Automation.ControlViewCondition); }, null);
                if (found != null) slow.Remove(w.H); else slow[w.H] = late + 1;
                if (found == null) { items.Add(new Bag { ["role"] = "canvas", ["name"] = "", ["rect"] = Box(Rectangle.Intersect(canvas, Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B))) }); used.Add(Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B)); more = true; continue; }
                string title = Win.TextOf(w.H); if (title != "" && !w.Menu) items.Add(new Bag { ["role"] = "window", ["name"] = Cut(title, 90) });
                Rectangle bar = Rectangle.Empty; var last = Rectangle.Empty; string lastName = "";
                foreach (AutomationElement e in found)
                {
                    if (items.Count > 420) { more = true; break; }
                    try
                    {
                        var c = e.Cached; var b = c.BoundingRectangle; if (b.IsEmpty || double.IsInfinity(b.Width) || b.Width < 3 || b.Height < 3) continue;
                        var r = new Rectangle((int)b.X, (int)b.Y, (int)b.Width, (int)b.Height); if (c.ControlType == ControlType.TitleBar) { bar = r; bars.Add(Box(r)); continue; }
                        if (!bar.IsEmpty && bar.Contains(r) || c.ControlType == ControlType.ScrollBar || c.ControlType == ControlType.Thumb) continue;
                        if (r.Bottom < w.R.T + 48 * film.Scale && Regex.IsMatch(c.AutomationId ?? "", "^(Minimize|Maximize|Restore|Close)$")) continue;
                        if (r.Height < 30 && (c.AutomationId == "Minimize" || c.AutomationId == "Maximize" || c.AutomationId == "Close" || c.AutomationId == "SmallIncrement" || c.AutomationId == "SmallDecrement" || c.AutomationId == "LargeIncrement" || c.AutomationId == "LargeDecrement")) continue;
                        string role = RoleOf(e), name = c.Name, key = Regex.IsMatch(c.AutomationId ?? "", @"^\d*$") ? "" : c.AutomationId, value = !c.IsPassword && e.GetCachedPropertyValue(ValuePattern.ValueProperty) is string v ? v : ""; bool off = c.IsOffscreen || !canvas.IntersectsWith(r);
                        if (Keys.IsMatch(name + " " + value) && !off) veils.Add(Rectangle.Intersect(canvas, r));
                        // Under a window that lies on top.
                        if (!off && used.Any(u => u.Contains(new Point(r.X + r.Width / 2, r.Y + r.Height / 2)))) continue;
                        if (role != "")
                        {
                            if (off && role == "menuitem") continue; if (off) more = true;
                            refs.Add(e); var x = new Bag { ["ref"] = refs.Count, ["role"] = role, ["name"] = Cut(name != "" ? name : c.HelpText != "" ? c.HelpText : key, 90), ["key"] = key, ["rect"] = Box(r) };
                            if (value != "" && value != name && role != "option") x["value"] = Cut(value, 80); if (off) x["off"] = true; if (!c.IsEnabled) x["disabled"] = true; if (c.IsPassword) x["password"] = true;
                            if (e.GetCachedPropertyValue(TogglePattern.ToggleStateProperty) is ToggleState t && t == ToggleState.On && (role == "checkbox" || role == "button")) x["on"] = true;
                            if (e.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty) is bool s && s) x["current"] = true;
                            items.Add(x); last = r; lastName = name;
                        }
                        else if (!off && (c.ControlType == ControlType.Text || c.ControlType == ControlType.Header || c.ControlType == ControlType.StatusBar || c.ControlType == ControlType.Document) && (name.Trim().Length > 1 || value.Trim().Length > 1))
                        {
                            string words = Cut(name.Trim().Length > 1 ? name : value, 160); if (last.Contains(r) && lastName.Contains(name)) continue; items.Add(new Bag { ["role"] = "text", ["name"] = words, ["rect"] = Box(r) });
                        }
                        else if (!off && c.ControlType == ControlType.Image && name.Trim().Length > 1) items.Add(new Bag { ["role"] = "image", ["name"] = Cut(name, 90), ["rect"] = Box(r) });
                    }
                    catch (ElementNotAvailableException) { }
                }
                used.Add(Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B));
                if (w.Menu) break; // while a menu is open, the menu is all there is
            }
            lock (film.Veils) film.Veils = veils; Refs = refs; Picks.Clear(); foreach (var x in picks) Picks[x.Key] = x.Value;
            return new Bag { ["title"] = film.Main != IntPtr.Zero ? Cut(Win.TextOf(film.Main), 90) : "", ["items"] = items, ["popup"] = popup, ["menu"] = popup != null && top.Menu, ["more"] = more, ["panes"] = panes, ["bars"] = bars, ["size"] = new[] { film.W, film.H } };
        }
        public AutomationElement Of(int n) => n > 0 && n <= Refs.Count && Refs[n - 1] != null ? Refs[n - 1] : throw new Exception("That item is no longer there. Look again.");
        public Bag At(int n) => Picks.TryGetValue(n, out var m) ? new Bag { ["x"] = m.R.X, ["y"] = m.R.Y, ["w"] = m.R.Width, ["h"] = m.R.Height, ["name"] = m.Name, ["disabled"] = m.Off } : Within(2500, () =>
        {
            var c = Of(n).Current; var b = c.BoundingRectangle; if (b.IsEmpty) return null;
            return new Bag { ["x"] = b.X, ["y"] = b.Y, ["w"] = b.Width, ["h"] = b.Height, ["name"] = Cut(c.Name != "" ? c.Name : c.AutomationId, 90), ["disabled"] = !c.IsEnabled, ["off"] = c.IsOffscreen, ["password"] = c.IsPassword };
        }, null) ?? throw new Exception("That item is no longer there. Look again.");
    }
}
