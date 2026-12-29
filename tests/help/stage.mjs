// Stands in for the Windows helper where there is no Windows: speaks the same lines, with a small made-up program that
// has a menu, a list and a dialog. A path to anything else is really started, which is how Electron apps are tested.
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const say = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
let W = 1440, H = 810, refs = [], dialog = false, menu = false, moved = Date.now(), touched = null, rolling = false, child = null, open = false; const tasks = ['Water the plants'], field = { name: '', high: false };
const E = (role, name, rect, x = {}) => ({ role, name, rect, key: name, ...x });
const items = () => {
  const all = [E('window', 'Tidy Desktop', [0, 0, W, H])];
  if (menu) return [E('menuitem', 'New task...', [20, 60, 200, 30], { ref: 1, act: () => { menu = false; dialog = true; field.name = ''; } }), E('menuitem', 'Exit', [20, 90, 200, 30], { ref: 2, act: () => process.exit(0) })];
  if (dialog) return [E('window', 'New task', [470, 250, 500, 300]), E('text', 'What needs doing?', [500, 300, 200, 20]), E('textbox', 'Name', [500, 330, 440, 32], { value: field.name, type: true }), E('checkbox', 'High priority', [500, 380, 160, 24], { on: field.high, act: () => { field.high = !field.high; } }), E('button', 'OK', [740, 500, 90, 32], { act: () => { if (field.name) tasks.push(field.name); dialog = false; } }), E('button', 'Cancel', [850, 500, 90, 32], { act: () => { dialog = false; } })];
  return [...all, E('menuitem', 'File', [0, 30, 60, 28], { act: () => { menu = true; } }), E('button', 'New task', [1280, 70, 130, 36], { act: () => { dialog = true; field.name = ''; } }), E('button', 'About', [1130, 70, 130, 36], { act: () => {} }), ...tasks.map((t, i) => E('option', t, [30, 130 + i * 40, W - 60, 36], { act: () => {} })), E('text', `${tasks.length} tasks`, [30, H - 40, 200, 24])];
};
const draw = () => {
  if (!rolling) return; const f = ['color=c=0xf4f5f8:s=' + `${W}x${H}`, 'drawbox=0:0:iw:30:0x2456e6:fill']; for (const x of (dialog || menu ? ((d) => { const was = [dialog, menu]; dialog = menu = false; const b = items(); [dialog, menu] = was; return [...b, [], ...d]; })(items()) : items())) { if (!x.rect) { f.push(dialog ? 'drawbox=470:250:500:300:white:fill' : 'drawbox=10:58:230:66:white:fill'); continue; } if (x.role !== 'window') f.push(`drawbox=${x.rect.join(':')}:${{ button: '0x2456e6', option: '0xe6eaff', text: '0x9aa3b5', textbox: '0xdfe3ea' }[x.role] || '0xc9cfdb'}:fill`); if (x.value) f.push(`drawbox=${x.rect[0] + 8}:${x.rect[1] + 10}:${x.value.length * 9}:12:0x1c2230:fill`); }
  const jpg = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', f.join(','), '-frames:v', '1', '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { maxBuffer: 1e8 }); say({ ev: 'frame', at: Date.now(), jpg: jpg.toString('base64') });
};
const change = (r) => { moved = Date.now(); touched = r; draw(); };
const now = () => { const l = items(); refs = l.filter((x) => x.act || x.type); refs.forEach((x, i) => { x.ref = i + 1; }); return l; };
const of = (n) => refs[n - 1] || (() => { throw new Error('That item is no longer there. Look again.'); })();
const does = {
  canvas: (q) => { [W, H] = [q.w, q.h]; return { size: [W, H] }; },
  open: (q) => { if (/tidy\.exe$/.test(q.path)) { open = true; return { pid: 1 }; } child = spawn(q.command || `"${q.path}" ${q.args || ''}`, { shell: true, detached: true, cwd: q.cwd || undefined, env: { ...process.env, ...q.env }, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [child.stdout, child.stderr]) s.on('data', (d) => say({ ev: 'out', text: String(d).trim().slice(0, 300) })); return { pid: child.pid }; },
  roll: (q) => { rolling = q.on; draw(); return {}; }, front: () => ({}), bring: () => ({}), fresh: () => { touched = null; return {}; },
  state: () => ({ quiet: Date.now() - moved, blank: false, windows: open ? 1 : child && child.exitCode == null ? 1 : 0, running: open || child?.exitCode == null ? 1 : 0, code: child?.exitCode || 0, changed: touched }),
  look: () => { const l = now().map(({ act, type, ...x }) => x); return { title: 'Tidy Desktop', items: l, popup: dialog ? [470, 250, 500, 300] : menu ? [10, 58, 230, 66] : null }; },
  at: (q) => { const x = of(q.ref), [a, b, w, h] = x.rect; return { x: a, y: b, w, h, name: x.name }; },
  act: (q) => { const x = of(q.ref); if (q.do === 'value') { field.name = q.text; change(x.rect); return { took: true }; } if (q.do === 'empty') { field.name = ''; return {}; } if (q.do === 'focus') return {}; x.act?.(); change(dialog ? [470, 250, 500, 300] : [30, 130, 1380, 200]); return {}; },
  mouse: () => ({}), text: () => ({}), key: (q) => { if (q.key === 'Escape') { dialog = menu = false; change([470, 250, 500, 300]); } return {}; },
};
say({ ev: 'ready', screen: [1920, 1080], scale: 1 });
const leave = () => { try { if (child) process.kill(-child.pid, 'SIGKILL'); } catch {} process.exit(0); };
createInterface({ input: process.stdin }).on('line', (l) => { const q = JSON.parse(l); if (q.op === 'stop') return leave(); try { say({ ...does[q.op](q), id: q.id }); } catch (e) { say({ id: q.id, error: e.message }); } }).on('close', leave);
