// The editing table's memory and its smaller tools: undo and redo, lines that come and go, and another version of a film
// from the same footage.
import { cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanBrief, isShort, presetOf, viewportOf } from '../shared/options.js';
import * as director from './director.mjs';
import { Projects, dirOf } from './store.mjs';

const oops = (m, status = 400) => Object.assign(new Error(m), { status }), MOST = 80;
const past = new Map(); // project id -> { back: [], on: [] }: how the cut was before each change, and what was undone
const of = (id) => { if (!past.has(id)) past.set(id, { back: [], on: [] }); return past.get(id); };
// What the person writes before there is a film has a page of its own, which keeps its own text. Undo is for the cut.
export const TOLD = ['intent', 'story', 'must', 'skip', 'audience', 'outline', 'files', 'context', 'docs', 'signin', 'setup', 'ask', 'own', 'vm', 'remap'];
const told = (b) => Object.fromEntries(TOLD.map((k) => [k, b[k]]));
// Footage is shared, not copied: only which steps are in the cut can change by hand.
const snap = (p) => ({ brief: structuredClone(p.brief), script: structuredClone(p.script || null), scenes: p.scenes.map((s) => ({ ...s, ...(s.take ? { take: { ...s.take, steps: s.take.steps.map((k) => ({ ...k })) } } : {}) })) });
export const depth = (id) => { const h = past.get(id); return { undo: h?.back.length || 0, redo: h?.on.length || 0 }; };
export const forget = (id) => past.delete(id);
// The recordings that undo may still need.
export const spoken = (id) => { const h = past.get(id); return h ? [...h.back, ...h.on].flatMap((x) => (x.script ? [x.script.open, ...x.script.scenes.flatMap((s) => s.beats), x.script.close] : [])).map((l) => l?.voice?.file).filter(Boolean) : []; };

// Runs a change and remembers how things were. key: changes with the same key that follow each other quickly, such as a
// slider being moved, are undone as one.
export function change(id, key, fn) {
  const p = Projects.get(id), was = snap(p); fn(p); if (!p.scenes.length || key === 'told') return Projects.save(p);
  const h = of(id), last = h.back.at(-1); if (!(last && last.key === key && /^brief |pause$/.test(key) && Date.now() - last.at < 1500)) h.back.push({ ...was, key }); h.back.at(-1).at = Date.now(); if (h.back.length > MOST) h.back.shift(); h.on = []; return Projects.save(p);
}
// What the last change was, so that the chat with the director can offer to take back its own.
export const latest = (id) => past.get(id)?.back.at(-1)?.key || '';
export const briefKey = (b) => { const k = Object.keys(b).filter((x) => !TOLD.includes(x)); return k.length ? `brief ${k.join()}` : 'told'; };
export function undo(id, redo) {
  const p = Projects.get(id), h = of(id), from = redo ? h.on : h.back, to = redo ? h.back : h.on, x = from.pop(); if (!x) throw oops(redo ? 'There is nothing to redo.' : 'There is nothing to undo.');
  to.push({ ...snap(p), key: x.key }); const talk = /^talk /.test(x.key) && p.chat?.find((m) => m.id === x.key.slice(5)); if (talk) talk.undone = !redo;
  p.brief = cleanBrief({ ...x.brief, ...told(p.brief), ...(talk ? { skip: x.brief.skip } : {}) }); p.script = x.script; p.scenes = x.scenes; return Projects.save(p);
}

// ---------- Lines ----------
const place = (p, at) => { const [i, j] = String(at).split('.').map(Number), sc = p.script?.scenes[i], b = sc?.beats[j]; if (!b) throw oops('No such line', 404); return { i, j, sc, b }; };
// A new line comes after the one that is picked, over the picture that line ends on. Until it has words it takes no time.
export function addLine(p, at) { const { j, sc } = place(p, at); if (sc.beats.length >= 30) throw oops('This scene has enough lines.'); sc.beats.splice(j + 1, 0, { say: '', steps: [] }); return p; }
// What was shown during a line stays in the film. The line next to it takes it over.
export function dropLine(p, at) {
  const { j, sc, b } = place(p, at); if (sc.beats.length === 1) { b.say = ''; b.voice = null; delete b.look; return p; }
  sc.beats.splice(j, 1); if (j) sc.beats[j - 1].steps.push(...b.steps); else sc.beats[0].steps.unshift(...b.steps); return p;
}
// New words for one line, true to what is on screen and to the lines around it.
export async function reword(p, at, wish = '') {
  const card = at === 'open' || at === 'close', x = card ? null : place(p, at), line = card ? p.script?.[at] : x.b; if (!line) throw oops('No such line', 404);
  const near = card ? [] : [x.sc.beats[x.j - 1]?.say, x.sc.beats[x.j + 1]?.say], was = JSON.stringify([line.say, line.steps]);
  const say = await director.reword({ app: p.app, brief: p.brief, scene: card ? null : p.scenes[x.i], steps: x?.b.steps, line: line.say, near, part: card ? at : '', wish: String(wish).slice(0, 400) });
  // It took a few seconds. If the line has been changed or moved since, that counts and this doesn't.
  const now = card ? p.script?.[at] : p.script?.scenes[x.i]?.beats[x.j]; if (now !== line || JSON.stringify([now.say, now.steps]) !== was) throw oops('The line has changed in the meantime.', 409);
  return change(p.id, `line ${at}`, () => { line.say = say; line.voice = null; });
}

// ---------- Another version ----------
// The same film for another place: its script, its words and its look, with the footage it has or filmed again in the new
// shape. The first film stays as it is.
export async function copy(id, { preset, again, name }) {
  const p = Projects.get(id); if (!p.script) throw oops('Finish this video first. Then it can be made in another shape.'); const { id: _, ...x } = structuredClone(p), brief = cleanBrief({ ...p.brief, ...presetOf(preset, p.brief), ...(preset ? {} : { length: p.brief.length }) });
  const other = isShort(brief) !== isShort(p.brief), fresh = !!again && String(viewportOf(brief)) !== String(viewportOf(p.brief)), n = Projects.create({ source: p.source, brief }), from = dirOf(p.id), to = dirOf(n.id);
  try { for (const d of ['voice', 'asset', 'map', ...(fresh || other ? [] : ['take'])]) if (existsSync(join(from, d))) await cp(join(from, d), join(to, d), { recursive: true }); }
  catch (e) { Projects.remove(n.id); throw new Error(`The copy could not be made. ${/ENOSPC/.test(e.message) ? 'The disk is full.' : e.message}`, { cause: e }); }
  for (const k of ['scenes', 'script', 'app', 'atlas', 'know', 'idea', 'ideas', 'watch', 'seen', 'home', 'front', 'still', 'report', 'fitted']) if (x[k] !== undefined) n[k] = x[k];
  // Much less time to fill: the words are brought closer to it and recorded before anything else.
  const less = !fresh && brief.length < p.brief.length * 0.8;
  Object.assign(n, { name: String(name || p.name).replace(/\s+/g, ' ').trim().slice(0, 60) || p.name, named: true, log: [], error: null, ask: null, ...(less ? { fitted: false, cut: false, stage: 'voice', state: 'stopped' } : { cut: true, stage: 'render', state: 'done' }) });
  // Filmed again: the storyboard is kept and waits for a yes, and the words are written from the new footage.
  if (fresh) { n.scenes = n.scenes.map((s) => ({ ...s, take: null, steps: [], stale: false, stuck: '', reviewed: undefined })); Object.assign(n, { script: null, fitted: false, cut: false, report: null, stage: 'plan', state: 'ask', ask: { what: 'plan' } }); }
  // A short is a film of its own, not a long one squeezed: it gets an idea, a storyboard and words of its own. The app is known.
  if (other) { for (const k of ['idea', 'ideas', 'watch', 'seen', 'tale', 'script', 'report']) delete n[k]; Object.assign(n, { scenes: [], script: null, fitted: false, cut: false, stage: 'plan', state: 'stopped', ask: null }); }
  return Projects.save(n);
}
