// The library: every app the studio has met, each of them once. An app keeps its index, what is known about using it and
// the commands that start it, and any number of videos are made from that. It is stored like a project that never gets
// as far as a film, so whatever a project can do while it explores, an app in the library can do too.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanBrief } from '../shared/options.js';
import { blank, count, holds, lesson, meet, revive, sitemap } from './atlas.mjs';
import { Projects, STATE, dirOf, load, save } from './store.mjs';

export const keyOf = (source) => createHash('sha256').update(`${source.kind}:${String(source.value).toLowerCase()}:${source.sub || ''}:${source.branch || ''}`).digest('hex').slice(0, 20);
export const all = () => Projects.list().filter((p) => p.kind === 'app');
export const films = (app) => Projects.list().filter((p) => p.kind !== 'app' && keyOf(p.source) === app.key);
export const find = (source) => { const key = keyOf(source); return all().find((a) => a.key === key) || null; };
// What a person said about an app counts for every video of it.
const ABOUT = ['context', 'docs', 'signin', 'setup', 'own', 'vm', 'audience'], about = (b = {}) => Object.fromEntries(ABOUT.filter((k) => b[k]).map((k) => [k, b[k]]));
export function ensure(source, brief) {
  const was = find(source); if (was) return was;
  const app = Projects.create({ kind: 'app', key: keyOf(source), source, brief: about(brief) }); app.state = 'draft'; const old = join(STATE, 'atlas', app.key), a = revive(load(join(old, 'atlas.json')));
  // An app that was explored before there was a library brings what is known about it.
  if (a) { cpSync(old, mapDir(app), { recursive: true }); keep(app, 'wide', a); app.state = 'done'; app.stage = 'explore'; }
  Projects.save(app); return app;
}
// A new video starts with all of it.
export const starter = (app) => ({ brief: cleanBrief({ ...about(app.brief) }), more: { name: app.name, ...(app.app ? { app: structuredClone(app.app) } : {}) } });

// ---------- The index ----------
// A narrow window shows another layout than a wide one, with other controls. Each has an index of its own.
export const layoutOf = ([w]) => (w >= 1000 ? 'wide' : w >= 600 ? 'mid' : 'small');
export const mapDir = (app, layout = 'wide') => join(dirOf(app.id), layout === 'wide' ? 'map' : `map-${layout}`);
export const recall = (app, layout) => revive(load(join(mapDir(app, layout), 'atlas.json')));
export function keep(app, layout, atlas) { mkdirSync(mapDir(app, layout), { recursive: true }); save(join(mapDir(app, layout), 'atlas.json'), JSON.stringify(atlas)); if (layout === 'wide' || !app.atlas) save(join(dirOf(app.id), 'sitemap.md'), written(app, atlas)); if (layout === 'wide' || !app.atlas) app.atlas = { ...app.atlas, ...count(atlas), home: atlas.home }; }
export const picture = (app, layout, id, jpg) => { mkdirSync(mapDir(app, layout), { recursive: true }); writeFileSync(join(mapDir(app, layout), `${id}.jpg`), jpg); };
export function drop(app, layout) { rmSync(mapDir(app, layout), { recursive: true, force: true }); return blank(); }
// The site map in words, with what every video so far has added to it. It lies next to the index as sitemap.md.
export const written = (app, atlas) => sitemap(atlas, { name: app.name, what: app.app?.what, know: app.know, notes: app.notes });
// The first look at another layout starts from the one that is known: same app, same places, other controls.
export function seed(app, layout) { const a = recall(app, 'wide'); if (!a || layout === 'wide') return null; cpSync(mapDir(app), mapDir(app, layout), { recursive: true }); return { ...a, full: false, at: 0, of: '', dead: [] }; }
// Hands a copy to a film. The film's scenes point into it, so it stays as it was when they were planned.
export function lend(app, layout, to) { const dir = join(dirOf(to.id), 'map'); if (dir === mapDir(app, layout)) return; rmSync(dir, { recursive: true, force: true }); if (existsSync(mapDir(app, layout))) cpSync(mapDir(app, layout), dir, { recursive: true }); }

// ---------- What filming teaches ----------
// Screens that a film came across, and what the controls it used turned out to do, go into the library's index too. Films
// number their screens for themselves, so everything is recognised again there and nothing is overwritten.
export function met(p, layout, finds) {
  const app = find(p.source), a = app && app !== p && finds.length && recall(app, layout); if (!a) return; for (const f of finds) { const [s, fresh] = meet(a, f.was, f.on, f.now); if (fresh && f.jpg) picture(app, layout, s.id, f.jpg); } keep(app, layout, a); Projects.save(app);
}
export function noted(app, { notes, old }, from) { app.notes = [...(app.notes || []).filter((_, i) => !old.includes(i + 1)), ...notes.filter((t) => !(app.notes || []).some((n) => n.text.toLowerCase() === t.toLowerCase())).map((text) => ({ text, from, at: Date.now() }))].slice(-60); }
export function teach(p, layout, atlas) {
  const app = find(p.source); if (!app || app === p) return; const a = recall(app, layout); if (!a) return;
  for (const t of atlas.lessons) lesson(a, t); for (const d of atlas.dead) if (a.screens.some((s) => s.id === d.at && s.uses.some((u) => u.on === d.on)) && !a.edges.some((e) => e.from === d.at && e.on === d.on) && !a.dead.some((x) => x.at === d.at && x.on === d.on)) a.dead.push({ at: d.at, on: d.on });
  keep(app, layout, a); Projects.save(app);
}
const VERBS = { click: 'click', double: 'double-click', type: 'type into', choose: 'choose in', press: 'press', hover: 'point at', drag: 'drag' };
// A scene that went as it was written is a recipe that is known to work.
export function proven(p, scene) {
  const app = find(p.source), steps = (scene.moves || []).filter((m) => VERBS[m.do]).map((m) => (m.do === 'press' ? `press ${m.key}` : `${VERBS[m.do]} "${/"(.+)"/.exec(m.on)?.[1] || m.on}"${m.enter ? ' and press Enter' : ''}`)); if (!app?.know || !steps.length || !scene.at) return;
  const same = app.know.flows.find((f) => f.name.toLowerCase() === scene.title.toLowerCase() || f.steps.join() === steps.join()); if (same) same.filmed = true; else if (app.know.flows.length < 40) app.know.flows.push({ name: scene.title, at: scene.at, steps, result: scene.end ? `"${scene.end}" is on screen` : '', needs: '', filmed: true }); Projects.save(app);
}
// The recipes that still hold on the app as it is today, and whether that is all of them.
export function current(know, atlas) { if (!know) return { know: null, all: false }; const flows = know.flows.filter((f) => holds(atlas, f.steps) && (!f.at || atlas.screens.some((s) => s.id === f.at))); return { know: { ...know, flows }, all: flows.length === know.flows.length }; }

// Films from before there was a library put their apps in it.
export function adopt() { for (const p of Projects.list()) if (p.kind !== 'app' && p.state !== 'draft' && p.atlas && !find(p.source)) { const app = ensure(p.source, p.brief); app.name = p.name; if (p.app) app.app = structuredClone(p.app); if (p.know) app.know = structuredClone(p.know); Projects.save(app); } }
