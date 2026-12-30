// What every way of filming an app has in common: writing down frames, where the pointer was, and what each step did.
// camera.mjs films a page in a hidden browser, stage.mjs a program on a hidden desktop. The rest of the studio can't
// tell the two apart.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const VIEW = [1440, 810];
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const box = (r, view = VIEW) => { const x = Math.max(0, r.x), y = Math.max(0, r.y); return [x, y, Math.min(view[0], r.x + r.w) - x, Math.min(view[1], r.y + r.h) - y].map(Math.round); };
export const around = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };

// ---------- Reading a screen ----------
const USED = /^(textbox|combobox|searchbox|spinbutton|slider|select)$/;
// A screen as the AI reads it: one line per thing, a number for everything that can be used.
export const linesOf = (l) => l.items.map((x) => (!x.ref ? `${x.role === 'canvas' ? `drawing area${x.rect ? ` from ${x.rect[0]},${x.rect[1]} to ${x.rect[0] + x.rect[2]},${x.rect[1] + x.rect[3]}` : ''}` : `${x.role} "${x.name}"`}` : `[${x.ref}] ${x.role} "${x.name}"${x.drawn && !x.icon ? ` @${x.rect[0] + (x.rect[2] >> 1)},${x.rect[1] + (x.rect[3] >> 1)}` : ''}${x.off ? ' (further down)' : `${USED.test(x.role) && x.value != null ? ` value="${x.value}"` : ''}${x.on ? ' (on)' : x.current ? ' (current)' : ''}${x.disabled ? ' (disabled)' : ''}${x.options ? ` options: ${x.options.join(' | ')}` : ''}`}`));
export const wordsOf = (l) => l.items.filter((x) => x.role !== 'canvas' && x.role !== 'window' && x.name).map((x) => x.name);
// The same screen looks a little different every time: a clock, a new row, a counter. Its bones stay the same.
export const bones = (l) => { const n = {}; for (const x of l.items) if (x.g && !x.off) n[x.g] = (n[x.g] || 0) + 1; return [...new Set(l.items.filter((x) => x.role !== 'text' && x.role !== 'image' && !x.icon && !x.off && (!x.g || n[x.g] < 5)).map((x) => `${x.role[0]}${x.role === 'textbox' || x.role === 'select' ? x.g || x.key || x.name : x.name.replace(/\d+/g, '#').slice(0, 32)}`))].sort(); };
export const like = (a, b) => { if (!a.length && !b.length) return 1; const s = new Set(b); let n = 0; for (const x of a) if (s.has(x)) n++; return n / (a.length + b.length - n || 1); };
export const pathOf = (url) => String(url || '').replace(/[?].*$/, '').replace(/\/[0-9a-f-]{8,}|\/\d+/gi, '/#');
export const sameScreen = (a, b) => !!a.popup === !!b.popup && (a.popup?.name || '') === (b.popup?.name || '') && pathOf(a.url) === pathOf(b.url) && like(a.bones || bones(a), b.bones || bones(b)) > 0.72;
// One word for a moment of the app, for noticing that nothing changed or that the same place came back.
export const print = (l) => { const s = [l.url, l.title, l.popup?.name, ...l.items.filter((x) => !x.off).map((x) => `${x.role}${x.name}${x.value || ''}${x.on ? 1 : ''}${x.current ? 1 : ''}`)].join('|'); let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

// Finds what a plan calls 'button "New task"' among what is on the screen now. The name decides, the kind breaks ties.
const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KIN = [/^(button|link|menuitem|tab|option|treeitem|draggable|gridcell)/, /^(textbox|searchbox|combobox|spinbutton)/, /^(select|combobox)/, /^(checkbox|switch|radio)/];
export function find(items, on) {
  const m = /^(?:(\w+)\s+)?["“]?(.*?)["”]?$/.exec(String(on || '').trim()), kinds = 'button link tab menuitem option checkbox radio switch textbox combobox slider treeitem searchbox spinbutton gridcell select draggable file text heading image canvas', role = m?.[1] && kinds.split(' ').includes(m[1]) ? m[1] : '', want = flat(role ? m[2] : on); if (!want && !role) return null;
  let best = null, top = 0; const set = new Set(want.split(' '));
  for (const x of items) {
    if (!x.ref && !/^(text|heading|image|canvas)$/.test(role)) continue; const name = flat(x.name), kin = !role || x.role === role ? 1 : KIN.some((k) => k.test(role) && k.test(x.role)) ? 0.92 : 0.5; let s = 0;
    if (name === want) s = 1; else if (want && name && (name.startsWith(`${want} `) || want.startsWith(`${name} `))) s = 0.86; else if (want.length > 2 && name.includes(want)) s = 0.76; else if (want) { const has = name.split(' ').filter((w) => set.has(w)).length; s = (has / Math.max(set.size, name.split(' ').length)) * 0.72; }
    s *= kin * (x.disabled ? 0.7 : 1) * (x.off ? 0.97 : 1); if (s > top) { top = s; best = x; }
  }
  return top >= 0.5 ? best : null;
}

export class Recorder {
  constructor({ signal, view = VIEW, typing = 1 } = {}) { this.signal = signal; this.view = [...view]; this.typing = typing; this.mouse = [view[0] * 0.62, view[1] * 0.7]; this.errors = []; this.quick = false; this.deep = false; this.fields = new Map(); this.hands = false; }
  secrets() { return [...new Set(this.fields.values())].filter((v) => v.length >= 6); }

  // ---------- Recording ----------
  frame(buf, at) {
    this.last = buf; this.onLive?.(buf);
    const k = this.take; if (!k || k.off) return;
    if (k.frames.length && at <= k.frames.at(-1)) at = k.frames.at(-1) + 1;
    writeFileSync(join(k.dir, `${k.frames.length}.jpg`), buf); k.frames.push(at);
  }
  begin(dir) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    this.take = { dir, frames: [], cursor: [[Date.now(), ...this.mouse]], steps: [], off: false };
    if (this.last) this.frame(this.last, Date.now());
  }
  // While the AI thinks nothing worth keeping happens, so nothing is written.
  rest(off) { const k = this.take; if (!k || k.off === off) return; k.off = off; if (!off && this.last) this.frame(this.last, Date.now()); }
  // Times count from the first frame, in milliseconds.
  end() {
    const k = this.take; this.take = null; if (!k) return null; const t0 = k.frames[0] ?? Date.now(), t = (x) => Math.max(0, Math.round(x - t0)), size = [...this.view];
    return { size, frames: k.frames.map(t), cursor: k.cursor.map(([a, x, y]) => [t(a), Math.round(x), Math.round(y)]), steps: k.steps.map((s) => ({ ...s, t0: t(s.t0), t1: t(s.t1), t2: t(s.t2), ...(s.click ? { click: t(s.click) } : {}), ...(s.keys ? { keys: s.keys.map(([at, ...x]) => [t(at), ...x]) } : {}) })) };
  }

  // The way a hand moves: off quickly, along a slight curve, slowing into the target.
  async move(x, y) {
    const [a, b] = this.mouse, far = Math.hypot(x - a, y - b); if (far < 2) return;
    if (this.quick) { this.mouse = [x, y]; await this.point(x, y); return; }
    const ms = Math.min(850, Math.max(260, 220 + far * 0.62)), bend = Math.min(46, far * 0.09) * (x > a ? -1 : 1), t0 = Date.now();
    for (;;) {
      const p = Math.min(1, (Date.now() - t0) / ms), e = p < 1 ? p * p * p * (10 + p * (6 * p - 15)) : 1, arc = Math.sin(Math.PI * e) * bend, X = a + (x - a) * e - ((y - b) / far) * arc, Y = b + (y - b) * e + ((x - a) / far) * arc;
      this.mouse = [X, Y]; this.take?.cursor.push([Date.now(), X, Y]); await this.point(X, Y); if (p >= 1) return; await pause(9);
    }
  }
  // One step, and everything the cut will need to know about it: when it happened, where, and what came of it.
  async step(s) {
    const k = this.take, was = await this.look(), before = new Set(wordsOf(was)), rec = { do: s.do, label: s.label || '', t0: Date.now(), keep: s.keep !== false, ...(s.planned ? { planned: true } : {}), from: print(was) };
    // The numbers are from an earlier look. If the screen has moved on, the thing that was meant is found again by its name.
    if (s.ref && s.name != null && !was.items.some((x) => x.ref === s.ref && x.name === s.name)) s = { ...s, ref: was.items.find((x) => x.ref && x.name === s.name && (!s.role || x.role === s.role))?.ref || 0 };
    this.rest(false); await this.fresh();
    try { await this.perform(s, rec); }
    catch (e) { this.signal?.throwIfAborted(); rec.t1 = Date.now(); rec.keep = false; rec.error = /Target|closed|crash|Session/i.test(e.message) && !/dialog/i.test(e.message) ? 'The window closed.' : e.message.split('\n')[0]; }
    const now = await this.look().catch(() => was); rec.t2 = Date.now(); rec.to = print(now); rec.moved = pathOf(now.url) !== pathOf(was.url);
    rec.shown = [...new Set(wordsOf(now).filter((w) => !before.has(w)))].slice(0, 24); if (now.popup) rec.popup = now.popup.rect; else if (was.popup) rec.shut = true;
    if (!rec.moved) { const c = await this.changed().catch(() => null); if (c && c.w > 0 && c.h > 0) rec.result = box(c, this.view); }
    // Where the words are, so the camera can go to what the narrator talks about.
    rec.seen = regions(now); this.rest(true); k?.steps.push(rec); this.lastStep = rec; return rec;
  }
}
// The things on a screen a person would point at, with their place. Rows of one list stand for themselves up to a point.
export function regions(l, most = 46) {
  const n = {}, out = []; for (const x of l.items) { if (x.off || !x.rect || x.role === 'window' || !x.name || x.name.length < 2) continue; if (x.g && (n[x.g] = (n[x.g] || 0) + 1) > 6) continue; out.push([x.name.slice(0, 60), ...x.rect]); }
  return out.sort((a, b) => b[3] * b[4] - a[3] * a[4]).slice(0, most);
}
