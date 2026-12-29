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
            var all = film.Windows(); var items = new List<object>(); var refs = new List<AutomationElement>(); var veils = new List<Rectangle>(); var canvas = new Rectangle(0, 0, film.W, film.H); object popup = null; bool more = false;
            // From the top down. A dialog that keeps the rest from being used is all there is to see.
            var order = all.AsEnumerable().Reverse().Where(x => x.Class != "tooltips_class32").ToList(); var top = order.FirstOrDefault();
            if (top != null && top.H != film.Main) popup = Box(Rectangle.Intersect(canvas, Rectangle.FromLTRB(top.R.L, top.R.T, top.R.R, top.R.B)));
            var used = new List<Rectangle>();
            foreach (var w in order)
            {
                if (!Win.IsWindowEnabled(w.H)) continue;
                AutomationElement root = null; AutomationElementCollection found;
                // One window that does not answer is no reason to see nothing at all.
                found = Within(4000, () => { root = AutomationElement.FromHandle(w.H); using (want.Activate()) return root.FindAll(TreeScope.Descendants, Automation.ControlViewCondition); }, null);
                if (found == null) { items.Add(new Bag { ["role"] = "canvas", ["name"] = "", ["rect"] = Box(Rectangle.Intersect(canvas, Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B))) }); used.Add(Rectangle.FromLTRB(w.R.L, w.R.T, w.R.R, w.R.B)); more = true; continue; }
                string title = Win.TextOf(w.H); if (title != "" && !w.Menu) items.Add(new Bag { ["role"] = "window", ["name"] = Cut(title, 90) });
                Rectangle bar = Rectangle.Empty; var last = Rectangle.Empty; string lastName = "";
                foreach (AutomationElement e in found)
                {
                    if (items.Count > 420) { more = true; break; }
                    try
                    {
                        var c = e.Cached; var b = c.BoundingRectangle; if (b.IsEmpty || double.IsInfinity(b.Width) || b.Width < 3 || b.Height < 3) continue;
                        var r = new Rectangle((int)b.X, (int)b.Y, (int)b.Width, (int)b.Height); if (c.ControlType == ControlType.TitleBar) { bar = r; continue; }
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
            lock (film.Veils) film.Veils = veils; Refs = refs;
            return new Bag { ["title"] = film.Main != IntPtr.Zero ? Cut(Win.TextOf(film.Main), 90) : "", ["items"] = items, ["popup"] = popup, ["menu"] = popup != null && top.Menu, ["more"] = more, ["size"] = new[] { film.W, film.H } };
        }
        public AutomationElement Of(int n) => n > 0 && n <= Refs.Count ? Refs[n - 1] : throw new Exception("That item is no longer there. Look again.");
        public Bag At(int n) => Within(2500, () =>
        {
            var c = Of(n).Current; var b = c.BoundingRectangle; if (b.IsEmpty) return null;
            return new Bag { ["x"] = b.X, ["y"] = b.Y, ["w"] = b.Width, ["h"] = b.Height, ["name"] = Cut(c.Name != "" ? c.Name : c.AutomationId, 90), ["disabled"] = !c.IsEnabled, ["off"] = c.IsOffscreen, ["password"] = c.IsPassword };
        }, null) ?? throw new Exception("That item is no longer there. Look again.");
    }
}
