using System;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

// Invoices in a list, a menu, tabs, and a dialog to add one. Nothing in it knows that it is being filmed.
static class Program {
    [STAThread] static void Main() { Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false); Application.Run(new Main()); }
}
class Main : Form {
    readonly ListView list = new ListView { Dock = DockStyle.Fill, View = View.Details, FullRowSelect = true, AccessibleName = "Invoices" };
    readonly Label total = new Label { Dock = DockStyle.Bottom, Height = 44, Font = new Font("Segoe UI", 14), TextAlign = ContentAlignment.MiddleLeft };
    public Main() {
        Text = "Ledger"; ClientSize = new Size(900, 560); Font = new Font("Segoe UI", 11); StartPosition = FormStartPosition.CenterScreen;
        var menu = new MenuStrip(); var file = new ToolStripMenuItem("File"); file.DropDownItems.Add("New invoice...", null, (s, e) => Add()); file.DropDownItems.Add("Exit", null, (s, e) => Close()); menu.Items.Add(file);
        var bar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 54, Padding = new Padding(8) }; var add = new Button { Text = "New invoice", Size = new Size(140, 36), BackColor = Color.FromArgb(24, 119, 92), ForeColor = Color.White, FlatStyle = FlatStyle.Flat }; add.Click += (s, e) => Add(); bar.Controls.Add(add);
        var tabs = new TabControl { Dock = DockStyle.Fill }; var one = new TabPage("Invoices"); var two = new TabPage("Summary"); two.Controls.Add(new Label { Text = "Paid on time: 92 percent", AutoSize = true, Location = new Point(24, 24), Font = new Font("Segoe UI", 18) });
        list.Columns.Add("Client", 420); list.Columns.Add("Amount", 160); Row("Northwind Bakery", "480"); Row("Harbor Books", "1,250"); one.Controls.Add(list); one.Controls.Add(total); tabs.TabPages.Add(one); tabs.TabPages.Add(two);
        Controls.Add(tabs); Controls.Add(bar); Controls.Add(menu); MainMenuStrip = menu; Sum();
    }
    void Row(string who, string much) => list.Items.Add(new ListViewItem(new[] { who, much }));
    void Sum() => total.Text = $"{list.Items.Count} invoices, {list.Items.Cast<ListViewItem>().Sum(x => decimal.Parse(x.SubItems[1].Text)):N0} in total";
    void Add() {
        using var d = new Form { Text = "New invoice", ClientSize = new Size(420, 220), FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.CenterParent, MaximizeBox = false, MinimizeBox = false, Font = Font };
        var a = new Label { Text = "Client", Location = new Point(20, 24), AutoSize = true }; var who = new TextBox { AccessibleName = "Client name", Location = new Point(130, 20), Width = 260 }; var b = new Label { Text = "Amount", Location = new Point(20, 74), AutoSize = true }; var much = new TextBox { AccessibleName = "Amount due", Location = new Point(130, 70), Width = 120, Text = "100" };
        var ok = new Button { Text = "Add invoice", DialogResult = DialogResult.OK, Location = new Point(160, 150), Size = new Size(120, 36) }; var no = new Button { Text = "Cancel", DialogResult = DialogResult.Cancel, Location = new Point(290, 150), Size = new Size(100, 36) }; d.Controls.AddRange(new Control[] { a, who, b, much, ok, no }); d.AcceptButton = ok; d.CancelButton = no;
        if (d.ShowDialog(this) == DialogResult.OK && who.Text != "") { Row(who.Text, much.Text); Sum(); }
    }
}
