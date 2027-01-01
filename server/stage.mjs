// The virtual desktop, from the studio's side. A small Windows program (desktop/helper) makes a desktop of its own, runs
// the app there and films it. The person's own screen, mouse and keyboard stay theirs the whole time.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Camera } from './camera.mjs';
import { Recorder, VIEW, box, pause } from './recorder.mjs';
import { hintOf, pixels, sight, words as wordsIn } from './sight.mjs';
import { SECRET } from './source.mjs';
import { freePort } from './workspace.mjs';

export const HELPER = process.env.SHOWCASE_STAGE || [new URL('../runtime/stage.exe', import.meta.url), new URL('../desktop/helper/bin/stage.exe', import.meta.url)].map((u) => fileURLToPath(u)).find(existsSync);
export const canStage = () => !!HELPER && (process.platform === 'win32' || !!process.env.SHOWCASE_STAGE);
const NONE = 'Desktop programs run on a hidden Windows desktop, so they need the Windows version of ShowcaseAI.';

// The desktop itself: one line out, one line back.
export class Stage {
  static async open({ signal, view = VIEW, say = () => {}, vm = null } = {}) {
    if (!canStage()) throw new Error(NONE);
    const s = new Stage(); s.asked = new Map(); s.n = 0; s.tail = ''; s.say = say; s.onFrame = null; s.vm = vm;
    s.child = vm ? await vm.helper() : /\.mjs$/.test(HELPER) ? spawn(process.execPath, [HELPER], { stdio: ['pipe', 'pipe', 'inherit'] }) : spawn(HELPER, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    s.child.stdin.on('error', () => {}); const ready = new Promise((ok, no) => { s.ready = ok; s.failed = no; });
    s.child.on('error', (e) => s.end(e.message)); s.child.on('exit', (c) => s.end(`The hidden desktop closed (${c}).`));
    createInterface({ input: s.child.stdout, crlfDelay: Infinity }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } s.hear(m); });
    const t = setTimeout(() => s.end('The hidden desktop did not open.'), 30e3); try { s.info = await ready; } finally { clearTimeout(t); }
    signal?.addEventListener('abort', () => s.close(), { once: true }); s.size = (await s.ask('canvas', { w: view[0], h: view[1] })).size; return s;
  }
  hear(m) {
    if (m.ev === 'frame') return this.onFrame?.(Buffer.from(m.jpg, 'base64'), m.at + (this.vm?.skew || 0));
    if (m.ev === 'out') { this.tail = `${this.tail}${m.text}\n`.slice(-6000); return this.say(m.text); }
    if (m.ev === 'ready') return this.ready(m); if (m.ev === 'left') { this.left = true; return; } if (m.ev === 'gone') return this.end(m.why);
    const q = this.asked.get(m.id); if (!q) return; this.asked.delete(m.id); clearTimeout(q.t); if (m.error) q.no(new Error(m.error)); else q.ok(m);
  }
  end(why) { if (this.over) return; this.over = why; this.failed?.(new Error(why)); for (const q of this.asked.values()) { clearTimeout(q.t); q.no(new Error(why)); } this.asked.clear(); }
  ask(op, args = {}, most = 25e3) { if (this.over) return Promise.reject(new Error(this.over)); const id = ++this.n; return new Promise((ok, no) => { const t = setTimeout(() => { this.asked.delete(id); no(new Error('The app does not answer right now.')); }, most); this.asked.set(id, { ok, no, t }); this.child.stdin.write(`${JSON.stringify({ id, op, ...args })}\n`); }); }
  async close() { if (this.over || this.closing) return; this.closing = true; const gone = new Promise((r) => this.child.once('exit', r)); this.child.stdin.end(`${JSON.stringify({ op: 'stop' })}\n`); await Promise.race([gone, pause(5000)]); if (this.child.exitCode == null) this.child.kill(); this.end('closed'); }

  // Starts the app and resolves with the camera that suits it. Many programs are a web page in a window of its own
  // (Electron, WebView2, Chromium). Those are filmed from the inside, which is sharper and lets every control be read.
  async start({ path = '', args = '', command = '', cwd = '', env = {}, clean = false, wait = 90e3, profile = '', host = path }, { signal, typing } = {}) {
    const port = await freePort(), web = path ? isChromium(host) : false, inner = `--remote-debugging-port=${port} --remote-allow-origins=* --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-features=CalculateNativeWinOcclusion`;
    if (command) command = command.replace(/\{port\}/g, String(port));
    await this.ask('open', { path, command, cwd, clean, args: [args, web && inner, web && profile && `--user-data-dir="${profile}"`].filter(Boolean).join(' '), env: { ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: inner, SHOWCASE_DEBUG_PORT: String(port) } });
    const here = this.vm ? await this.vm.tunnel(port) : port; let page = 0;
    for (const end = Date.now() + wait, t0 = Date.now(); ; await pause(350)) {
      signal?.throwIfAborted(); const s = await this.ask('state'), tab = await fetch(`http://127.0.0.1:${here}/json/list`, { signal: AbortSignal.timeout(900) }).then((r) => r.json()).then((l) => l.some((x) => x.type === 'page' && !/^(devtools|about):/.test(x.url)), () => false);
      // A page answers a moment before its window is there, and a splash screen is not the app yet.
      if (tab) page ||= Date.now(); if (page && s.windows && Date.now() - page > 1500) { await pause(1200); const cam = await Camera.attach(here, { signal, typing, vm: this.vm }).catch((e) => { this.say(`page: ${e.message}`); return null; }); if (cam) { cam.stage = this; const close = cam.close.bind(cam); cam.close = async () => { await close(); await this.close(); }; return cam; } page = Infinity; }
      if (s.windows && !tab && Date.now() - t0 > (web || command ? 9000 : 2500) && s.quiet > 700) return Desk.on(this, { signal, typing });
      if (page === Infinity && s.windows) return Desk.on(this, { signal, typing });
      if (!s.running && !s.windows && Date.now() - t0 > 6000) throw Object.assign(new Error(s.code ? `The program closed right after it started (${s.code}).` : 'The program started and closed without opening a window. If it is already open on your screen, close it there first.'), { tail: this.tail });
      if (Date.now() > end) throw Object.assign(new Error('The program started but never opened a window.'), { tail: this.tail });
    }
  }
}
const WAIT = /^(loading|please wait|scanning|initiali[sz]ing|starting|opening|preparing)\b.{0,40}(…|\.{2,3}|%)$/i;
const inside = (r, [x, y, w, h]) => { const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2; return cx >= x && cx < x + w && cy >= y && cy < y + h; };
// Programs that bring the engine of a browser along.
export function isChromium(path) { const d = dirname(path); return ['resources.pak', 'icudtl.dat', 'v8_context_snapshot.bin', 'libcef.dll'].filter((f) => existsSync(join(d, f))).length >= 2; }

// The programs in the Start menu, for picking one by name.
export function installed(roots = [process.env.PROGRAMDATA, process.env.APPDATA].filter(Boolean).map((d) => join(d, 'Microsoft', 'Windows', 'Start Menu', 'Programs'))) {
  const out = new Map(); for (const r of roots) { let all; try { all = readdirSync(r, { recursive: true }); } catch { continue; } for (const f of all.map(String)) if (/\.lnk$/i.test(f) && !/uninstall|readme|help|website|documentation|release notes|manual|license|repair|setup/i.test(f)) { const name = basename(f).replace(/\.lnk$/i, ''); if (!out.has(name)) out.set(name, join(r, f)); } }
  return [...out].map(([name, path]) => ({ name, path })).sort((a, b) => a.name.localeCompare(b.name));
}
// A native program: read through Windows' accessibility tree, used through it too, and filmed window by window.
export class Desk extends Recorder {
  static async on(stage, { signal, typing }) {
    const c = new Desk({ signal, typing, view: stage.size }); c.stage = stage; c.home = null; c.hints = new Map(); c.plain = new Map(); c.marks = new Map(); c.sheet = null; c.native = true; stage.onFrame = (buf, at) => c.frame(buf, at); await stage.ask('roll', { on: true, fps: 20 });
    for (let i = 0; i < 40 && !c.last; i++) await pause(100); const s = await stage.ask('state'); c.blank = s.blank; return c;
  }
  get gone() { return !!this.stage.over; }
  // The program itself is gone, while its desktop is still there.
  async ended() { if (this.gone) return true; const s = await this.stage.ask('state').catch(() => null); return !s || (!s.windows && !s.running); }
  close() { return this.stage.close(); }
  // Some programs draw straight to the graphics card and leave nothing to film on a hidden desktop. Those need the stage
  // to be on the screen while they are filmed. The person says yes to that first.
  async front(on) { await this.stage.ask('front', { on }); this.isFront = on; await pause(600); }

  // What Windows knows of the screen, and where that is little, what the picture shows on top of it.
  async look() {
    const l = await this.read(); if (l.popup?.kind === 'menu' && !this.drawn && l.items.every((x) => !x.ref || x.name)) return l; let more = null; try { more = this.last && await sight(this.last, l, this); } catch (e) { if (!this.blind) console.error('sight:', e.message); this.blind = true; }
    this.marks = new Map(); this.drawn = !!more; if (!more) { this.sheet = null; this.seen = l.items; return l; }
    let n = Math.max(0, ...l.items.map((x) => x.ref || 0)); for (const x of more) { x.ref = ++n; this.marks.set(x.ref, x); } l.items.push(...more); l.drawn = true; this.seen = l.items;
    // A menu that the program draws inside its own window, found by what appeared after a click.
    if (this.sheet && !l.popup) { const { rect, words } = this.sheet, has = l.items.filter((x) => x.rect && inside(x.rect, rect)), names = new Set(has.map((x) => x.name)); if (words.filter((w) => names.has(w)).length < words.length * 0.6) this.sheet = null; else { l.popup = { rect, name: '', kind: 'menu' }; l.items = has; } }
    return l;
  }
  // What came up after a click, when it looks like a menu: several new words close together, on a part of the window.
  async unfold(before) {
    this.sheet = null; const c = await this.changed(), [W, H] = this.view; if (!c || c.w * c.h < W * H * 0.004 || c.w * c.h > W * H * 0.4) return; const rect = [c.x, c.y, c.w, c.h], l = await this.look(); if (l.popup) return;
    const had = new Set(before.map((x) => `${x.name}|${x.rect?.[0] >> 3}|${x.rect?.[1] >> 3}`)), now = l.items.filter((x) => x.drawn && /[a-z]{2}/i.test(x.name) && !x.icon && inside(x.rect, rect)), fresh = now.filter((x) => !had.has(`${x.name}|${x.rect[0] >> 3}|${x.rect[1] >> 3}`)); if (fresh.length >= 3 && fresh.length > now.length * 0.6) this.sheet = { rect, words: fresh.map((x) => x.name) };
  }
  // Buttons without words say what they are when the pointer rests on them, in a tooltip or a hint line.
  // It takes a moment for each, so a program with hundreds of them is given a fixed time.
  async names(l, most = 40, time = 25e3) {
    let n = 0, told = 0; const end = Date.now() + time; for (const x of l.items) {
      if (n >= most || Date.now() > end || (n > 9 && !told) || this.over) break; if (!x.ref || !x.rect || (x.name && !x.icon) || x.disabled || this.hints.has(hintOf(l, x))) continue; n++; this.signal?.throwIfAborted();
      const near = async () => wordsIn(await pixels(this.last)), was = new Set((await near()).map((w) => w.name)); await this.stage.ask('fresh'); await this.stage.ask('mouse', { type: 'move', x: Math.round(x.rect[0] + x.rect[2] / 2), y: Math.round(x.rect[1] + x.rect[3] / 2) }); let said = '';
      for (let i = 0; i < 5 && !said; i++) { await pause(260); if (!(await this.stage.ask('state')).changed) continue; said = (await near()).filter((w) => !was.has(w.name) && /[a-z]{2}/i.test(w.name)).map((w) => w.name).join(' ').slice(0, 60); }
      this.hints.set(hintOf(l, x), said); if (said) told++;
    }
    await this.stage.ask('mouse', { type: 'move', x: Math.round(this.mouse[0]), y: Math.round(this.mouse[1]) }).catch(() => {}); return n;
  }
  // Waits until the program has finished drawing: its picture stands still and no longer says that it is loading.
  async ready() {
    const t0 = Date.now(), usual = (this.usual ||= new Set()); let says;
    for (;;) { this.signal?.throwIfAborted(); const { quiet } = await this.stage.ask('state'), gone = Date.now() - t0; if (quiet < 420 && gone < 3500) { await pause(90); continue; } says = (await this.read().catch(() => ({ items: [] }))).items.find((x) => !x.off && x.name && x.name.length < 60 && !usual.has(x.name) && WAIT.test(x.name))?.name || ''; if (!says || gone > 9000) break; await pause(300); }
    if (says) usual.add(says); await pause(60); return !!says;
  }
  async shot() { return this.last; }
  picture() { return this.last; }
  async read() { const l = await this.stage.ask('look'); return { panes: l.panes, bars: l.bars, url: '', title: l.title || '', items: (l.items || []).map((x) => (x.role === 'option' || x.role === 'treeitem' || (x.role === 'text' && !x.key) ? { ...x, g: x.role } : x)), popup: l.popup ? { rect: l.popup, name: l.menu ? '' : (l.items || []).find((x) => x.role === 'window')?.name || '', kind: l.menu ? 'menu' : 'dialog' } : null, more: !!l.more, size: this.view }; }
  fresh() { return this.stage.ask('fresh').catch(() => {}); }
  async changed() { const { changed: c } = await this.stage.ask('state'); return !c || c[2] * c[3] > this.view[0] * this.view[1] * 0.6 ? null : { x: c[0], y: c[1], w: c[2], h: c[3] }; }
  async colors() { return this.last ? colorsOf(this.last) : { ground: null, accent: null }; }
  async arm(on) { this.hands = on; }
  stays() { return true; }
  async go() { for (let i = 0; i < 4; i++) { if (!(await this.look()).popup) return; await this.stage.ask('key', { key: 'Escape' }); await pause(350); if (i) this.sheet = null; } }
  async settle(most = 4000, still = 380) { const end = Date.now() + most; await pause(this.quick ? 80 : 140); while (Date.now() < end) { this.signal?.throwIfAborted(); if ((await this.stage.ask('state')).quiet > still) return true; await pause(70); } return false; }
  point(x, y) { return this.isFront || this.held ? this.stage.ask('mouse', { type: 'move', x: Math.round(x), y: Math.round(y) }) : null; }

  async perform(s, rec) {
    const wait = (ms) => pause(this.quick ? ms / 5 : ms), ask = (op, a) => this.stage.ask(op, a), acts = /^(click|double|right|press|drag|choose)$/.test(s.do) || s.enter;
    const mark = this.marks?.get(s.ref) || (!s.ref && s.x > 0 && s.y > 0 && s.x < this.view[0] && s.y < this.view[1] ? { name: '', rect: [s.x - 14, s.y - 14, 28, 28], point: true } : null), before = this.drawn ? this.seen || [] : null;
    const touch = async (down, up, n = 1) => { const x = Math.round(this.mouse[0]), y = Math.round(this.mouse[1]); await ask('mouse', { type: 'move', x, y }); for (let i = 0; i < n; i++) { await ask('mouse', { type: down, x, y }); await pause(50); await ask('mouse', { type: up, x, y }); if (i + 1 < n) await pause(60); } };
    const spot = async () => { if (mark) { const [x, y, w, h] = mark.rect, r = { x, y, w, h, name: mark.name }; rec.name = r.name; rec.rect = box(r, this.view); return r; } if (!s.ref) throw new Error('That item is no longer there. Look again.'); await ask('bring', { ref: s.ref }); await wait(120); const r = await ask('at', { ref: s.ref }); if (r.disabled && s.do === 'click') throw new Error(`"${r.name}" is disabled right now.`); rec.name = r.name; rec.rect = box(r, this.view); return r; };
    const press = async (r, how = 'click') => { await this.move(r.x + Math.min(r.w / 2, r.w > 260 ? 120 : 1e4), r.y + Math.min(r.h / 2, 60)); await wait(90); rec.click = Date.now(); if (mark) await touch('down', 'up', how === 'double' ? 2 : 1); else await ask('act', { do: how, ref: s.ref }); };
    if (s.do === 'right') { const r = await spot(); await this.move(r.x + r.w / 2, r.y + r.h / 2); await wait(90); rec.click = Date.now(); await touch('rdown', 'rup'); }
    else if (s.do === 'click' || s.do === 'double') await press(await spot(), s.do);
    else if (s.do === 'hover' || s.do === 'show') { const r = await spot(); if (s.do === 'show') rec.show = true; else await this.move(r.x + r.w / 2, r.y + r.h / 2); await wait(450); }
    else if (s.do === 'type') {
      const r = await spot(), text = String(s.text ?? '').slice(0, 600), each = Math.min(58, 2600 / Math.max(1, text.length)) * this.typing, hush = r.password || SECRET.test(text); rec.typed = hush ? '' : text; rec.keys = [];
      await press(r, 'focus'); let whole = !mark; if (mark) { await pause(150); await ask('key', { key: 'Control+A' }); } else await ask('act', { do: 'empty', ref: s.ref });
      for (let i = 0; i < text.length; i++) { const ch = text[i], t = Date.now(); rec.keys.push([t, hush ? '•' : ch]); if (whole) whole = (await ask('act', { do: 'value', ref: s.ref, text: text.slice(0, i + 1) })).took; if (!whole) await ask('text', { text: ch }); await pause(Math.max(4, each * (0.6 + Math.random() * 0.8) - (Date.now() - t))); }
      if (s.enter) { await pause(260); rec.keys.push([Date.now(), 'Enter', 1]); await ask('key', { key: 'Enter' }); }
    } else if (s.do === 'press') { await wait(150); const key = String(s.key || 'Enter'); rec.keys = [[Date.now(), key, 1]]; await ask('key', { key }); }
    else if (s.do === 'choose') { const r = await spot(); await this.move(r.x + r.w / 2, r.y + r.h / 2); rec.click = Date.now(); await ask('act', { do: 'choose', ref: s.ref, text: s.text }); }
    else if (s.do === 'scroll') { if (s.ref) { const r = await spot(); await this.move(r.x + r.w / 2, r.y + Math.min(r.h / 2, this.view[1] / 2)); if (!mark) await ask('act', { do: 'scroll', ref: s.ref, by: Math.max(-2400, Math.min(2400, +s.by || 400)) }); } if (!s.ref || mark) for (let n = Math.round(Math.abs(+s.by || 400) / 100); n > 0; n--) { await ask('mouse', { type: 'wheel', x: Math.round(this.mouse[0]), y: Math.round(this.mouse[1]), dy: Math.sign(+s.by || 1) * 120 }); await pause(60); } }
    else if (s.do === 'drag') { const r = await spot(), aim = this.marks?.get(s.to), to = aim ? { x: aim.rect[0], y: aim.rect[1], w: aim.rect[2], h: aim.rect[3] } : s.tox > 0 ? { x: s.tox, y: s.toy, w: 0, h: 0 } : await ask('at', { ref: s.to }); await this.move(r.x + r.w / 2, r.y + r.h / 2); rec.click = Date.now(); this.held = true; const at = (type) => ask('mouse', { type, x: Math.round(this.mouse[0]), y: Math.round(this.mouse[1]) }); await at('down'); await pause(150); await this.move(to.x + to.w / 2, to.y + Math.min(to.h / 2, 80)); await pause(200); await at('up'); this.held = false; }
    else if (s.do === 'open') throw new Error('A program has no addresses. Use what is on the screen.');
    else if (s.do === 'wait') await this.until(s, rec);
    else throw new Error(`There is no action called "${s.do}".`);
    rec.t1 = Date.now();
    // A program may take a moment before anything of what was asked for shows, longer than it then stands still.
    const stirs = async (ms) => { for (const end = Date.now() + ms; Date.now() < end; await pause(90)) if ((await ask('state')).changed) return true; return false; };
    // Some programs say yes to being asked and then do nothing. Those get the click itself, where the button is.
    if (acts && !(await stirs(this.quick ? 1500 : 2200)) && s.do === 'click' && !mark && rec.rect?.[2] > 2 && rec.rect[3] > 2) { this.mouse = [rec.rect[0] + rec.rect[2] / 2, rec.rect[1] + rec.rect[3] / 2]; await touch('down', 'up'); await stirs(1200); }
    rec.calm = await this.settle(this.quick ? 2600 : s.do === 'wait' ? 1500 : 5000, this.quick ? 300 : acts ? 700 : 380); await wait(180);
    if (before && /^(click|double|right)$/.test(s.do)) await this.unfold(before); else if (this.sheet && s.do === 'press') { if ((await this.look()).popup && s.key === 'Escape') this.sheet = null; }
  }

  // What the person does in the studio's window is done on the stage. Nothing of it is written down.
  async hand(e) {
    const lim = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v || 0))), x = lim(e.x, 0, this.view[0] - 1), y = lim(e.y, 0, this.view[1] - 1);
    try {
      if (/^(move|down|up)$/.test(e.type)) { if (e.type !== 'up') this.mouse = [x, y]; await this.stage.ask('mouse', { type: e.type, x: Math.round(this.mouse[0]), y: Math.round(this.mouse[1]) }); }
      else if (e.type === 'wheel') await this.stage.ask('mouse', { type: 'wheel', x: Math.round(this.mouse[0]), y: Math.round(this.mouse[1]), dy: lim(e.dy, -1200, 1200) });
      else if (e.type === 'text') await this.stage.ask('text', { text: String(e.text ?? '').slice(0, 4000) });
      else if (e.type === 'key') { const key = String(e.key || ''); if (!/^((Control|Shift|Alt)\+){0,3}(\S|[A-Z][A-Za-z0-9]{1,14})$/.test(key)) throw 0; await this.stage.ask('key', { key }); }
      else if (e.type === 'back' || e.type === 'home') await this.stage.ask('key', { key: 'Escape' });
      else if (e.type !== 'reload') throw 0;
    } catch { throw Object.assign(new Error('That could not be passed on to the app.'), { status: 400 }); }
  }
}

// The app's own colours, read from a small copy of its picture.
async function colorsOf(jpg) {
  const { start } = await import('./ffmpeg.mjs'), { p, done } = start(['-i', 'pipe:0', '-vf', 'scale=96:54', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']), parts = []; p.stdout.on('data', (d) => parts.push(d)); p.stdin.end(jpg);
  try { await done; } catch { return { ground: null, accent: null }; } const b = Buffer.concat(parts), big = {}, bold = {};
  for (let i = 0; i + 2 < b.length; i += 3) { const c = [b[i], b[i + 1], b[i + 2]], k = c.map((v) => v >> 4).join(), sat = Math.max(...c) - Math.min(...c); (big[k] ||= [0, c])[0]++; if (sat > 70) (bold[k] ||= [0, c])[0] += sat; }
  const top = (o) => Object.values(o).sort((x, y) => y[0] - x[0])[0]; return { ground: top(big)?.[1] || null, accent: top(bold)?.[0] > 500 ? top(bold)[1] : null };
}
