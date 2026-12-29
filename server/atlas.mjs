// The index of an app. It is written for a machine: every screen the app has, what each is for, what can be used on it and
// where that leads. It is made by trying the controls, kept with the app in the library, used by every film of it, and
// brought up to date screen by screen when the app changes. How it reads for an AI is at the end of the first part: one
// line per screen to choose from, and the full detail only of the screens that are asked for.
import { bones, find, like, pathOf, sameScreen } from './recorder.mjs';

export const EDITION = 2;
export const blank = () => ({ v: EDITION, at: Date.now(), home: '', next: 1, full: false, left: 0, screens: [], edges: [], dead: [], lessons: [], tried: 0 });
// An index made by an earlier version keeps what it knows, and is carried on from there.
export function revive(a) {
  if (!a?.screens?.length || a.v > EDITION) return null; if (a.v === EDITION) return a;
  const did = new Set([...a.edges.map((e) => `${e.from} ${e.on}`), ...a.dead.map((d) => `${d.at} ${d.on}`)]); for (const s of a.screens) for (const u of s.uses) if (did.has(`${s.id} ${u.on}`)) u.done = 1;
  return { ...blank(), ...a, v: EDITION, full: false, next: Math.max(...a.screens.map((s) => +s.id.slice(1))) + 1 };
}
const nameOf = (l) => l.popup?.name || l.items.find((x) => x.role === 'heading' && !x.off)?.name || l.items.find((x) => x.current)?.name || l.title || 'Screen';
const USE = (x) => x.ref && x.role !== 'file', EVERY = /^(nav|top|foot)$/, plain = (s) => s.replace(/\d+/g, '#');
export const keyOf = (x) => `${x.role} "${x.name}"`;
// The screen a look shows, when the index has it.
export const locate = (atlas, l) => { const b = bones(l); let best = null, top = 0; for (const s of atlas.screens) { const n = like(b, s.bones); if (!sameScreen({ ...l, bones: b }, s) && !(n > 0.88 && b.length > 5 && nameOf(l).slice(0, 60) === s.name && (l.popup?.name || '') === (s.popup?.name || ''))) continue; if (n > top) { top = n; best = s; } } return best; };
// What is on a screen, as it is written down. The rows of a long list are written as one.
function record(l) {
  const n = {}; for (const x of l.items) if (x.g) n[x.g] = (n[x.g] || 0) + 1; const rows = {}, uses = [];
  for (const x of l.items) { if (!USE(x)) continue; if (x.g && n[x.g] > 4 && x.at !== 'nav') { (rows[x.g] ||= { role: x.role, n: 0, eg: [], on: keyOf(x) }).n++; if (rows[x.g].eg.length < 3 && x.name) rows[x.g].eg.push(x.name.slice(0, 40)); if (rows[x.g].n > 60) continue; } uses.push({ on: keyOf(x), role: x.role, name: x.name, rect: x.rect, ...(x.at ? { at: x.at } : {}), ...(x.options ? { options: x.options } : {}), ...(x.disabled ? { disabled: true } : {}), ...(x.current ? { current: true } : {}), ...(x.submit ? { submit: true } : {}), ...(x.href ? { href: x.href } : {}), ...(x.off ? { off: true } : {}), ...(x.g && n[x.g] > 4 && x.at !== 'nav' ? { row: x.g } : {}) }); }
  return { url: l.url, title: l.title, size: l.size, popup: l.popup ? { name: l.popup.name, rect: l.popup.rect } : null, bones: bones(l), shape: [...new Set(l.items.map((x) => x.g).filter((g) => g?.length > 4))].sort(), uses: uses.slice(0, 400), rows: Object.values(rows).filter((r) => r.n > 4), words: l.items.filter((x) => (x.role === 'text' || x.role === 'heading') && !x.off).map((x) => x.name).slice(0, 24) };
}
// A screen that is known already, as it looks today. True when what can be done on it is no longer the same.
function renew(atlas, s, l) {
  const now = record(l), gist = (x) => new Set(x.uses.filter((u) => !u.row || u.href).map((u) => plain(u.on))), a = gist(s), b = gist(now), other = a.size !== b.size || [...a].some((k) => !b.has(k)), did = new Set(s.uses.filter((u) => u.done).map((u) => u.on)), far = like(now.bones, s.bones);
  Object.assign(s, now); if (!l.popup) s.name = nameOf(l).slice(0, 60); for (const u of s.uses) if (did.has(u.on)) u.done = 1; if (!other) return false;
  // What it led to is looked at again where that costs little: a pop-up opens in place, a page is visited by itself.
  const has = new Map(s.uses.map((u) => [u.on, u])), kind = Object.fromEntries(atlas.screens.map((x) => [x.id, x.kind])), again = (on) => { const u = has.get(on); if (u) delete u.done; };
  atlas.edges = atlas.edges.filter((e) => e.from !== s.id || e.how === 'escape' || has.has(e.on)); for (const e of atlas.edges) if (e.from === s.id && e.how !== 'escape' && kind[e.to] !== 'page' && !(has.get(e.on).row && !has.get(e.on).href)) { e.again = 1; again(e.on); }
  for (const d of atlas.dead) if (d.at === s.id) again(d.on); atlas.dead = atlas.dead.filter((d) => d.at !== s.id); if (far < 0.7) delete s.what; s.changed = Date.now(); return true;
}
// The pages of one kind, such as the articles of a site, are built alike. Three of them say what there is to say.
const folder = (url) => pathOf(url).replace(/[^/]*$/, '');
const kin = (atlas, l, shape) => { const f = folder(l.url); if (l.popup || shape.length < 4 || f.length < 2) return null; const all = atlas.screens.filter((s) => s.kind === 'page' && folder(s.url) === f && s.shape && like(s.shape, shape) > 0.8); return all.length > 2 ? all[0] : null; };
// Writes a screen down, or finds it. expect: the screen that should be here, which may have changed past recognition.
// seen: the screens this visit has met so far. A known one that is met for the first time is brought up to date.
export function chart(atlas, l, from, by = '', { expect, seen, nav = true } = {}) {
  let was = locate(atlas, l); if (!was && expect && !seen?.has(expect.id) && expect.kind === (l.popup?.kind || 'page') && pathOf(expect.url) === pathOf(l.url)) was = expect;
  if (was) { const other = !!seen && !seen.has(was.id) && renew(atlas, was, l); seen?.add(was.id); return [was, false, other]; }
  const now = record(l), twin = nav ? null : kin(atlas, l, now.shape); if (twin) { twin.kin = (twin.kin || 0) + 1; return [twin, false, false]; }
  const s = { id: `S${atlas.next++}`, name: (l.popup && !l.popup.name && by ? by : nameOf(l)).slice(0, 60), kind: l.popup?.kind || 'page', on: from?.id || '', ...now };
  atlas.screens.push(s); seen?.add(s.id); return [s, true, false];
}
export const link = (atlas, from, to, on, how = 'click') => { if (from.id !== to.id && !atlas.edges.some((e) => e.from === from.id && e.to === to.id)) atlas.edges.push({ from: from.id, to: to.id, on, how }); };
// What the menus that are on every page lead to, found out once.
const menus = (atlas) => { const at = Object.fromEntries(atlas.screens.map((s) => [s.id, new Set(s.uses.filter((u) => EVERY.test(u.at)).map((u) => u.on))])), out = new Map(); for (const e of atlas.edges) if (at[e.from]?.has(e.on) && !out.has(e.on)) out.set(e.on, e); return out; };
// Every screen that can be reached from one, with the last step of the shortest way to it.
export function reach(atlas, from) {
  const seen = new Map([[from, null]]), deep = { [from]: 0 }, line = [from], shared = menus(atlas), by = Object.fromEntries(atlas.screens.map((s) => [s.id, []])); for (const e of atlas.edges) by[e.from]?.push(e);
  for (const s of atlas.screens) if (s.kind === 'page') for (const u of s.uses) { const e = EVERY.test(u.at) && shared.get(u.on); if (e && e.to !== s.id && !by[s.id].some((x) => x.on === u.on)) by[s.id].push({ ...e, from: s.id }); }
  while (line.length) { const at = line.shift(); for (const e of by[at] || []) if (!seen.has(e.to) && by[e.to]) { seen.set(e.to, e); deep[e.to] = deep[at] + 1; line.push(e.to); } }
  return { seen, deep };
}
// The shortest way from one screen to another, as the edges to take.
export function route(atlas, from, to) { const { seen } = reach(atlas, from); if (!seen.has(to)) return null; const way = []; for (let x = seen.get(to); x; x = seen.get(x.from)) way.unshift(x); return way; }

// ---------- As an AI reads it ----------
// S = screen, > = leads to, ! = does nothing, # = a list. A screen costs a few dozen words this way, a picture of it more than ten times that.
const SHORT = { button: 'b', link: 'l', tab: 't', menuitem: 'm', textbox: 'i', searchbox: 'i', combobox: 'c', select: 's', checkbox: 'x', radio: 'r', switch: 'x', option: 'o', treeitem: 'o', slider: 'z' };
const KEY = 'KEY S=screen b=button l=link t=tab m=menu item i=text field c,s=choice x=on/off r=radio o=item; >S leads there; ! does nothing; ~ changes or sends something, so it was not tried; - disabled; #=list; = what the screen is for';
function common(atlas) { const n = {}, pages = atlas.screens.filter((s) => s.kind === 'page'); for (const s of pages) for (const u of new Set(s.uses.map((x) => x.on))) n[u] = (n[u] || 0) + 1; return new Set(pages.length > 2 ? Object.keys(n).filter((k) => n[k] > pages.length * 0.7) : []); }
function scribe(atlas) {
  const dead = new Set(atlas.dead.map((d) => `${d.at} ${d.on}`)), to = {}, shared = menus(atlas), all = common(atlas); for (const e of atlas.edges) to[`${e.from} ${e.on}`] = e.to;
  const leads = (s, u) => to[`${s.id} ${u.on}`] || (EVERY.test(u.at) && shared.get(u.on)?.to) || '', own = (s) => { const met = new Set(); return s.uses.filter((u) => !all.has(u.on) && (!u.row || leads(s, u) || (!met.has(u.row) && met.add(u.row)))); };
  const one = (s, u) => { const t = leads(s, u); return `${SHORT[u.role] || u.role}"${u.name.slice(0, 48)}"${u.options ? `(${u.options.slice(0, 8).join('|')})` : ''}${t ? `>${t}` : dead.has(`${s.id} ${u.on}`) ? '!' : PRESS.test(u.role) && !safe(u, false, s) && !u.disabled ? '~' : ''}${u.disabled ? '-' : ''}`; };
  const head = (s) => `${s.id}${s.id === atlas.home ? '*' : ''} ${s.kind === 'page' ? pathOf(s.url) || 'window' : `${s.kind} on ${s.on || '?'}`} "${s.name}"${s.what ? ` = ${s.what}` : ''}`;
  const detail = (s) => `${head(s)}: ${own(s).map((u) => one(s, u)).join(' ')}${s.rows.length ? ` ${s.rows.map((r) => `#${r.n} ${r.eg.map((x) => `"${x}"`).join(',')}`).join(' ')}` : ''}${s.words.length ? ` | ${s.words.filter((w) => w !== s.name).slice(0, 9).join(' / ').slice(0, 260)}` : ''}`;
  const brief = (s) => { const out = [...new Set(own(s).map((u) => leads(s, u)).filter((t) => t && t !== s.id))], rest = own(s).filter((u) => !leads(s, u)).length; return `${head(s)}${out.length ? ` >${out.slice(0, 14).join(',')}${out.length > 14 ? '…' : ''}` : ''}${rest ? ` +${rest}` : ''}`; };
  const every = () => { if (!all.size) return []; const s = atlas.screens.find((x) => x.kind === 'page' && [...all].every((k) => x.uses.some((u) => u.on === k))) || atlas.screens[0]; return [`EVERY PAGE: ${s.uses.filter((u) => all.has(u.on)).map((u) => { const e = atlas.edges.find((x) => x.on === u.on); return one(s, u).replace(/(>S\d+)?$/, e ? `>${e.to}` : ''); }).join(' ')}`]; };
  const learned = atlas.lessons.length ? [`LEARNED: ${atlas.lessons.slice(-14).join('; ')}`] : []; return { detail, brief, every, learned };
}
const fit = (lines, room) => { let out = '', n = 0; for (const l of lines) { if (out.length + l.length > room) return `${out}(${lines.length - n} more left out)`; out += `${l}\n`; n++; } return out.trim(); };
// Every screen in one line: what it is, what it is for, where it leads and how many other controls it has.
export const index = (atlas, room = 40000) => { const w = scribe(atlas); return fit([KEY, ...w.every(), ...atlas.screens.map(w.brief)], room); };
export const details = (atlas, ids, room = 13000) => { const w = scribe(atlas), set = new Set(ids); return fit(atlas.screens.filter((s) => set.has(s.id)).map(w.detail), room); };
// All of it, when the app is small enough.
export function write(atlas, room = Infinity) { if (!atlas?.screens.length) return ''; const w = scribe(atlas), out = [KEY, ...w.every(), ...atlas.screens.map(w.detail), ...w.learned].join('\n'); return out.length <= room ? out : ''; }
// The index and, for as long as there is room, the detail of the screens that matter and of what lies next to them.
export function view(atlas, ids = [], room = 16000) {
  if (!atlas?.screens.length) return ''; const all = write(atlas, room); if (all) return all;
  const near = new Set(ids), w = scribe(atlas); for (const id of ids) for (const e of atlas.edges) if (e.from === id) near.add(e.to); if (!near.size) for (const id of core(atlas)) near.add(id);
  const top = index(atlas, room * 0.6), by = Object.fromEntries(atlas.screens.map((s) => [s.id, s]));
  return [top, 'IN DETAIL', fit([...near].filter((id) => by[id]).map((id) => w.detail(by[id])), room - top.length - 600), ...w.learned.map((x) => x.slice(0, 500))].join('\n');
}
// The screens an app turns on: many ways lead there, or there is something to fill in.
export const core = (atlas, most = 30) => { const n = {}; for (const e of atlas.edges) n[e.to] = (n[e.to] || 0) + 1; const of = (s) => (s.id === atlas.home ? 99 : 0) + Math.min(6, n[s.id] || 0) + s.uses.filter((u) => /^(textbox|select|combobox|checkbox)$/.test(u.role)).length; return [...atlas.screens].sort((a, b) => of(b) - of(a)).slice(0, most).map((s) => s.id); };
export const lesson = (atlas, text) => { if (!atlas || atlas.lessons.includes(text)) return; atlas.lessons.push(text); if (atlas.lessons.length > 40) atlas.lessons.shift(); };
export const count = (atlas) => ({ at: atlas.at, screens: atlas.screens.length, ways: atlas.edges.length, controls: atlas.screens.reduce((n, s) => n + s.uses.length, 0), lessons: atlas.lessons.length, full: !!atlas.full, left: atlas.left || 0 });
// Whether every control a recipe names is still somewhere in the app. A recipe that names one that is gone is out of date.
export function holds(atlas, steps) { const words = new Set(atlas.screens.flatMap((s) => [...s.uses.map((u) => u.name), s.name, ...s.words, ...s.rows.flatMap((r) => r.eg), ...s.uses.flatMap((u) => u.options || [])]).map((x) => x.toLowerCase().trim())), said = steps.flatMap((t) => [...t.matchAll(/["“]([^"”]{1,60})["”]/g)].map((m) => m[1])); return said.every((x) => { const w = x.toLowerCase().trim(); return words.has(w) || (w.length > 3 && [...words].some((k) => k.includes(w))); }); }

// ---------- Exploring ----------
// Things an explorer keeps its hands off: they cannot be taken back, cost money, reach other people or end the app.
const NEVER = /\b(delete|remove|trash|discard|erase|clear( all| data)?|reset|log ?out|sign ?out|log ?off|unsubscribe|deactivate|pay|buy|purchase|checkout|subscribe|upgrade|billing|send|publish|deploy|release|invite|transfer|uninstall|shut ?down|restart|quit|exit|terminate|kill|revoke|ban|block|report|leave|archive|empty|format|print|download|upload|export|import|browse|choose file|connect|sign ?in with|continue with|call|donate|install|update now|minimi[sz]e|maximi[sz]e|restore down|always on top)\b/i;
const FINAL = /\b(save|submit|confirm|apply|ok|yes|accept|agree|finish|done|create|post|add)\b/i, OPENS = /\b(new|add|create|open|view|details?|edit|settings|preferences|options|filter|sort|more|menu|about|help|show|overview|profile|dashboard|all)\b/i;
const PRESS = /^(button|link|tab|menuitem\w*|option|treeitem|gridcell)$/;
export const safe = (u, live, s) => !(s && s.kind !== 'page' && FINAL.test(u.name)) && !(FINAL.test(u.name) && !OPENS.test(u.name)) && !u.disabled && !!u.name && !NEVER.test(u.name) && PRESS.test(u.role) && !(live && u.submit);
const BACK = /^(cancel|close|back|dismiss|×|x)$/i;
const worth = (u, s) => (u.at === 'nav' ? 9 : u.role === 'tab' ? 8 : u.role === 'menuitem' ? 7 : 4) + (OPENS.test(u.name) ? 3 : 0) + (u.at === 'top' ? 1 : 0) - (u.at === 'foot' ? 4 : 0) - (s.kind !== 'page' ? 2 : 0) - (BACK.test(u.name) ? 6 : 0) - (u.off ? 1 : 0) - (u.name.length > 50 ? 2 : 0);

// Tries every control there is, best first, and writes down where each one leads. Nothing is typed, nothing is tried
// twice, and a way back is always looked up instead of guessed. It ends when nothing is left to try, not after a count:
// the limits are only there for apps without an end, and what was not reached by then is said. With check, the screens
// that are known already are visited first, and only what is new or different on them is tried.
export async function explore(cam, { atlas = blank(), live = false, check = false, screens = 600, tries = 6000, limit = live ? 12 * 60e3 : 45 * 60e3, enough = () => false, onFind = () => {}, onTry = () => {}, onSave = () => {}, onCheck = () => {}, signal } = {}) {
  const end = Date.now() + limit, was = cam.quick, off = new Set(), seen = check ? new Set() : null, miss = new Set(), log = { added: [], changed: [], gone: [], tried: 0, away: false }, score = new WeakMap(), led = new Map(); cam.quick = cam.deep = true; atlas.full = false; let n = 0, lost = 0, at, l;
  const read = async (from, x = {}) => { const now = await cam.look(true), [s, fresh, other] = chart(atlas, now, from, from && cam.lastStep?.name, { seen, ...x }); miss.delete(s.id); if (fresh) { log.added.push(s.id); await onFind(s, now); onSave(atlas); } else if (other) { log.changed.push(s.id); await onFind(s, now, true); } return [s, now]; };
  const over = () => n >= tries || atlas.screens.length >= screens || Date.now() > end || enough();
  // Said once per control: whether it may be tried, and how much it is worth.
  const rate = (s, u) => { let r = score.get(u); if (r === undefined) { r = safe(u, live, s) && !(s.kind !== 'page' && BACK.test(u.name)) && !(u.href && !cam.stays(u.href)) ? worth(u, s) : null; score.set(u, r); } return r; };
  const crowd = () => new Set(atlas.screens.filter((s) => s.kin > 1).map((s) => folder(s.url))), inside = (u, full) => { if (!full.size || !u.href || u.at === 'nav') return false; try { const h = new URL(u.href); return full.has(folder(h.pathname + h.search + h.hash)); } catch { return false; } };
  const left = (s, full = crowd()) => s.uses.filter((u) => !u.done && !u.current && rate(s, u) != null && !inside(u, full));
  // The rows of a list mostly do the same. Two are tried, and the rest only when those two led to different things. Links
  // are told apart by where they lead, and a short column at the side is a menu, whatever it is made of.
  const alike = (a, b) => a === b || (!!a && !!b && a.kind === b.kind && (a.shape?.length > 3 && b.shape?.length > 3 ? like(a.shape, b.shape) > 0.8 : like(a.bones, b.bones) > 0.4 || a.uses.map((u) => u.role).join() === b.uses.map((u) => u.role).join()));
  const same = (s, u) => { if (!u.row || u.href) return false; const all = s.uses.filter((x) => x.row === u.row), did = all.filter((x) => x.done && !x.skip); if (did.length < 2) return false; const side = u.rect && all.length <= 14 && u.rect[0] + u.rect[2] < (s.size?.[0] || 1440) * 0.3, to = did.slice(0, 3).map((x) => { const e = atlas.edges.find((k) => k.from === s.id && k.on === x.on); return e ? atlas.screens.find((k) => k.id === e.to) : null; }); return side && to.some((x) => x?.kind === 'page') ? false : to.slice(1).every((x) => alike(to[0], x)); };
  // The same control on every page leads to the same place. In a menu one try is enough to know, elsewhere two that agree.
  const note = (s, u, to) => { const k = `${EVERY.test(u.at) ? u.at : ''} ${u.on}`; led.set(k, [...(led.get(k) || []), to]); }, twin = (u) => { const r = led.get(`${EVERY.test(u.at) ? u.at : ''} ${u.on}`); return !r ? undefined : EVERY.test(u.at) || (r.length > 1 && r.every((x) => x === r[0])) ? r[0] : undefined; };
  for (const s of atlas.screens) for (const u of s.uses) if (u.done) { const e = atlas.edges.find((x) => x.from === s.id && x.on === u.on); if (e || atlas.dead.some((d) => d.at === s.id && d.on === u.on)) note(s, u, e?.to || ''); }
  try {
    [at, l] = await read(); if (!atlas.screens.some((s) => s.id === atlas.home)) atlas.home = at.id; const base = l.url, first = at;
    const press = async (on, how) => { if (how === 'escape') { const r = await cam.step({ do: 'press', key: 'Escape', keep: false }); return !r.error; } const x = find(l.items, on); if (!x?.ref || NEVER.test(x.name)) return false; const r = await cam.step({ do: 'click', ref: x.ref, name: x.name, role: x.role }); return !r.error; };
    const home = async () => { if (cam.native) await cam.go(); else await cam.go(base || '/'); [at, l] = await read(); };
    const addressed = (s) => !cam.native && s.kind === 'page' && s.url && !/#$/.test(s.url);
    // Opens a page by its address. What stands there instead, such as a page that says it is gone, is not written down.
    const visit = async (s) => { await cam.go(s.url); const now = await cam.look(true), here = locate(atlas, now); if (!here && (like(bones(now), s.bones) < 0.25 || seen?.has(s.id) || !seen)) { await home(); return false; } [at, l] = await read(null, { expect: s }); return at.id === s.id; };
    const travel = async (to, direct) => {
      if (at.id === to) return true; const goal = atlas.screens.find((s) => s.id === to), by = (id) => atlas.screens.find((s) => s.id === id); if (direct && addressed(goal) && (await visit(goal))) return true;
      if (at.kind !== 'page') { await press('', 'escape'); [at, l] = await read(); if (at.id === to) return true; if (at.kind !== 'page') { const x = l.items.find((i) => i.ref && /^(cancel|close|dismiss|no|not now|×|x|ok)$/i.test(i.name)); if (x) await press(keyOf(x)); [at, l] = await read(); if (at.kind !== 'page') await home(); if (at.id === to) return true; } }
      let way = route(atlas, at.id, to); if ((!way || way.length > 3) && !direct && addressed(goal)) { if (await visit(goal)) return true; way = route(atlas, at.id, to); }
      if (!way) { await home(); way = route(atlas, at.id, to); } if (!way) return at.id === to;
      for (const e of way) { if (!(await press(e.on, e.how))) return false; [at, l] = await read(at, { expect: by(e.to) }); if (at.id !== e.to) return at.id === to; } return at.id === to;
    };
    if (check) {
      const { deep } = reach(atlas, first.id), pages = atlas.screens.filter((s) => s.kind === 'page').sort((a, b) => (deep[a.id] ?? 99) - (deep[b.id] ?? 99)); let i = 0;
      for (const s of pages) { signal?.throwIfAborted(); if (over()) break; onCheck(s, i++, pages.length); if (!seen.has(s.id) && atlas.screens.includes(s)) { await travel(s.id, true); if (!seen.has(s.id)) miss.add(s.id); } }
      log.away = pages.length > 3 && miss.size > pages.length / 2;
    }
    let done = false;
    while (!over() && lost < 12) {
      signal?.throwIfAborted(); let best = null, top = -99, todo = 0; const { deep } = reach(atlas, at.id), full = crowd();
      for (const s of atlas.screens) {
        if (off.has(s.id) || miss.has(s.id)) continue; const far = s.id === at.id ? 0 : (deep[s.id] ?? 4) * 1.4 + 1;
        for (const u of left(s, full)) { if (same(s, u)) { u.done = u.skip = 1; continue; } const to = twin(u); if (to !== undefined && !atlas.edges.some((e) => e.again && e.from === s.id && e.on === u.on)) { u.done = 1; if (!EVERY.test(u.at)) { const t = to && atlas.screens.find((x) => x.id === to); if (t) link(atlas, s, t, u.on); else if (!to) atlas.dead.push({ at: s.id, on: u.on }); } continue; } todo++; const v = rate(s, u) - far; if (v > top) { top = v; best = [s, u]; } }
      }
      atlas.left = todo; if (!best) { done = true; break; } const [s, u] = best;
      if (!(await travel(s.id))) { lost++; off.add(s.id); continue; } lost = 0;
      u.done = 1; n++; onTry(s, u, n, todo); const from = at, old = atlas.edges.find((e) => e.again && e.from === s.id && e.on === u.on), expect = old && atlas.screens.find((x) => x.id === old.to); if (old) atlas.edges.splice(atlas.edges.indexOf(old), 1);
      if (!(await press(u.on))) { atlas.dead.push({ at: s.id, on: u.on }); note(s, u, ''); [at, l] = await read(from); continue; }
      const step = cam.lastStep; [at, l] = await read(from, { expect, nav: EVERY.test(u.at) }); if (at.id !== from.id) { link(atlas, from, at, u.on); note(s, u, at.id); if (at.kind !== 'page') link(atlas, at, from, 'Escape', 'escape'); } else if (!step || (!step.shown.length && !step.result)) { atlas.dead.push({ at: s.id, on: u.on }); note(s, u, ''); }
      if (n % 12 === 0) onSave(atlas);
    }
    if (check && done && !log.away) {
      const kept = new Set(atlas.screens.filter((s) => s.kind === 'page' && !miss.has(s.id)).map((s) => s.id)); for (let more = true; more;) { more = false; for (const s of atlas.screens) if (s.kind !== 'page' && !kept.has(s.id) && (seen.has(s.id) || atlas.edges.some((e) => e.to === s.id && kept.has(e.from) && !e.again))) { kept.add(s.id); more = true; } }
      log.gone = atlas.screens.filter((s) => !kept.has(s.id)).map((s) => ({ id: s.id, name: s.name })); atlas.screens = atlas.screens.filter((s) => kept.has(s.id)); atlas.edges = atlas.edges.filter((e) => kept.has(e.from) && kept.has(e.to)); atlas.dead = atlas.dead.filter((d) => kept.has(d.at));
      if (!kept.has(atlas.home)) atlas.home = first.id;
    }
    await home(); atlas.full = done || lost >= 12; atlas.left = atlas.screens.reduce((k, s) => k + left(s).length, 0); return Object.assign(log, { tried: n });
  } finally { atlas.tried += n; atlas.at = Date.now(); cam.quick = was; cam.deep = false; onSave(atlas); }
}
