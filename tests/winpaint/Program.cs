using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

// A beat maker in one window without a single control in it: every button, menu and hint is paint, the way music studios,
// 3D tools and games do it.
static class Program { [STAThread] static void Main() { Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false); Application.Run(new Tunes()); } }
class Tunes : Form {
    readonly List<string> lanes = new List<string> { "Kick", "Clap", "Snare" }; bool menu, mixer, playing; string hint = "";
    static readonly (string, Rectangle)[] Menu = { ("New pattern", new Rectangle(20, 50, 180, 30)), ("Add sampler", new Rectangle(20, 84, 180, 30)), ("Close menu", new Rectangle(20, 118, 180, 30)) }, Bar = { ("FILE", new Rectangle(20, 12, 60, 28)), ("VIEW", new Rectangle(90, 12, 60, 28)), ("Play", new Rectangle(300, 10, 34, 34)) };
    public Tunes() {
        Text = "Tunes"; ClientSize = new Size(1000, 640); DoubleBuffered = true; KeyPreview = true; StartPosition = FormStartPosition.CenterScreen; Font = new Font("Segoe UI", 11);
        KeyDown += (s, e) => { if (e.KeyCode == Keys.F9) mixer = !mixer; else if (e.KeyCode == Keys.Escape) menu = false; else return; Invalidate(); };
        MouseMove += (s, e) => { var h = At(e.Location) == "Play" ? "Play or pause" : ""; if (h != hint) { hint = h; Invalidate(); } };
        MouseUp += (s, e) => { switch (At(e.Location)) { case "FILE": menu = true; break; case "Play": playing = !playing; break; case "Add sampler": lanes.Add("Sampler " + (lanes.Count - 2)); menu = false; break; default: menu = false; break; } Invalidate(); };
    }
    string At(Point p) => (menu ? Menu : Bar).Where(x => x.Item2.Contains(p)).Select(x => x.Item1).FirstOrDefault() ?? "";
    protected override AccessibleObject CreateAccessibilityInstance() => new Mute(this);
    class Mute : ControlAccessibleObject { public Mute(Control c) : base(c) { } public override int GetChildCount() => 0; }
    protected override void OnPaint(PaintEventArgs e) {
        var g = e.Graphics; g.Clear(Color.FromArgb(48, 54, 59)); g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; void Box(Rectangle r, int c) { using var b = new SolidBrush(Color.FromArgb(255, Color.FromArgb(c))); g.FillRectangle(b, r); } void Say(string t, int x, int y, float s = 11) { using var f = new Font("Segoe UI", s); g.DrawString(t, f, Brushes.White, x, y); }
        Box(new Rectangle(0, 0, Width, 52), 0x464d54); Say("FILE", 26, 15); Say("VIEW", 96, 15); Box(Bar[2].Item2, 0x20262a); using (var b = new SolidBrush(playing ? Color.Orange : Color.LightGreen)) g.FillPolygon(b, new[] { new Point(312, 18), new Point(326, 27), new Point(312, 36) }); if (playing) Say("Now playing", 420, 15);
        if (mixer) { Say("Mixer", 60, 76, 16); int i = 0; foreach (var t in new[] { "Master", "Drums", "Bass" }) { Box(new Rectangle(60 + i * 150, 130, 130, 400), 0x3c444b); Say(t, 80 + i++ * 150, 140); } }
        else { Say("Channel rack", 260, 76, 16); int i = 0; foreach (var t in lanes) { Box(new Rectangle(260, 130 + i * 50, 150, 38), 0x59636c); Say(t, 275, 138 + i++ * 50); } }
        Box(new Rectangle(0, ClientSize.Height - 34, Width, 34), 0x20262a); Say(hint, 16, ClientSize.Height - 28, 10); if (menu) { Box(new Rectangle(16, 46, 190, 110), 0x15191c); foreach (var (t, r) in Menu) Say(t, r.X + 8, r.Y + 4); }
    }
}
