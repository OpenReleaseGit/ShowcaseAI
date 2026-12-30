// A stand-in for the Windows helper with a program that draws its own interface: Windows sees one window and nothing in
// it. All there is to go by is the picture. Menus are painted into the same window, one button has no words and says what
// it is in the hint line, F9 opens another part of it, and most of what looks like a button does nothing.
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const say = (m) => process.stdout.write(`${JSON.stringify(m)}\n`), W = 1440, H = 810, numb = process.env.TUNES_NUMB;
let part = 'pattern', menu = false, hint = '', playing = false, moved = Date.now(), touched = null, rolling = false, down = null; const lanes = ['Kick', 'Clap', 'Snare'];
const at = (t) => [t, ...{ FILE: [20, 12, 60, 28], VIEW: [90, 12, 60, 28], New: [20, 50, 160, 30], 'Add sampler': [20, 84, 160, 30], 'Close menu': [20, 118, 160, 30] }[t]];
const spots = () => (menu ? ['New', 'Add sampler', 'Close menu'].map(at) : [at('FILE'), at('VIEW'), ['>', 300, 10, 34, 34]]);
const draw = () => {
  if (!rolling) return; const font = process.platform === 'win32' ? 'fontfile=C\\\\:/Windows/Fonts/segoeui.ttf' : 'font=Sans', text = (t, x, y, s = 17, c = 'white') => `drawtext=${font}:text='${t}':x=${x}:y=${y}:fontsize=${s}:fontcolor=${c}`, rect = (x, y, w, h, c) => `drawbox=${x}:${y}:${w}:${h}:${c}:fill`;
  const f = [`color=c=0x30363b:s=${W}x${H}`, rect(0, 0, W, 52, '0x464d54'), text('FILE', 28, 17), text('VIEW', 98, 17), rect(300, 10, 34, 34, '0x20262a'), rect(312, 18, 10, 18, playing ? '0xff8800' : '0x9fe070'), rect(0, 770, W, 40, '0x20262a')];
  if (hint) f.push(text(hint, 20, 780, 16)); if (playing) f.push(text('Now playing', 420, 17));
  if (part === 'mixer') f.push(text('Mixer', 60, 80, 24), ...['Master', 'Drums', 'Bass'].flatMap((t, i) => [rect(60 + i * 150, 130, 130, 500, '0x3c444b'), text(t, 80 + i * 150, 140)])); else f.push(text('Channel rack', 260, 80, 24), ...lanes.flatMap((t, i) => [rect(260, 130 + i * 50, 150, 38, '0x59636c'), text(t, 275, 140 + i * 50)]));
  if (menu) f.push(rect(16, 46, 190, 110, '0x15191c'), ...['New', 'Add sampler', 'Close menu'].map((t) => { const [, x, y] = at(t); return text(t, x + 8, y + 6); }));
  const jpg = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', f.join(','), '-frames:v', '1', '-q:v', '2', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { maxBuffer: 1e8 }); say({ ev: 'frame', at: Date.now(), jpg: jpg.toString('base64') });
};
const change = (r) => { moved = Date.now(); touched = r; draw(); }, hit = (x, y) => spots().find(([, a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h)?.[0];
const press = (t) => { if (numb) return; if (t === 'FILE') { menu = true; change([16, 46, 190, 110]); } else if (t === 'Add sampler') { menu = false; lanes.push(`Sampler ${lanes.length - 2}`); change([16, 46, 600, 400]); } else if (t === 'New' || t === 'Close menu') { menu = false; change([16, 46, 190, 110]); } else if (t === '>') { playing = !playing; change([300, 10, 260, 34]); } };
const does = {
  canvas: () => ({ size: [W, H] }), open: () => ({ pid: 1 }), roll: (q) => { rolling = q.on; draw(); return {}; }, front: () => ({}), bring: () => ({}), fresh: () => { touched = null; return {}; },
  state: () => ({ quiet: Date.now() - moved, blank: false, windows: 1, running: 1, code: 0, changed: touched }), look: () => ({ title: 'Tunes', items: [{ role: 'window', name: 'Tunes' }], popup: null, panes: [{ rect: [0, 0, W, H], on: true }], bars: [] }),
  mouse: (q) => { if (q.type === 'move') { const h = !numb && hit(q.x, q.y) === '>' ? 'Play or pause' : ''; if (h !== hint) { hint = h; change([0, 770, W, 40]); } } if (q.type === 'down') down = hit(q.x, q.y); if (q.type === 'up' && down && down === hit(q.x, q.y)) press(down); return {}; },
  text: () => ({}), key: (q) => { if (numb) return {}; if (q.key === 'Escape' && menu) { menu = false; change([16, 46, 190, 110]); } if (q.key === 'F9') { part = part === 'mixer' ? 'pattern' : 'mixer'; change([0, 60, W, 700]); } return {}; },
};
say({ ev: 'ready', screen: [1920, 1080], scale: 1 });
createInterface({ input: process.stdin }).on('line', (l) => { const q = JSON.parse(l); if (q.op === 'stop') process.exit(0); try { if (!does[q.op]) throw new Error('That item is no longer there.'); say({ ...does[q.op](q), id: q.id }); } catch (e) { say({ id: q.id, error: e.message }); } }).on('close', () => process.exit(0));
