// Runs a film from address to file, one stage after the other. Every stage saves what it made, so a film can stop at any
// point (a question, an error, the app being closed) and go on from there.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRESETS, STAGES, TYPING, viewportOf } from '../shared/options.js';
import { timeline } from '../shared/timeline.js';
import { sees } from './ai/llm.mjs';
import * as maps from './atlas.mjs';
import { Camera } from './camera.mjs';
import * as director from './director.mjs';
import { ingest, links } from './docs.mjs';
import { pictures } from './files.mjs';
import { find, linesOf, pause, sameScreen, wordsOf } from './recorder.mjs';
import { render } from './render.mjs';
import * as library from './library.mjs';
import { digest, fetchCode, guessRun, printOf } from './source.mjs';
import { Stage, canStage, isChromium } from './stage.mjs';
import { Machine } from './vm.mjs';
import { Projects, dirOf, load, save, tell, uid } from './store.mjs';
import * as voice from './voice/index.mjs';
import { Room, roomEnv } from './workspace.mjs';

const order = STAGES.map(([id]) => id), TURNS = 8;
const stages = new Map(); // project id -> { room, camera, vm, ready }: the app under review, running. ready: the person has set it up
let job = null; // one film at a time: two would fight over the processor and spoil each other's footage
export const busy = () => job?.id || null;

// What the hidden screen shows now. A viewer names the picture it has and gets the next one as soon as there is one.
const viewers = new Set(); let shown = 0, seq = 0, lastLive = null, later = null;
const pass = () => { clearTimeout(later); later = null; shown = Date.now(); for (const fn of [...viewers]) fn(); };
const show = (buf) => { lastLive = buf; seq++; const wait = 70 - (Date.now() - shown); if (wait <= 0) pass(); else later ||= setTimeout(pass, wait); };
export const live = (after, signal) => new Promise((ok) => {
  const give = () => { viewers.delete(give); clearTimeout(t); ok(lastLive && seq !== after ? { seq, buf: lastLive } : null); }, t = setTimeout(give, 15e3);
  if (lastLive && seq !== after) return give(); viewers.add(give); signal?.addEventListener('abort', give, { once: true });
});

export const env = { base: '', token: '' };

// Leaves a line in the film's diary, which the app shows while it works.
function say(p, text, kind = 'do') { p.log = [...(p.log || []), { at: Date.now(), text, kind }].slice(-120); tell('say', { id: p.id, line: p.log.at(-1) }); }
const note = (p, text, part) => tell('note', { id: p.id, text, part });

async function closeStage(id) { const s = stages.get(id); stages.delete(id); lastLive = null; await s?.camera?.close().catch(() => {}); await s?.room?.stop(); await s?.vm?.close(); }
let closing = false;
export async function closeAll() { closing = true; job?.stop.abort(new Error('closing')); await Promise.all([...stages.keys()].map(closeStage)); }

export function go(id, from) {
  if (from && !order.includes(from)) throw Object.assign(new Error('There is no such step.'), { status: 400 });
  const p = Projects.get(id); if (job) throw Object.assign(new Error(job.id === id ? 'This film is already being made.' : 'Another film is being made. Wait for it, or stop it first.'), { status: 409 });
  // A yes to a question means going on with the step after it.
  if (!from && p.state === 'ask') from = { run: 'start', plan: 'shoot', cut: 'render' }[p.ask?.what];
  const stop = new AbortController(); job = { id, stop }; p.state = 'working'; p.error = null; p.ask = null; if (from) p.stage = from; Projects.save(p);
  job.done = run(p, stop.signal).catch((e) => {
    if (stop.signal.aborted) { p.state = 'stopped'; say(p, 'Stopped', 'stop'); } else { console.error(e); p.state = 'failed'; p.error = { text: e.message, code: e.code, tail: String(e.tail || '').trim().split('\n').slice(-14).join('\n') }; say(p, e.message, 'bad'); }
  }).finally(() => { job = null; if (['failed', 'stopped'].includes(p.state) || (p.state === 'done' && !kept(p))) closeStage(id).catch(() => {}); Projects.save(p); if (!closing) next(); });
  return p;
}
// An app the person signed in to by hand stays open after the film is done, so a scene can be filmed again without
// signing in again. It closes when another film needs the room, or with the studio.
const kept = (p) => !!p.brief.setup && !!stages.get(p.id)?.ready;
// A film that was asked for while another was being made starts by itself.
// It waits while a person is setting an app up by hand, because starting would close that app.
function next() { if ([...stages.values()].some((s) => s.camera && s.ready === false)) return; const p = !job && Projects.list().filter((x) => x.state === 'new').at(-1); if (p) go(p.id, 'read'); }
export async function stop(id) {
  if (job?.id === id) { job.stop.abort(new DOMException('Stopped', 'AbortError')); await job.done; return; }
  const p = Projects.get(id); await closeStage(id);
  // A film that only waited to be set up for one more take goes back to the editing table as it was.
  if (p.state === 'ask') { if (p.ask?.scene) { p.state = 'done'; p.stage = 'render'; } else p.state = 'stopped'; p.ask = null; Projects.save(p); }
  if (!closing) next();
}

// ---------- The person's own hands ----------
// Whether the app is open and waiting for the person to set it up.
const waiting = (id) => { const p = Projects.get(id), s = stages.get(id); if (p.state !== 'ask' || p.ask?.what !== 'setup' || !s?.camera || s.camera.gone) throw Object.assign(new Error('The app is not open for setting up right now.'), { status: 409 }); return s; };
// What the person does in the studio's window is done in the app. Nothing of it is kept or written down.
export const hand = (id, e) => waiting(id).camera.hand(e || {});
// The person is done: what they typed into key and password fields stays known to the page, so it can be blurred.
export function ready(id) { const s = waiting(id); s.ready = true; return s.camera.arm(false); }
async function arm(p, cam) { stages.get(p.id).ready = false; await cam.arm(true); }

const WORK = { read, start, explore, plan, shoot, write, voice: speak, check, render: make };
async function run(p, signal) {
  // Another app that is still open, waiting for an answer, could hold the same port. It opens again when its turn comes.
  await Promise.all([...stages.keys()].filter((id) => id !== p.id).map(closeStage));
  // An app in the library goes as far as its index. A film goes all the way.
  const last = p.kind === 'app' ? order.indexOf('explore') + 1 : order.length;
  for (let i = Math.min(order.indexOf(p.stage), last - 1); i < last; i++) {
    signal.throwIfAborted(); p.stage = order[i]; p.state = 'working'; Projects.save(p);
    const ask = await WORK[p.stage](p, signal);
    if (ask) { p.state = 'ask'; p.ask = ask; Projects.save(p); return; }
  }
  p.state = 'done'; Projects.save(p);
}
// The person has seen enough of the exploring: it stops there, and goes on from there the next time.
export function enough(id) { if (job?.id === id) job.enough = true; }

// ---------- Read ----------
async function read(p, signal) {
  const app = library.ensure(p.source, p.brief); p.now = printOf(p.source);
  if (p.source.kind === 'program') { say(p, `Getting ${p.name} ready`); return; }
  if (p.source.kind === 'url') { say(p, `Opening ${new URL(p.source.value).host}`); return; }
  const code = join(dirOf(p.id), 'room', 'code'), next = `${code}.new`;
  say(p, p.source.kind === 'folder' ? 'Copying the folder, without its keys' : 'Copying the repo'); await fetchCode(p.source, next, { signal }); p.now = printOf(p.source, next);
  // The same code as last time keeps the copy that is there, with everything that is installed in it.
  if (p.copied === p.now && existsSync(code)) rmSync(next, { recursive: true, force: true }); else { await closeStage(p.id); rmSync(code, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); renameSync(next, code); p.ready = null; p.copied = p.now; }
  const root = p.source.sub ? join(code, p.source.sub) : code; if (!existsSync(root)) throw new Error('That folder is not in the repo.');
  // An app from the library was read before, and its commands were allowed to run then.
  const known = app.app?.run?.start && app.code ? app : null; if (known && known.code === p.now) { p.app = structuredClone(known.app); p.name = p.app.name; say(p, 'The code is the same as last time', 'know'); return; }
  say(p, known ? 'The code has changed. Reading it again' : 'Reading the code'); const run = JSON.stringify(known?.app.run); p.app = await director.readRepo({ digest: digest(root), guess: known?.app.run || guessRun(root), brief: p.brief, name: p.name, signal });
  if (p.source.sub && !(known && p.app.run.cwd.startsWith(p.source.sub))) p.app.run.cwd = [p.source.sub, p.app.run.cwd].filter(Boolean).join('/');
  p.name = p.app.name; say(p, p.app.what, 'know');
  if (p.app.ui === 'none') throw new Error(`${p.app.name} has no interface to film: it opens neither a page nor a window.`);
  if ((p.brief.ask || p.kind === 'app') && JSON.stringify(p.app.run) !== run) return { what: 'run' };
}

// ---------- Start ----------
// Opens the app where it can be filmed: a page in a hidden browser, a program on a hidden desktop of its own.
const isDesk = (p) => p.source.kind === 'program' || p.app?.ui === 'desktop';
async function open(p, signal) {
  // Switched to the virtual machine or back since it was opened: what is open is the wrong one.
  if (stages.get(p.id)?.camera && !!stages.get(p.id).vm !== p.brief.vm) await closeStage(p.id); if (stages.get(p.id)?.vm?.over) await closeStage(p.id);
  const s = stages.get(p.id) || {}, view = viewportOf(p.brief), typing = TYPING[p.brief.typing]?.[1] || 1, desk = isDesk(p); stages.set(p.id, s);
  if (s.camera && !s.camera.gone) { if (desk || String(s.camera.view) === String(view)) { s.camera.signal = signal; return s.camera; } await s.camera.close(); } s.camera = null; s.ready = false;
  if (desk && !canStage()) throw Object.assign(new Error('Desktop programs run on a hidden Windows desktop, so they need the Windows version of ShowcaseAI.'), { code: 'no_stage' });
  let url = p.source.value; const root = join(dirOf(p.id), 'room'), code = p.source.kind === 'repo' || p.source.kind === 'folder';
  if (code && !existsSync(join(root, 'code'))) await fetchCode(p.source, join(root, 'code'), { signal });
  if (p.brief.vm && !s.vm) { say(p, 'Starting the virtual machine'); s.vm = await Machine.boot({ source: p.source, code: code ? join(root, 'code') : '', signal, say: (l) => note(p, l) }); s.did = null; if (code) { note(p, 'Copying the app into the virtual machine'); await s.vm.do('code', {}, { signal }); } }
  if (code) {
    const r = p.app.run, talk = { say: (l) => note(p, l) }; s.room = s.vm ? s.vm.room(talk) : new Room(root, talk);
    const did = JSON.stringify([r.install, r.build, r.cwd]); if ((s.vm ? s.did : p.ready) !== did) { if (!s.vm) p.ready = null; if (r.install) { say(p, 'Installing what the app needs'); await s.room.run(r.install, { cwd: r.cwd, env: r.env, signal }); } if (r.build) { say(p, 'Building the app'); await s.room.run(r.build, { cwd: r.cwd, env: r.env, signal }); } if (s.vm) s.did = did; else { p.ready = did; Projects.save(p); } }
    if (!desk) { say(p, 'Starting the app'); url = await s.room.start(r, { signal }); }
  }
  if (desk) {
    say(p, s.vm ? 'Opening it in the virtual machine' : 'Opening it on a hidden desktop'); const stage = await Stage.open({ signal, view, say: (l) => note(p, l), vm: s.vm }), r = p.app?.run;
    // A program gets a fresh profile, so nothing of the person's own is on screen and their open copy is left alone.
    const inside = async () => { if (code) { const e = await s.vm.do('env', { env: r.env }, { signal }); return { command: r.start, cwd: s.vm.path(e.cwd, r.cwd), env: e.env, clean: true, wait: 240e3 }; } note(p, 'Copying the program into the virtual machine'); const g = await s.vm.do('program', { chromium: isChromium(s.vm.host) }, { signal }); return { path: g.path, args: s.vm.args, host: s.vm.host, profile: g.profile, env: g.env }; };
    try { s.camera = await stage.start(s.vm ? await inside() : code ? { command: r.start, cwd: join(root, 'code', r.cwd || ''), env: roomEnv(root, r.env), clean: true, wait: 240e3 } : { path: p.source.value, profile: p.brief.own ? '' : join(root, 'profile') }, { signal, typing }); } catch (e) { await stage.close(); throw e; }
    // The screen in the virtual machine is nobody's, so it can be used without asking.
    if (s.camera.blank && (p.front || s.vm)) await s.camera.front(true); let blank = !!s.vm && s.camera.isFront; for (let i = 0; i < 16 && blank; i++) { await pause(300); blank = (await stage.ask('state')).blank; } if (blank) throw new Error("This program shows nothing in a virtual machine, most likely because it needs the computer's own graphics card. Switch the virtual machine off for it and try again.");
  } else { say(p, s.vm ? 'Opening it in the virtual machine' : 'Opening it on a hidden screen'); s.camera = await Camera.open(url, { signal, view, typing, vm: s.vm }); }
  s.camera.onLive = show; if (s.camera.last) show(s.camera.last); return s.camera;
}
// A program that draws straight to the graphics card can only be filmed while its desktop is on the screen. That takes
// the person's screen for a while, so it is theirs to allow.
const shy = (p, cam) => (cam.blank && !p.front && !p.brief.vm ? { what: 'front' } : null);
async function start(p, signal) {
  let cam;
  for (let tries = 0; ; tries++) {
    try { cam = await open(p, signal); break; } catch (e) {
      await closeStage(p.id); signal.throwIfAborted(); if (!['repo', 'folder'].includes(p.source.kind) || tries > 1 || !e.tail || ['no_stage', 'no_vm', 'vm_busy'].includes(e.code)) throw e;
      say(p, 'That did not start. Working out why', 'bad'); const f = await director.fixRun({ run: p.app.run, error: e.message, tail: e.tail, digest: digest(join(dirOf(p.id), 'room', 'code')), signal }); if (f.hopeless) throw Object.assign(new Error(f.why), { tail: e.tail });
      const same = JSON.stringify(f.run) === JSON.stringify(p.app.run); p.app.run = f.run; p.app.why = f.why; p.ready = null; say(p, f.why, 'know'); if ((p.brief.ask || p.kind === 'app') && !same) return { what: 'run', again: true };
    }
  }
  if (shy(p, cam)) return shy(p, cam);
  // The person goes first when they asked to: signing in, entering keys, loading their own data.
  if (p.brief.setup && !stages.get(p.id).ready) { await arm(p, cam); say(p, 'The app is open. Set it up, then carry on', 'know'); return { what: 'setup', view: cam.view }; }
  let first = await cam.look(); for (let i = 0; i < 12 && linesOf(first).length < 3; i++) { await cam.settle(1500, 900); first = await cam.look(); }
  first = await enter(p, cam, first, signal); p.home = first.url;
}
// What stands between a visitor and the app: a sign-in, a cookie banner, a welcome tour. None of it is footage.
async function enter(p, cam, look, signal) {
  const gate = (l) => (p.brief.signin && l.items.some((x) => x.password)) || (l.popup && l.items.some((x) => x.ref && /\b(accept|agree|got it|skip|not now|maybe later|no thanks|get started|close|dismiss|continue|next)\b/i.test(x.name)));
  if (!gate(look)) return look; say(p, 'Getting past the front door'); cam.quick = true;
  try { await improvise(p, cam, { title: 'Getting in', goal: `Get to the app's main screen, ready to use: sign in if details were given, dismiss banners, skip tours and welcome messages. Done as soon as nothing covers the app.` }, { signal, map: '', turns: 6, quiet: true }); } finally { cam.quick = false; }
  return cam.look();
}

// ---------- Explore ----------
const mapDir = (p) => join(dirOf(p.id), 'map');
const drawn = new Map(); // project id -> its map, while it is in use
// The index in the library can be brought up to date by a film, so outside its own work it is read afresh.
export const atlasOf = (p) => { if (p.kind === 'app' && job?.id !== p.id) return load(join(mapDir(p), 'atlas.json'), null); if (!drawn.has(p.id)) drawn.set(p.id, load(join(mapDir(p), 'atlas.json'), null)); return drawn.get(p.id); };
export const forget = (id) => drawn.delete(id);
const chart = (p, atlas) => { drawn.set(p.id, atlas); mkdirSync(mapDir(p), { recursive: true }); save(join(mapDir(p), 'atlas.json'), JSON.stringify(atlas)); p.atlas = { ...p.atlas, ...maps.count(atlas) }; };
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`, HOUR = 36e5;
// Brings the index of the app up to date, or makes it, and hands it to the film. All of it belongs to the app in the
// library; a film only borrows. What is certain not to have changed is not looked at again.
async function explore(p, signal) {
  const cam = await open(p, signal); if (shy(p, cam)) return shy(p, cam);
  if (p.brief.setup && !stages.get(p.id).ready) { await arm(p, cam); return { what: 'setup', view: cam.view }; }
  const app = p.kind === 'app' ? p : library.ensure(p.source, p.brief), film = app !== p, size = library.layoutOf(cam.view), first = await cam.look(), live = p.source.kind === 'url' && !/^(localhost|127\.|\[?::1|192\.168\.|10\.)/.test(new URL(p.source.value).hostname); p.home ??= first.url;
  p.app = { ...(p.app || {}), colors: await cam.colors().catch(() => null) }; const own = library.recall(app, size); let atlas = p.brief.remap ? null : own || (cam.native ? null : library.seed(app, size)), found = null;
  const known = !!atlas, age = Date.now() - (atlas?.at || 0), same = p.now ? p.now === atlas?.of : age < HOUR / 6;
  if (own && atlas?.full && film && same && maps.locate(atlas, first)) say(p, `Knows this app: ${many(atlas.screens.length, 'screen')}, ${many(app.know?.flows.length || 0, 'recipe')}. Nothing has changed since it was indexed`, 'know');
  else {
    atlas ||= library.drop(app, size); if (!known) atlas.of = p.now; drawn.set(p.id, atlas); mkdirSync(mapDir(p), { recursive: true }); const check = known && !(own && !atlas.full && same && age < HOUR); let checked = 0;
    say(p, !known ? 'Indexing the app: every screen and every control' : check ? (own ? 'Checking the index against the app' : 'Checking the index in a window of this shape') : 'Going on with the index where it stopped');
    const shoot = (s) => { if (!cam.last) return; library.picture(app, size, s.id, cam.last); if (film) writeFileSync(join(mapDir(p), `${s.id}.jpg`), cam.last); };
    found = await maps.explore(cam, { atlas, live, check, signal, enough: () => !!job?.enough,
      onTry: (s, u, n, left) => note(p, `Trying ${u.on} on ${s.name}, ${left} to go`, n / (n + left)), onCheck: (s, i, of) => { checked = i + 1; note(p, `Checking ${s.name}`, i / of); },
      onFind: (s, l, other) => { shoot(s); if (!check || !other) say(p, `${s.kind === 'page' ? s.name : `${s.name} (${s.kind})`}`, 'found'); else say(p, `${s.name} has changed`, 'found'); tell('atlas', { id: p.id, n: atlas.screens.length }); }, onSave: (a) => { library.keep(app, size, a); if (film) chart(p, a); } });
    const { screens, controls } = maps.count(atlas), stopped = !atlas.full ? `. ${many(atlas.left, 'control')} left for the next time` : '';
    if (found.away) say(p, 'Most of the screens that were known could not be reached, so nothing was taken off the index. If the app was rebuilt, index it again from scratch', 'bad');
    say(p, check ? `Checked ${many(checked, 'screen')}: ${found.changed.length} changed, ${found.added.length} new, ${found.gone.length} gone${stopped}` : `Indexed ${many(screens, 'screen')} and ${many(controls, 'control')}${stopped}`, 'know');
    app.news = { at: Date.now(), changed: found.changed, added: check ? found.added : [], gone: found.gone.map((g) => g.name) };
  }
  p.brief.remap = false; if (atlas.full) atlas.of = p.now;
  if (!p.app.what) { const k = app.app?.what ? app.app : await director.readPages({ map: maps.view(atlas, [], 14000), brief: p.brief, name: p.name, signal }); p.app = { ...k, ui: p.source.kind === 'program' ? 'desktop' : 'web', colors: p.app.colors }; p.name = p.app.name; say(p, p.app.what, 'know'); }
  await label(p, atlas, signal); library.keep(app, size, atlas);
  // The recipes are worked out again only when some of them no longer hold, or when there is more to know than before.
  const docs = createHash('sha256').update(`${p.brief.docs}`).digest('hex').slice(0, 12), now = library.current(app.know, atlas);
  if (now.know && now.all && !found?.added.length && (!links(p.brief.docs).length || app.know.of === docs)) { p.know = structuredClone(now.know); }
  else { await learn(p, atlas, signal); p.know.of = links(p.brief.docs).length ? docs : app.know?.of; const names = new Set(p.know.flows.map((f) => f.name.toLowerCase())); p.know.flows.push(...(now.know?.flows || []).filter((f) => f.filmed && !names.has(f.name.toLowerCase()))); }
  if (film) { app.app = structuredClone(p.app); app.name = p.name; app.know = structuredClone(p.know); if (app.state === 'draft') { app.state = 'done'; app.stage = 'explore'; } } app.code = p.now; app.indexed = Date.now(); app.layouts = { ...app.layouts, [size]: atlas.screens.length }; Projects.save(app);
  if (film) library.lend(app, size, p); chart(p, atlas);
}
// A few words on what every screen is for, so the right one can be picked from the index alone. Only new screens need any.
async function label(p, atlas, signal) {
  const todo = atlas.screens.filter((s) => !s.what); for (let i = 0; i < todo.length;) {
    const part = []; let size = 0; while (i < todo.length && part.length < 40 && size < 11000) { const t = maps.details(atlas, [todo[i].id], 1600); part.push([todo[i], t]); size += t.length; i++; }
    note(p, 'Writing down what each screen is for', i / todo.length); const got = await director.purposes({ app: p.app, text: part.map((x) => x[1]).join('\n'), ids: part.map((x) => x[0].id), signal }).catch((e) => { signal.throwIfAborted(); console.error('purposes:', e.message); return {}; }); for (const [s] of part) if (got[s.id]) s.what = got[s.id];
  }
}
// How the app is used, from what its makers wrote and from its map, before anything is planned.
async function learn(p, atlas, signal) {
  const docs = { pages: [], missed: [] }, readme = ['repo', 'folder'].includes(p.source.kind) ? ['README.md', 'readme.md', 'README.mdx', 'README.txt', 'README'].map((f) => { try { return readFileSync(join(dirOf(p.id), 'room', 'code', p.source.sub || '', f), 'utf8'); } catch { return ''; } }).find(Boolean) || '' : '';
  if (readme.trim()) docs.pages.push({ url: 'README', title: 'The readme that comes with the code', text: readme.slice(0, 9000) });
  if (links(p.brief.docs).length) {
    say(p, 'Reading the documentation'); const r = await ingest(p.brief.docs, { signal, say: (t) => note(p, t) }); docs.pages.push(...r.pages); docs.missed = r.missed;
    for (const m of r.missed) say(p, `Could not read ${m.url}: ${m.why}`, 'bad'); if (r.pages.length) say(p, `Read ${r.pages.length} ${r.pages.length === 1 ? 'page' : 'pages'} of documentation`, 'know');
  }
  say(p, 'Working out how the app is used'); const k = await director.study({ app: p.app, brief: p.brief, map: maps.view(atlas, [], 24000), atlas, docs: docs.pages, signal });
  p.know = { ...k, sources: docs.pages.map((d) => ({ url: d.url, title: d.title, chars: d.text.length })), missed: docs.missed };
  say(p, k.flows.length ? `Learned ${k.flows.length} ${k.flows.length === 1 ? 'thing' : 'things'} the app is used for: ${k.flows.map((f) => f.name).join(', ')}` : k.summary, 'know');
}

// ---------- Plan ----------
const ROOM = 16000;
async function plan(p, signal) {
  const drew = (p.brief.outline || []).some((x) => x.image), images = drew && (await sees()) ? pictures(p.id, p.brief.outline) : [];
  if (drew && !images.length) say(p, 'The AI you connected cannot look at pictures, so it plans from the words of your outline', 'know');
  // A small app is read whole. Of a big one the AI reads one line per screen, picks what this film needs, and gets that in full.
  const atlas = atlasOf(p); let ids = []; if (atlas && !maps.write(atlas, ROOM)) { say(p, 'Picking the screens this video needs'); ids = await director.choose({ app: p.app, brief: p.brief, know: p.know, index: maps.index(atlas), ids: atlas.screens.map((s) => s.id), signal }); }
  say(p, 'Planning the scenes'); const r = await director.plan({ app: p.app, brief: p.brief, atlas, map: maps.view(atlas, ids, Math.max(ROOM, ids.length * 700)), know: p.know, images, signal });
  p.app.name = r.name; p.app.tagline = r.tagline; p.name = r.name; p.scenes = r.scenes.map((s) => ({ id: uid(), ...s })); p.script = null; say(p, `${p.scenes.length} scenes: ${p.scenes.map((s) => s.title).join(', ')}`, 'know');
  if (p.brief.ask) return { what: 'plan' };
}

// ---------- Film ----------
async function shoot(p, signal) {
  const cam = await open(p, signal); if (shy(p, cam)) return shy(p, cam);
  // The app the person set up has been closed since. It opens again and waits for them, so nothing is filmed signed out.
  if (p.brief.setup && !stages.get(p.id).ready) { await arm(p, cam); say(p, 'The app was closed since you set it up. Set it up again, then carry on', 'know'); return { what: 'setup', view: cam.view }; }
  if (p.scenes.every((s) => !s.take)) { await cam.go(p.home || '/'); await enter(p, cam, await cam.look(), signal); }
  for (const [i, s] of p.scenes.entries()) { if ((s.take && !s.stale) || s.off) continue; await film(p, cam, s, p.scenes[i + 1], signal); Projects.save(p); }
  if (!p.scenes.some((s) => s.take)) throw new Error('None of the scenes could be filmed. Add a note about how the app is used, and try again.');
}
// Goes to where a scene starts by the shortest way on the map, before the recorder runs.
async function reach(p, cam, scene) {
  const atlas = atlasOf(p); cam.quick = true;
  try {
    let l = await cam.look(); const goal = atlas?.screens.find((s) => s.id === scene.at), there = () => goal && sameScreen(l, goal); if (!goal && scene.path && !cam.native) { await cam.go(scene.path); return; } if (!goal || there()) return;
    if (l.popup && goal.kind === 'page') { await cam.step({ do: 'press', key: 'Escape' }); l = await cam.look(); if (there()) return; }
    for (let i = 0; i < 6 && !there(); i++) {
      const here = maps.locate(atlas, l), way = here && maps.route(atlas, here.id, goal.id), e = way?.[0], x = e && e.how !== 'escape' && find(l.items, e.on); if (!e || (!x && e.how !== 'escape')) break;
      const r = await cam.step(e.how === 'escape' ? { do: 'press', key: 'Escape' } : { do: 'click', ref: x.ref, name: x.name, role: x.role }); l = await cam.look(); if (r.error) break;
    }
    if (!there() && goal.kind === 'page') { if (cam.native) await cam.go(); else if (goal.url) await cam.go(goal.url); }
  } finally { cam.quick = false; }
}
const named = (m) => `${m.do}|${m.on || m.name || m.key || m.for || ''}|${m.text || m.by || ''}`;
// Whether a step did anything a viewer could see.
const vain = (r) => !r.error && /^(click|double|press|choose)$/.test(r.do) && r.from === r.to && !r.shown.length && !r.result && !r.popup && !r.shut && !r.moved;
// The part of the index that matters where the app is now: this screen, where it leads, and where the scene belongs.
const around = (p, look, scene) => { const a = atlasOf(p); return a ? maps.view(a, [maps.locate(a, look)?.id, scene.at].filter(Boolean), 7000) : ''; };
// The AI at the controls, for what the storyboard could not foresee. It is told what it has tried, can't try the same
// thing on the same screen twice, and what turned out to lead nowhere is left out of the film.
async function improvise(p, cam, scene, { signal, map, turns = TURNS, next, rest = [], wish = '', quiet, count = () => 0, talk = [], tried = new Set() }) {
  const been = new Map(); let idle = 0;
  for (let turn = 0; turn < turns; turn++) {
    const look = await cam.look(), a = await director.operate({ app: p.app || { name: p.name, what: '' }, scene, next, brief: p.brief, know: p.know, map: map ?? around(p, look, scene), look, talk, left: turns - turn, note: wish, rest, signal });
    for (const c of a.cut) { const s = cam.take?.steps.find((x) => x.n === c); if (s && !s.planned) s.keep = false; }
    const did = []; let failed = false, useful = false;
    for (const s of a.steps) {
      const x = look.items.find((i) => i.ref === s.ref), key = `${cam.lastStep?.to || ''}|${named({ ...s, on: x?.name })}`; if (tried.has(key) && s.do !== 'scroll' && s.do !== 'wait') { did.push(`${s.do} "${x?.name || s.key || ''}" was already tried on this very screen and led nowhere. Take another way.`); failed = true; break; } tried.add(key);
      const r = await cam.step({ ...s, name: x?.name, role: x?.role }); r.n = count(); if (vain(r)) { r.keep = false; if (x) learnt(p, look, x, 'does nothing'); } else if (!r.error) useful = true;
      // Back where it was before: what lies in between was a detour, not a demonstration.
      if (been.has(r.to) && !s.planned) { for (const k of cam.take?.steps.slice(been.get(r.to)) || []) if (!k.planned) k.keep = false; } else if (cam.take) been.set(r.from, cam.take.steps.length - 1);
      if (!r.error && r.keep && s.label && !quiet) say(p, s.label, 'act'); did.push(`${r.n || ''}. ${s.do} ${r.name ? `"${r.name}"` : ''} ${r.error ? `FAILED: ${r.error}` : vain(r) ? 'did nothing at all' : `ok${r.shown.length ? `; now on screen: ${r.shown.slice(0, 8).map((w) => `"${w}"`).join(', ')}` : '; nothing new on screen'}`}`); if (r.error) { failed = true; break; }
    }
    if (a.done && !failed) return ''; if (a.stuck && !a.steps.length) return a.stuck; idle = useful ? 0 : idle + 1; if (idle > 2) return 'Nothing it tried changed the screen.';
    talk.push({ role: 'assistant', content: JSON.stringify({ steps: a.steps.map(({ do: d, ref, text, label }) => ({ do: d, ref: ref || undefined, text, label })) }) }, { role: 'user', content: `What happened:\n${did.join('\n') || 'nothing'}` }); if (talk.length > 12) talk.splice(0, 2);
  }
  return 'The goal was not reached in time.';
}
// What filming taught about the app is written on the map, so it is not found out twice.
function learnt(p, look, x, what) { const a = atlasOf(p); if (!a) return; const s = maps.locate(a, look); maps.lesson(a, `${x.role} "${x.name}"${s ? ` on ${s.id}` : ''} ${what}`); if (s && what === 'does nothing' && !a.dead.some((d) => d.at === s.id && d.on === maps.keyOf(x))) a.dead.push({ at: s.id, on: maps.keyOf(x) }); }
async function film(p, cam, scene, next, signal, wish = '') {
  say(p, scene.title, 'scene'); const id = uid(), dir = join(dirOf(p.id), 'take', id); let stuck = '', n = 0, off = false, ended; const count = () => ++n, moves = wish ? [] : scene.moves || [], atlas = atlasOf(p); cam.errors = [];
  await reach(p, cam, scene); cam.begin(dir); cam.rest(true);
  try {
    let i = 0;
    for (; i < moves.length && !off; i++) {
      signal.throwIfAborted(); const m = moves[i]; let l = await cam.look(), x = null;
      // The storyboard says what to use in words. It is looked up on the screen as it is now, and given a moment to appear.
      if (m.on) { for (let k = 0; k < 6 && !(x = find(l.items, m.on)); k++) { await cam.settle(600, 300); l = await cam.look(); } if (!x) { off = true; maps.lesson(atlas || { lessons: [] }, `${m.on} was not there in "${scene.title}"`); break; } if (!x.ref && m.do !== 'show') { off = true; break; } }
      // Words can't be brought up by a number. If they are in sight, the camera goes there by itself.
      if (m.do === 'show' && !x?.ref) { const r = await cam.step({ do: 'wait', seconds: 1, label: m.label, planned: true }); r.n = count(); r.do = 'show'; r.name = x?.name; r.rect = x?.rect && !x.off ? x.rect.map(Math.round) : undefined; if (!r.rect) r.keep = false; continue; }
      const r = await cam.step({ ...m, ref: x?.ref, name: x?.name, role: x?.role, planned: true }); r.n = count();
      if (r.error) { off = true; break; } if (vain(r)) { r.keep = false; if (x) learnt(p, l, x, 'does nothing'); if (m.do !== 'press') { off = true; i++; break; } } else if (m.label) say(p, m.label, 'act');
    }
    // Everything went as written when the words the scene ends on are there. Only otherwise is the AI asked to look.
    const l = await cam.look(), want = (scene.end || '').toLowerCase().trim(), all = !off && moves.length && (!want || wordsOf(l).some((w) => w.toLowerCase().includes(want) || (want.length > 12 && w.length > 5 && want.includes(w.toLowerCase()))));
    ended = !!all; if (!ended) stuck = await improvise(p, cam, scene, { signal, next, rest: off ? moves.slice(i) : [], wish, count });
    cam.rest(false); await cam.settle(1200); scene.colors = await cam.colors().catch(() => null);
  } finally { scene.take = null; const t = cam.end(); if (t) { if (t.steps.some((s) => s.keep) || !stuck) scene.take = { id, ...t }; scene.steps = t.steps.filter((s) => s.keep).map(({ n, do: d, label, name, typed, shown }) => ({ n, do: d, label, name, typed, shown })); } }
  scene.stale = false; scene.stuck = stuck; scene.errors = cam.errors.slice(0, 3); if (stuck) say(p, `${scene.title}: ${stuck}`, 'bad'); if (atlas) { chart(p, atlas); library.teach(p, library.layoutOf(cam.view), atlas); if (ended && !stuck) library.proven(p, scene); }
}

// Footage no scene uses any more.
function sweep(p) { const dir = join(dirOf(p.id), 'take'), keep = new Set(p.scenes.map((s) => s.take?.id)); if (existsSync(dir)) for (const d of readdirSync(dir)) if (!keep.has(d)) rmSync(join(dir, d), { recursive: true, force: true }); }

// ---------- Write ----------
const shot = (p) => p.scenes.filter((s) => s.take);
// The backdrop takes the app's own colour. One screen may show none of it, so every screen that was filmed is asked.
function tint(p) { const all = [p.app.colors, ...p.scenes.map((s) => s.colors)].filter(Boolean), bold = all.map((c) => c.accent).filter(Boolean), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 60, best = bold.map((c) => [c, bold.filter((x) => near(x, c)).length]).sort((a, b) => b[1] - a[1])[0]; p.app.colors = { ground: all.at(-1)?.ground || null, accent: best?.[0] || null }; }
async function write(p, signal) {
  p.scenes = shot(p); sweep(p); tint(p); say(p, 'Writing the narration from the footage'); const script = await director.write({ app: p.app, brief: p.brief, know: p.know, scenes: p.scenes, signal });
  say(p, 'Checking every line against the footage'); await proof(p, script, p.scenes, signal); p.script = script; p.fitted = false; p.cut = false;
}
async function proof(p, script, scenes, signal) { const { fixes } = await director.proof({ app: p.app, scenes, script, signal }).catch((e) => { signal.throwIfAborted(); console.error('proof:', e.message); return { fixes: [] }; }); for (const f of fixes) { script.scenes[f.at[0]].beats[f.at[1]].say = f.say; say(p, `Corrected a line: ${f.wrong}`, 'fix'); } }

// ---------- Voice ----------
const lines = (p) => [p.script.open, ...p.script.scenes.flatMap((s) => s.beats), p.script.close].filter((l) => l?.say);
export async function speak(p, signal) {
  if (!(await voice.status()).ready) throw Object.assign(new Error('The narrator is not set up yet.'), { code: 'no_voice' });
  const dir = join(dirOf(p.id), 'voice'); say(p, 'Recording the narrator'); await record(p, dir, signal);
  // The length is something to aim for. When the words land far from it, they are brought closer, and that is that.
  for (let tries = 0; tries < 2; tries++) {
    const now = timeline(p).dur / 1000, off = now / p.brief.length; if (p.fitted || (off < 1.25 && off > 0.7) || (off <= 0.7 && tries)) break;
    note(p, 'Bringing the length closer'); const { lines: change } = await director.refit({ app: p.app, scenes: p.scenes, script: p.script, brief: p.brief, now, signal }).catch((e) => { signal.throwIfAborted(); console.error('refit:', e.message); return { lines: [] }; }); if (!change.length) break;
    for (const { line, say: words } of change) { const [i, k] = line.split('.').map((x) => x - 1), l = p.script[line] || p.script.scenes[i]?.beats[k]; if (l) l.say = words; } await record(p, dir, signal);
  }
  p.fitted = true; for (const l of [p.script.open, p.script.close]) if (l && !l.say) l.voice = null; voice.prune(dir, new Set(lines(p).map((l) => l.voice.file))); Projects.save(p);
}
async function record(p, dir, signal) {
  const all = lines(p); let as;
  for (let i = 0; i < all.length; i++) {
    note(p, all[i].say, i / all.length);
    try { all[i].voice = await voice.say(dir, all[i].say, { signal, as, note: (t) => note(p, t) }); }
    // One narrator for the whole film: when the picked one drops out, the built-in one reads everything.
    catch (e) { signal.throwIfAborted(); const other = !as && voice.standIn(); if (!other) throw e; as = other; say(p, `The narrator you picked is not answering (${e.message}) The built-in one reads instead.`, 'bad'); i = -1; continue; }
    tell('line', { id: p.id, n: i, of: all.length });
  }
}

// ---------- Check ----------
// What a careful editor would look for before sending a film out.
export function report(p) {
  const tl = timeline(p), out = [], add = (ok, text, scene) => out.push({ ok, text, ...(scene ? { scene } : {}) }), dir = join(dirOf(p.id), 'take');
  for (const [i, s] of p.scenes.entries()) {
    if (!s.take || s.off) continue; const g = tl.segs.find((x) => x.id === s.id), name = p.script.scenes[i]?.title || s.title; if (s.stuck) add(false, `${name} may stop short: ${s.stuck}`, s.id);
    const used = new Set(p.script.scenes[i].beats.flatMap((b) => b.steps)); if (s.take.steps.some((k) => k.keep && !used.has(k.n))) add(false, `${name} shows a step that nothing is said about.`, s.id);
    let small = 0; try { small = statSync(join(dir, s.take.id, `${s.take.frames.length - 1}.jpg`)).size; } catch { add(false, `${name} has lost its footage. Film it again.`, s.id); } if (small && small < 26000) add(false, `${name} ends on a nearly empty screen.`, s.id);
    if (s.errors?.length) add(false, `The app reported an error during ${name}.`, s.id);
    if (g) for (const b of g.beats) if (b.dur > 9000 && !p.script.scenes[i].beats[g.beats.indexOf(b)].steps.length) { add(false, `${name} holds one picture for ${Math.round(b.dur / 1000)} seconds.`, s.id); break; }
  }
  const bad = lines(p).filter((l) => director.FILLER.test(l.say)); for (const l of bad) add(false, `Filler: "${l.say.match(director.FILLER)[0]}"`);
  // A line without its silences measures faster than running speech, and one of a few words says nothing about speed.
  const fast = tl.lines.filter((l) => { const n = l.text.length; return l.file && n > 30 && n / (l.dur / 1000) > 22; }); if (fast.length) add(false, `${fast.length === 1 ? 'One line is' : `${fast.length} lines are`} spoken very fast.`);
  if (!out.some((x) => x.scene)) add(true, 'Every scene reaches its goal'); if (!bad.length) add(true, 'No filler in the narration'); if (!fast.length) add(true, 'Narration at a natural speed'); add(true, 'Keys and passwords kept off screen');
  const s = Math.round(tl.dur / 1000), clock = (x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`, to = PRESETS[p.brief.preset]; add(true, `Runs ${clock(s)}, aimed for about ${clock(p.brief.length)}`);
  if (to?.most) add(s <= to.most, s <= to.most ? `Short enough for ${to.name}` : `Too long for ${to.name}, which takes up to ${clock(to.most)}`);
  if (to?.aspect && to.aspect !== p.brief.aspect) add(false, `${to.name} expects ${to.aspect}, and this film is ${p.brief.aspect}`);
  return out;
}
async function check(p) { p.report = report(p); for (const r of p.report.filter((x) => !x.ok)) say(p, r.text, 'bad'); say(p, p.report.every((r) => r.ok) ? 'Everything checks out' : 'Checked', 'know'); Projects.save(p); if (p.brief.ask && !p.cut) { p.cut = true; return { what: 'cut' }; } }

async function make(p, signal) { say(p, 'Rendering the film'); p.film = await render(p, { ...env, signal, note: (t, part) => note(p, t, part) }); p.film.of = mark(p); say(p, 'The film is ready', 'done'); }
// Whether the finished file still matches what is on the editing table.
export const mark = (p) => { const { at, ...tl } = timeline(p); return `${tl.dur}:${JSON.stringify([p.script, p.brief, p.scenes.map((s) => [s.take?.id, s.off])]).split('').reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)}`; };

// ---------- After the first cut ----------
// Films one scene again, with a note from the person, and writes new words for that scene only.
export function reshoot(id, sceneId, wish, set) {
  const p = Projects.get(id), i = p.scenes.findIndex((s) => s.id === sceneId); if (i < 0) throw Object.assign(new Error('No such scene'), { status: 404 }); if (job) throw Object.assign(new Error('Wait for the current film to finish.'), { status: 409 });
  if (set) ready(id);
  const stop = new AbortController(), old = { ...p.scenes[i] }, words = p.script.scenes[i]; job = { id, stop }; p.state = 'working'; p.stage = 'shoot'; p.error = null; p.ask = null; Projects.save(p);
  // The app was closed since the person set it up: it opens again and waits for them before the scene is filmed.
  if (p.brief.setup && !stages.get(id)?.ready) {
    job.done = (async () => { const cam = await open(p, stop.signal); await arm(p, cam); p.state = 'ask'; p.ask = { what: 'setup', view: cam.view, scene: sceneId, note: String(wish || '').slice(0, 600) }; })().catch((e) => { p.state = 'done'; p.stage = 'render'; if (!stop.signal.aborted) { console.error(e); p.error = { text: e.message, code: e.code }; } return closeStage(id); }).finally(() => { job = null; Projects.save(p); });
    return p;
  }
  job.done = (async () => {
    const cam = await open(p, stop.signal), s = p.scenes[i]; if (!s.at) await cam.go(s.path || p.home || '/'); await film(p, cam, s, p.scenes[i + 1], stop.signal, String(wish || '').slice(0, 600)); if (!s.take) throw new Error(`${s.title} could not be filmed: ${s.stuck}`);
    p.stage = 'write'; Projects.save(p); const one = await director.write({ app: p.app, brief: { ...p.brief, length: Math.max(20, p.brief.length / p.scenes.length) }, know: p.know, scenes: [s], signal: stop.signal }); await proof(p, one, [s], stop.signal); p.script.scenes[i] = one.scenes[0]; p.stage = 'voice'; Projects.save(p); await speak(p, stop.signal); await check(p); p.stage = 'render'; p.state = 'done'; say(p, `${s.title} is ready`, 'done');
  })().catch((e) => { p.scenes[i] = old; p.script.scenes[i] = words; p.state = 'done'; p.stage = 'render'; if (!stop.signal.aborted) { console.error(e); p.error = { text: e.message, code: e.code }; } }).finally(async () => { job = null; sweep(p); if (!kept(p)) await closeStage(id); Projects.save(p); if (!closing) next(); });
  return p;
}
// Records changed lines, without touching the picture.
export function revoice(id) { const p = Projects.get(id); if (job) throw Object.assign(new Error('Wait for the current film to finish.'), { status: 409 }); const stop = new AbortController(); job = { id, stop }; p.state = 'working'; p.stage = 'voice'; p.error = null; Projects.save(p); job.done = speak(p, stop.signal).then(() => check(p)).catch((e) => { if (!stop.signal.aborted) p.error = { text: e.message, code: e.code }; }).finally(() => { job = null; p.state = 'done'; p.stage = 'render'; Projects.save(p); if (!closing) next(); }); return p; }
// The storyboard as the person wants it: reordered, reworded, with moves added or taken out. Footage and words stay
// with the scene they belong to. A scene whose moves changed is filmed again.
export function board(id, list) {
  const p = Projects.get(id); if (busy() === id) throw Object.assign(new Error('Wait until this step is done.'), { status: 409 }); if (!Array.isArray(list) || !list.length) throw Object.assign(new Error('Keep at least one scene.'), { status: 400 });
  const was = p.scenes, words = new Map((p.script?.scenes || []).map((s, i) => [was[i]?.id, s])), text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n), ids = new Set((atlasOf(p)?.screens || []).map((x) => x.id));
  p.scenes = list.slice(0, 20).map((s) => {
    const old = was.find((x) => x.id === s.id), next = { ...(old || { id: uid(), why: '' }), title: text(s.title, 48) || 'Scene', goal: text(s.goal, 900), at: ids.has(s.at) ? s.at : '', end: text(s.end, 120), moves: director.cleanMoves(s.moves ?? old?.moves), off: !!s.off }; if (!next.goal && !next.moves.length) next.goal = next.title;
    if (old?.take && JSON.stringify([old.goal, old.at || '', old.moves || []]) !== JSON.stringify([next.goal, next.at, next.moves])) next.stale = true; return next;
  });
  if (p.scenes.every((s) => s.off)) p.scenes[0].off = false; if (p.script) p.script.scenes = p.scenes.map((s) => words.get(s.id) || { title: s.title, beats: [] }); return Projects.save(p);
}
// Takes a filmed step out of the cut, or puts it back.
export function trim(id, sceneId, n, keep) { const p = Projects.get(id), s = p.scenes.find((x) => x.id === sceneId), k = s?.take?.steps.find((x) => x.n === n); if (!k || busy() === id) throw Object.assign(new Error(k ? 'Wait until this step is done.' : 'No such step'), { status: k ? 409 : 404 }); k.keep = !!keep; s.steps = s.take.steps.filter((x) => x.keep).map(({ n: m, do: d, label, name, typed, shown: seen }) => ({ n: m, do: d, label, name, typed, shown: seen })); return Projects.save(p); }
export const cover = (p) => { const s = shot(p).at(-1); return s ? join(dirOf(p.id), 'take', s.take.id, `${s.take.frames.length - 1}.jpg`) : null; };
