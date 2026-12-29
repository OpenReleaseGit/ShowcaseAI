// The map the AI finds its way by. It is written for a machine: every screen the app has, what can be used on it and
// where that leads. It is made once by trying the controls, kept with the app, and used by every film of it after that.
import { mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { bones, find, like, pathOf, sameScreen } from './recorder.mjs';
import { STATE, load, save } from './store.mjs';

export const EDITION = 1;
const DIR = join(STATE, 'atlas');
export const homeOf = (source) => join(DIR, createHash('sha256').update(`${source.kind}:${String(source.value).toLowerCase()}:${source.sub || ''}:${source.branch || ''}`).digest('hex').slice(0, 20));
const fileOf = (source) => join(homeOf(source), 'atlas.json');
// What was learned about an app stays on this computer, outside any project, so the next film starts knowing it.
export const recall = (source) => { const a = load(fileOf(source)); return a?.v === EDITION ? a : null; };
export const remember = (source, atlas) => { mkdirSync(homeOf(source), { recursive: true }); save(fileOf(source), JSON.stringify(atlas)); };
export const forget = (source) => rmSync(homeOf(source), { recursive: true, force: true });

export const blank = () => ({ v: EDITION, at: Date.now(), home: '', screens: [], edges: [], dead: [], lessons: [], tried: 0 });
const nameOf = (l) => l.popup?.name || l.items.find((x) => x.role === 'heading' && !x.off)?.name || l.items.find((x) => x.current)?.name || l.title || 'Screen';
const USE = (x) => x.ref && x.role !== 'file';
export const keyOf = (x) => `${x.role} "${x.name}"`;
// The screen a look shows, when the map has it.
export const locate = (atlas, l) => { const b = bones(l); let best = null, top = 0; for (const s of atlas.screens) { const n = like(b, s.bones); if (!sameScreen({ ...l, bones: b }, s) && !(n > 0.88 && b.length > 5 && nameOf(l).slice(0, 60) === s.name && (l.popup?.name || '') === (s.popup?.name || ''))) continue; if (n > top) { top = n; best = s; } } return best; };
export function chart(atlas, l, from, by = '') {
  const was = locate(atlas, l); if (was) return [was, false];
  const n = {}; for (const x of l.items) if (x.g) n[x.g] = (n[x.g] || 0) + 1; const rows = {}, uses = [];
  for (const x of l.items) { if (!USE(x)) continue; if (x.g && n[x.g] > 4 && x.at !== 'nav') { (rows[x.g] ||= { role: x.role, n: 0, eg: [], on: keyOf(x) }).n++; if (rows[x.g].eg.length < 3 && x.name) rows[x.g].eg.push(x.name.slice(0, 40)); if (rows[x.g].n > 1) continue; } uses.push({ on: keyOf(x), role: x.role, name: x.name, rect: x.rect, ...(x.at ? { at: x.at } : {}), ...(x.options ? { options: x.options } : {}), ...(x.disabled ? { disabled: true } : {}), ...(x.current ? { current: true } : {}), ...(x.submit ? { submit: true } : {}), ...(x.href ? { href: x.href } : {}), ...(x.off ? { off: true } : {}) }); }
  const s = { id: `S${atlas.screens.length + 1}`, name: (l.popup && !l.popup.name && by ? by : nameOf(l)).slice(0, 60), kind: l.popup?.kind || 'page', url: l.url, title: l.title, size: l.size, popup: l.popup ? { name: l.popup.name, rect: l.popup.rect } : null, on: from?.id || '', bones: bones(l), uses: uses.slice(0, 90), rows: Object.values(rows).filter((r) => r.n > 4), words: l.items.filter((x) => (x.role === 'text' || x.role === 'heading') && !x.off).map((x) => x.name).slice(0, 24) };
  atlas.screens.push(s); return [s, true];
}
export const link = (atlas, from, to, on, how = 'click') => { if (from.id !== to.id && !atlas.edges.some((e) => e.from === from.id && e.to === to.id)) atlas.edges.push({ from: from.id, to: to.id, on, how }); };
// The shortest way from one screen to another, as the edges to take.
export function route(atlas, from, to) {
  if (from === to) return []; const seen = new Map([[from, null]]), line = [from];
  while (line.length) { const at = line.shift(); for (const e of atlas.edges) if (e.from === at && !seen.has(e.to)) { seen.set(e.to, e); if (e.to === to) { const way = []; for (let x = e; x; x = seen.get(x.from)) way.unshift(x); return way; } line.push(e.to); } }
  return null;
}

// The map in as few words as it can be said, for a prompt. S = screen, > = leads to, ! = does nothing, # = a list.
const SHORT = { button: 'b', link: 'l', tab: 't', menuitem: 'm', textbox: 'i', searchbox: 'i', combobox: 'c', select: 's', checkbox: 'x', radio: 'r', switch: 'x', option: 'o', treeitem: 'o', slider: 'z' };
export function write(atlas, room = 13000) {
  if (!atlas?.screens.length) return ''; const dead = new Set(atlas.dead.map((d) => `${d.at} ${d.on}`)), to = {}; for (const e of atlas.edges) to[`${e.from} ${e.on}`] = e.to;
  const shared = {}; for (const s of atlas.screens) if (s.kind === 'page') for (const u of new Set(s.uses.map((x) => x.on))) shared[u] = (shared[u] || 0) + 1; const pages = atlas.screens.filter((s) => s.kind === 'page').length, common = new Set(pages > 2 ? Object.keys(shared).filter((k) => shared[k] > pages * 0.7) : []);
  const one = (s, u) => `${SHORT[u.role] || u.role}"${u.name.slice(0, 48)}"${u.options ? `(${u.options.slice(0, 8).join('|')})` : ''}${to[`${s.id} ${u.on}`] ? `>${to[`${s.id} ${u.on}`]}` : dead.has(`${s.id} ${u.on}`) ? '!' : ''}${u.disabled ? '-' : ''}`;
  const lines = ['KEY S=screen b=button l=link t=tab m=menu item i=text field c,s=choice x=on/off r=radio o=item; >S leads there; ! does nothing; - disabled; #=list'];
  if (common.size) { const s = atlas.screens.find((x) => x.kind === 'page' && [...common].every((k) => x.uses.some((u) => u.on === k))) || atlas.screens[0]; lines.push(`EVERY PAGE: ${s.uses.filter((u) => common.has(u.on)).map((u) => { const e = atlas.edges.find((x) => x.on === u.on); return one(s, u).replace(/(>S\d+)?$/, e ? `>${e.to}` : ''); }).join(' ')}`); }
  for (const s of atlas.screens) lines.push(`${s.id}${s.id === atlas.home ? '*' : ''} ${s.kind === 'page' ? pathOf(s.url) || 'window' : `${s.kind} on ${s.on || '?'}`} "${s.name}": ${s.uses.filter((u) => !common.has(u.on)).map((u) => one(s, u)).join(' ')}${s.rows.length ? ` ${s.rows.map((r) => `#${r.n} ${r.eg.map((x) => `"${x}"`).join(',')}`).join(' ')}` : ''}${s.words.length ? ` | ${s.words.filter((w) => w !== s.name).slice(0, 9).join(' / ').slice(0, 260)}` : ''}`);
  if (atlas.lessons.length) lines.push(`LEARNED: ${atlas.lessons.slice(-14).join('; ')}`); let out = '', n = 0; for (const l of lines) { if (out.length + l.length > room) { out += `(${lines.length - n} more lines left out)\n`; break; } out += `${l}\n`; n++; } return out.trim();
}
export const lesson = (atlas, text) => { if (!atlas || atlas.lessons.includes(text)) return; atlas.lessons.push(text); if (atlas.lessons.length > 40) atlas.lessons.shift(); };

// ---------- Exploring ----------
// Things an explorer keeps its hands off: they cannot be taken back, cost money, reach other people or end the app.
const NEVER = /\b(delete|remove|trash|discard|erase|clear( all| data)?|reset|log ?out|sign ?out|log ?off|unsubscribe|deactivate|pay|buy|purchase|checkout|subscribe|upgrade|billing|send|publish|deploy|release|invite|transfer|uninstall|shut ?down|restart|quit|exit|terminate|kill|revoke|ban|block|report|leave|archive|empty|format|print|download|upload|export|import|browse|choose file|connect|sign ?in with|continue with|call|donate|install|update now|minimi[sz]e|maximi[sz]e|restore down|always on top)\b/i;
const FINAL = /\b(save|submit|confirm|apply|ok|yes|accept|agree|finish|done|create|post|add)\b/i, OPENS = /\b(new|add|create|open|view|details?|edit|settings|preferences|options|filter|sort|more|menu|about|help|show|overview|profile|dashboard|all)\b/i;
export const safe = (u, live, s) => !(s && s.kind !== 'page' && FINAL.test(u.name)) && !(FINAL.test(u.name) && !OPENS.test(u.name)) && !u.disabled && !u.off && u.name && !NEVER.test(u.name) && !/^(textbox|searchbox|slider|select|combobox|checkbox|switch|radio|spinbutton|draggable|file)$/.test(u.role) && !(live && (u.submit || (FINAL.test(u.name) && !OPENS.test(u.name))));
const worth = (u, s) => (u.at === 'nav' ? 9 : u.role === 'tab' ? 8 : u.role === 'menuitem' ? 7 : 4) + (OPENS.test(u.name) ? 3 : 0) + (u.at === 'top' ? 1 : 0) - (u.at === 'foot' ? 4 : 0) - (s.kind !== 'page' ? 2 : 0) - (/^(cancel|close|back|dismiss|×|x)$/i.test(u.name) ? 6 : 0) - (FINAL.test(u.name) && s.kind === 'dialog' ? 6 : 0) - (u.name.length > 50 ? 2 : 0);

// Tries the app's controls, best first, and writes down where each one leads. Nothing is typed, nothing is tried twice,
// and a way back is always looked up on the map instead of guessed.
export async function explore(cam, { atlas = blank(), live = false, screens = 26, tries = 70, limit = 170e3, onFind = () => {}, onTry = () => {}, signal } = {}) {
  const end = Date.now() + limit, done = new Set(atlas.dead.map((d) => `${d.at} ${d.on}`)), was = cam.quick; for (const e of atlas.edges) done.add(`${e.from} ${e.on}`); cam.quick = true; let n = 0, lost = 0, off = new Set();
  const read = async (from) => { const l = await cam.look(), [s, fresh] = chart(atlas, l, from, from && cam.lastStep?.name); if (fresh) await onFind(s, l); return [s, l]; };
  try {
    let [at, l] = await read(); atlas.home ||= at.id; const base = l.url;
    const press = async (on, how) => { if (how === 'escape') { const r = await cam.step({ do: 'press', key: 'Escape', keep: false }); return !r.error; } const x = find(l.items, on); if (!x?.ref) return false; const r = await cam.step({ do: 'click', ref: x.ref, name: x.name, role: x.role }); return !r.error; };
    const home = async () => { if (cam.native) await cam.go(); else await cam.go(base || '/'); [at, l] = await read(); };
    const travel = async (to) => {
      if (at.id === to) return true; const goal = atlas.screens.find((s) => s.id === to);
      if (at.kind !== 'page') { await press('', 'escape'); [at, l] = await read(); if (at.id === to) return true; if (at.kind !== 'page') { const x = l.items.find((i) => i.ref && /^(cancel|close|dismiss|no|not now|×|x|ok)$/i.test(i.name)); if (x) await press(keyOf(x)); [at, l] = await read(); if (at.kind !== 'page') await home(); if (at.id === to) return true; } }
      let way = route(atlas, at.id, to); if ((!way || way.length > 3) && !cam.native && goal.kind === 'page' && goal.url && !/#$/.test(goal.url)) { await cam.go(goal.url); [at, l] = await read(); if (at.id === to) return true; way = route(atlas, at.id, to); }
      if (!way) { await home(); way = route(atlas, at.id, to); } if (!way) return at.id === to;
      for (const e of way) { if (!(await press(e.on, e.how))) return false; [at, l] = await read(at); if (at.id !== e.to) return at.id === to; } return at.id === to;
    };
    const left = (s) => s.uses.filter((u) => safe(u, live, s) && !u.current && !done.has(`${s.id} ${u.on}`) && !(u.href && !cam.stays(u.href)));
    // The same control on every page leads to the same place. Trying it once is enough.
    const twin = (s, u) => u.at === 'nav' || u.at === 'top' || u.at === 'foot' ? atlas.screens.some((o) => o !== s && done.has(`${o.id} ${u.on}`) && o.uses.some((x) => x.on === u.on && x.at === u.at)) : false;
    while (n < tries && atlas.screens.length < screens && Date.now() < end && lost < 5) {
      signal?.throwIfAborted(); let best = null, top = -99;
      for (const s of atlas.screens) { if (off.has(s.id)) continue; const far = s.id === at.id ? 0 : (route(atlas, at.id, s.id)?.length ?? 4) * 1.4 + 1; for (const u of left(s)) { if (twin(s, u)) { done.add(`${s.id} ${u.on}`); continue; } const v = worth(u, s) - far; if (v > top) { top = v; best = [s, u]; } } }
      if (!best || top < -4) break; const [s, u] = best;
      if (!(await travel(s.id))) { lost++; off.add(s.id); continue; }
      done.add(`${s.id} ${u.on}`); n++; onTry(s, u, n); const from = at; if (!(await press(u.on))) { atlas.dead.push({ at: s.id, on: u.on }); [at, l] = await read(from); continue; }
      const step = cam.lastStep; [at, l] = await read(from); if (at.id !== from.id) { link(atlas, from, at, u.on); if (at.kind !== 'page') link(atlas, at, from, 'Escape', 'escape'); } else if (!step || (!step.shown.length && !step.result)) atlas.dead.push({ at: s.id, on: u.on });
    }
    await home(); atlas.tried += n; atlas.at = Date.now(); return atlas;
  } finally { cam.quick = was; }
}
