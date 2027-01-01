// What every way of filming an app has in common: writing down frames, where the pointer was, and what each step did.
// camera.mjs films a page in a hidden browser, stage.mjs a program on a hidden desktop. The rest of the studio can't
// tell the two apart.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fitIn } from '../shared/timeline.js';
import { read } from './reader.mjs';

export const VIEW = [1440, 810];
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const box = (r, view = VIEW) => { const x = Math.max(0, r.x), y = Math.max(0, r.y); return [x, y, Math.min(view[0], r.x + r.w) - x, Math.min(view[1], r.y + r.h) - y].map(Math.round); };
export const around = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };

// ---------- Reading a screen ----------
const USED = /^(textbox|combobox|searchbox|spinbutton|slider|select)$/;
// A screen as the AI reads it: one line per thing, a number for everything that can be used.
export const linesOf = (l) => l.items.map((x) => (!x.ref ? `${x.role === 'canvas' ? `drawing area${x.rect ? ` from ${x.rect[0]},${x.rect[1]} to ${x.rect[0] + x.rect[2]},${x.rect[1] + x.rect[3]}` : ''}` : `${x.role} "${x.name}"`}` : `[${x.ref}] ${x.role} "${x.name}"${x.drawn && !x.icon ? ` @${x.rect[0] + (x.rect[2] >> 1)},${x.rect[1] + (x.rect[3] >> 1)}` : ''}${x.off ? ' (further down)' : `${USED.test(x.role) && x.value != null ? ` value="${x.value}"` : ''}${x.sw ? ` (${x.sw})` : x.on ? ' (on)' : x.current ? ' (current)' : ''}${x.disabled ? ' (disabled)' : ''}${x.options ? ` options: ${x.options.join(' | ')}` : ''}`}`));
export const wordsOf = (l) => l.items.filter((x) => x.role !== 'canvas' && x.role !== 'window' && x.name).map((x) => x.name);
// The same screen looks a little different every time: a clock, a new row, a counter. Its bones stay the same.
export const bones = (l) => { const n = {}; for (const x of l.items) if (x.g && !x.off) n[x.g] = (n[x.g] || 0) + 1; return [...new Set(l.items.filter((x) => x.role !== 'text' && x.role !== 'image' && !x.icon && !x.off && (!x.g || n[x.g] < 5)).map((x) => `${x.role[0]}${x.role === 'textbox' || x.role === 'select' ? x.g || x.key || x.name : x.name.replace(/\d+/g, '#').slice(0, 32)}`))].sort(); };
export const like = (a, b) => { if (!a.length && !b.length) return 1; const s = new Set(b); let n = 0; for (const x of a) if (s.has(x)) n++; return n / (a.length + b.length - n || 1); };
export const pathOf = (url) => String(url || '').replace(/[?].*$/, '').replace(/\/[0-9a-f-]{8,}|\/\d+/gi, '/#');
// Which tab is chosen, for every row of tabs on a screen. The same dialog with another tab open is another screen.
export const spotOf = (l) => { const out = {}, plain = l.items.filter((x) => x.role === 'tab' && !x.tab && !x.off); for (const x of l.items) if (x.tab && x.current) out[x.tab] = x.name; if (plain.length > 1 && plain.filter((x) => x.current).length === 1) out.tabs = plain.find((x) => x.current).name; return out; };
export const sameSpot = (a, b) => !a || !b || Object.keys(a).every((k) => !(k in b) || a[k].replace(/\d+/g, '#') === b[k].replace(/\d+/g, '#'));
// A menu that is open lies over a page that can still be read behind it. The menu is only what stands in it.
export const front = (l) => { if (l.popup?.kind !== 'menu' || !l.popup.rect || !l.items) return l; const [x, y, w, h] = l.popup.rect, items = l.items.filter(({ rect: r }) => r && r[0] + r[2] / 2 > x - 4 && r[0] + r[2] / 2 < x + w + 4 && r[1] + r[3] / 2 > y - 4 && r[1] + r[3] / 2 < y + h + 4); return items.length ? { ...l, items } : l; };
export const sameScreen = (c, b, a = front(c)) => sameSpot(a.spot || (a.items && spotOf(a)), b.spot || (b.items && spotOf(b))) && !!a.popup === !!b.popup && (a.popup?.name || '') === (b.popup?.name || '') && pathOf(a.url) === pathOf(b.url) && like(a.bones || bones(a), b.bones || bones(b)) > 0.72;
// One word for a moment of the app, for noticing that nothing changed or that the same place came back.
export const print = (l) => { const s = [l.url, l.title, l.popup?.name, ...l.items.filter((x) => !x.off).map((x) => `${x.role}${x.name}${x.value || ''}${x.on ? 1 : ''}${x.current ? 1 : ''}`)].join('|'); let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

// Finds what a plan calls 'button "New task"' among what is on the screen now. The name decides, the kind breaks ties.
const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KIN = [/^(button|link|menuitem|tab|option|treeitem|draggable|gridcell)/, /^(textbox|searchbox|combobox|spinbutton)/, /^(select|combobox)/, /^(checkbox|switch|radio)/];
export function find(items, on, least = 0.5) {
  const m = /^(?:(\w+)\s+)?["“]?(.*?)["”]?$/.exec(String(on || '').trim()), kinds = 'button link tab menuitem option checkbox radio switch textbox combobox slider treeitem searchbox spinbutton gridcell select draggable file text heading image canvas', role = m?.[1] && kinds.split(' ').includes(m[1]) ? m[1] : '', want = flat(role ? m[2] : on); if (!want && !role) return null;
  let best = null, top = 0; const set = new Set(want.split(' '));
  for (const x of items) {
    if (!x.ref && !/^(text|heading|image|canvas)$/.test(role)) continue; const name = flat(x.name), kin = !role || x.role === role ? 1 : KIN.some((k) => k.test(role) && k.test(x.role)) ? 0.92 : 0.5; let s = 0;
    if (name === want) s = 1; else if (want && name && (name.startsWith(`${want} `) || want.startsWith(`${name} `))) s = 0.86; else if (want.length > 2 && name.includes(want)) s = 0.76; else if (want) { const has = name.split(' ').filter((w) => set.has(w)).length; s = (has / Math.max(set.size, name.split(' ').length)) * 0.72; }
    s *= kin * (x.disabled ? 0.7 : 1) * (x.off ? 0.97 : 1); if (s > top) { top = s; best = x; }
  }
  return top >= least ? best : null;
}

export class Recorder {
  constructor({ signal, view = VIEW, typing = 1 } = {}) { this.signal = signal; this.view = [...view]; this.typing = typing; this.mouse = [view[0] * 0.62, view[1] * 0.7]; this.errors = []; this.quick = false; this.deep = false; this.fields = new Map(); this.hands = false; this.win = null; this.at = 0; }
  secrets() { return [...new Set(this.fields.values())].filter((v) => v.length >= 6); }

  // ---------- Recording ----------
  frame(buf, at) {
    this.last = buf; this.at = Date.now(); this.onLive?.(buf);
    const k = this.take; if (!k || k.off) return;
    if (k.frames.length && at <= k.frames.at(-1)) at = k.frames.at(-1) + 1;
    writeFileSync(join(k.dir, `${k.frames.length}.jpg`), buf); k.frames.push(at);
  }
  begin(dir) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    this.take = { dir, frames: [], cursor: [[Date.now(), ...this.spot(...this.mouse)]], steps: [], off: false, ...(this.win ? { wins: [[Date.now(), ...this.win]] } : {}) };
    if (this.last) this.frame(this.last, Date.now());
  }
  // While the AI thinks nothing worth keeping happens, so nothing is written.
  rest(off) { const k = this.take; if (!k || k.off === off) return; k.off = off; if (!off && this.last) this.frame(this.last, Date.now()); }
  // Times count from the first frame, in milliseconds.
  end() {
    const k = this.take; this.take = null; if (!k) return null; const t0 = k.frames[0] ?? Date.now(), t = (x) => Math.max(0, Math.round(x - t0)), size = [...this.view];
    return { size, ...(k.wins ? { wins: k.wins.map(([a, w, h]) => [t(a), w, h]) } : {}), frames: k.frames.map(t), cursor: k.cursor.map(([a, x, y]) => [t(a), Math.round(x), Math.round(y)]), steps: k.steps.map((s) => ({ ...s, t0: t(s.t0), t1: t(s.t1), t2: t(s.t2), ...(s.t3 ? { t3: t(s.t3) } : {}), ...(s.click ? { click: t(s.click) } : {}), ...(s.keys ? { keys: s.keys.map(([at, ...x]) => [t(at), ...x]) } : {}) })) };
  }

  // A program may fold into a small window, or grow. Everything written down is in the measure of the picture, so the film can
  // show that window as it was and still knows where things are in it.
  sized(size, at = Date.now()) {
    if (!size?.[0] || !size[1]) return; const now = this.win || this.view; if (Math.abs(size[0] - now[0]) < 3 && Math.abs(size[1] - now[1]) < 3) return;
    this.win = Math.abs(size[0] - this.view[0]) < 3 && Math.abs(size[1] - this.view[1]) < 3 ? null : [...size]; const k = this.take; if (k) { (k.wins ||= []).push([at, ...(this.win || this.view)]); k.cursor.push([Math.max(at, k.cursor.at(-1)?.[0] || 0), ...this.spot(...this.mouse)]); }
  }
  spot(x, y) { if (!this.win) return [x, y]; const f = fitIn(this.win, this.view); return [Math.min(f.w, Math.max(0, x * f.k)) + f.x, Math.min(f.h, Math.max(0, y * f.k)) + f.y]; }
  place(r) { if (!this.win || !r) return r; const [x, y] = this.spot(r[0], r[1]), [a, b] = this.spot(r[0] + r[2], r[1] + r[3]); return [x, y, a - x, b - y].map(Math.round); }

  // The way a hand moves: off quickly, along a slight curve, slowing into the target.
  async move(x, y) {
    const [a, b] = this.mouse, far = Math.hypot(x - a, y - b); if (far < 2) return;
    if (this.quick) { this.mouse = [x, y]; await this.point(x, y); return; }
    const ms = Math.min(850, Math.max(260, 220 + far * 0.62)), bend = Math.min(46, far * 0.09) * (x > a ? -1 : 1), t0 = Date.now();
    for (;;) {
      const p = Math.min(1, (Date.now() - t0) / ms), e = p < 1 ? p * p * p * (10 + p * (6 * p - 15)) : 1, arc = Math.sin(Math.PI * e) * bend, X = a + (x - a) * e - ((y - b) / far) * arc, Y = b + (y - b) * e + ((x - a) / far) * arc;
      this.mouse = [X, Y]; this.take?.cursor.push([Date.now(), ...this.spot(X, Y)]); await this.point(X, Y); if (p >= 1) return; await pause(9);
    }
  }
  // Words that a page paints by itself, such as on a map or a chart, are only in the picture. They are read off it.
  async painted(l) {
    const all = l.items.filter((x) => x.role === 'canvas' && x.rect && x.rect[2] * x.rect[3] > this.view[0] * this.view[1] * 0.08); if (this.native || this.unread || !all.length || !this.last) return [];
    try { return (await read(this.last, this.view[0])).filter(([n, x, y, w, h]) => /[\p{L}\p{N}]{2}|\d/u.test(n) && all.some(({ rect: r }) => x + w / 2 > r[0] && x + w / 2 < r[0] + r[2] && y + h / 2 > r[1] && y + h / 2 < r[1] + r[3])); } catch (e) { this.unread = true; console.error('sight:', e.message); return []; }
  }
  // Waits for words, or for what is moving to come to an end, such as a bar that fills up. Whether that was really seen is
  // written down: nobody may later say that something finished when it did not.
  async until(s, rec) {
    const from = Date.now(), most = Math.min(90, +s.seconds || (s.for && s.planned && !this.quick ? 40 : 8)) * 1000, want = String(s.for || '').toLowerCase(); if (want) rec.for = s.for; let next = from + 3000, ink = false;
    for (;;) {
      this.signal?.throwIfAborted(); const gone = Date.now() - from; if (want && (await this.look()).items.some((x) => x.name.toLowerCase().includes(want))) { rec.met = 'words'; break; }
      if (want && !ink && Date.now() > next) { next = Infinity; this.painted(await this.look()).then((all) => { ink = all.some(([n]) => n.toLowerCase().includes(want)); next = Date.now() + 5000; }, () => {}); } if (ink) { rec.met = 'words'; break; }
      if (want && gone > 5000 && Date.now() - this.at > 4000) { rec.met = 'rest'; break; } if (gone >= most) { if (want) rec.met = 'no'; break; } await pause(300);
    }
    rec.waited = Date.now() - from;
  }
  async lives(most = 3200) {
    const seen = async (ms) => { const n = this.take?.frames.length || 0; await pause(ms); return (this.take?.frames.length || 0) - n; }; if (Date.now() - this.at > 700 || (await seen(500)) < 4) return false;
    for (const end = Date.now() + most - 500; Date.now() < end;) { this.signal?.throwIfAborted(); if (!(await seen(400))) break; } return true;
  }
  // One step, and everything the cut will need to know about it: when it happened, where, and what came of it.
  async step(s) {
    const k = this.take, was = await this.look(); this.sized(was.size); const before = new Set(wordsOf(was)), rec = { do: s.do, label: s.label || '', t0: Date.now(), keep: s.keep !== false, ...(s.planned ? { planned: true } : {}), from: print(was) }, had = k && !k.steps.length ? regions(was).map(([n, ...r]) => [n, ...this.place(r)]) : null;
    // The numbers are from an earlier look. If the screen has moved on, the thing that was meant is found again by its name.
    if (s.ref && s.name != null && !was.items.some((x) => x.ref === s.ref && x.name === s.name)) s = { ...s, ref: was.items.find((x) => x.ref && x.name === s.name && (!s.role || x.role === s.role))?.ref || 0 };
    const seen0 = this.last; const used = s.ref ? was.items.find((x) => x.ref === s.ref) : null; this.rest(false); await this.fresh();
    try { await this.perform(s, rec); }
    catch (e) { this.signal?.throwIfAborted(); rec.t1 = Date.now(); rec.keep = false; rec.error = /Target|closed|crash|Session/i.test(e.message) && !/dialog/i.test(e.message) ? 'The window closed.' : e.message.split('\n')[0]; }
    if (rec.rect) rec.rect = this.place(rec.rect); const now = await this.look().catch(() => was); this.sized(now.size, rec.click || rec.t0); rec.t2 = Date.now(); rec.to = print(now); rec.moved = pathOf(now.url) !== pathOf(was.url);
    rec.shown = [...new Set(wordsOf(now).filter((w) => !before.has(w)))].slice(0, 24); { const left = new Set(wordsOf(now)); rec.gone = [...before].filter((w) => !left.has(w)).length; } if (now.popup) rec.popup = this.place(now.popup.rect); else if (was.popup) rec.shut = true;
    if (!rec.moved) { const c = await this.changed().catch(() => null); if (c && c.w > 0 && c.h > 0) rec.result = this.place(box(c, this.win || this.view)); }
    // Which way a switch went, and how the switches on the screen stand now. Whoever writes about it has to know.
    const after = used?.sw && now.items.find((x) => x.sw && x.name === used.name && x.role === used.role); if (after && after.sw !== used.sw) rec.turned = after.sw; const flags = now.items.filter((x) => x.sw && !x.off && x.name).slice(0, 14).map((x) => [x.name.slice(0, 60), x.sw]); if (flags.length) rec.flags = flags;
    // The picture can change a lot without a word changing, such as a photo that opens.
    if (seen0 && this.last && Math.abs(this.last.length / seen0.length - 1) > 0.03) rec.drawn = true;
    // Where the words are, so the camera can go to what the narrator talks about.
    rec.seen = regions(now).map(([n, ...r]) => [n, ...this.place(r)]); if (!this.quick && rec.keep) { const ink = await this.painted(now), was0 = new Set(this.ink); this.ink = ink.map((x) => x[0]); rec.shown.push(...[...new Set(this.ink)].filter((w) => !was0.has(w) && !before.has(w)).slice(0, 14)); rec.seen.push(...ink.map(([n, ...r]) => [n, ...this.place(r)])); } if (had) rec.had = had;
    // Something is still moving, such as a download or an animation: a few seconds more of it, so that the film has a living
    // picture to talk over instead of a frozen one.
    if (k && !k.off && !this.quick && !rec.error && rec.keep && (await this.lives())) rec.t3 = Date.now(); this.rest(true); k?.steps.push(rec); this.lastStep = rec; return rec;
  }
}
// The things on a screen a person would point at, with their place. Rows of one list stand for themselves up to a point.
export function regions(l, most = 80) {
  const n = {}, out = []; for (const x of l.items) { if (x.off || !x.rect || x.role === 'window' || !x.name || x.name.length < 2) continue; if (x.g && (n[x.g] = (n[x.g] || 0) + 1) > 30) continue; out.push([x.name.slice(0, 60), ...x.rect]); }
  return out.sort((a, b) => b[3] * b[4] - a[3] * a[4]).slice(0, most);
}
