// Runs a film from address to file, one stage after the other. Every stage saves what it made, so a film can stop at any
// point (a question, an error, the app being closed) and go on from there.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULTS, PRESETS, SCENES_MOST, STAGES, STYLES, TYPING, viewportOf } from '../shared/options.js';
import { timeline } from '../shared/timeline.js';
import { sees } from './ai/llm.mjs';
import * as maps from './atlas.mjs';
import { Camera } from './camera.mjs';
import * as director from './director.mjs';
import { greet } from './talk.mjs';
import { TOLD, forget as unhistory, spoken } from './edit.mjs';
import { ingest, links } from './docs.mjs';
import { pictures, texts } from './files.mjs';
import * as muse from './muse.mjs';
import { publish } from './publish.mjs';
import { directions, rehearse, rehearseAll, steps as presses, useOn, wayTo } from './rehearse.mjs';
import { find, linesOf, pause, sameScreen, wordsOf } from './recorder.mjs';
import { render, stills } from './render.mjs';
import * as library from './library.mjs';
import { complete, missing, needed, remedy } from './provide.mjs';
import { digest, fetchCode, guessRun, printOf } from './source.mjs';
import { Stage, canStage, isChromium } from './stage.mjs';
import { Machine } from './vm.mjs';
import { Projects, STATE, dirOf, load, save, tell, uid } from './store.mjs';
import * as voice from './voice/index.mjs';
import { Room, roomEnv } from './workspace.mjs';

const order = STAGES.map(([id]) => id), TURNS = 14, KIT = join(STATE, 'kit');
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

// Something that took a while is over, or can't go on without the person. The window lets them know.
function ring(p, began) { if (!closing && p.state !== 'stopped' && Date.now() - began > 15e3) tell('ring', { id: p.id, name: p.name, state: p.state, ask: p.ask?.what || '', app: p.kind === 'app' }); }
export function go(id, from) {
  if (from && !order.includes(from)) throw Object.assign(new Error('There is no such step.'), { status: 400 });
  const p = Projects.get(id); if (job) throw Object.assign(new Error(job.id === id ? 'This film is already being made.' : 'Another film is being made. Wait for it, or stop it first.'), { status: 409 });
  // A yes to a question means going on with the step after it.
  if (!from && p.state === 'ask') from = { run: 'start', plan: 'shoot', cut: 'render' }[p.ask?.what];
  const stop = new AbortController(); job = { id, stop }; p.state = 'working'; p.error = null; p.ask = null; if (from) p.stage = from; if (!/^(voice|check|render)$/.test(p.stage)) unhistory(id); Projects.save(p); const began = Date.now();
  job.done = run(p, stop.signal).catch((e) => {
    if (stop.signal.aborted) { p.state = 'stopped'; say(p, 'Stopped', 'stop'); } else { console.error(e); p.state = 'failed'; p.error = { text: e.message, code: e.code, tail: String(e.tail || '').trim().split('\n').slice(-14).join('\n') }; say(p, e.message, 'bad'); }
  }).finally(() => { job = null; if (['failed', 'stopped'].includes(p.state) || (p.state === 'done' && !kept(p))) closeStage(id).catch(() => {}); Projects.save(p); ring(p, began); if (!closing) next(); });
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
  const all = complete(code, p.app.run); p.app.run = all.run; for (const t of all.notes) say(p, t, 'know');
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
  if (s.camera && !s.camera.gone) { if (desk || String(s.camera.view) === String(view)) { s.camera.signal = signal; if (desk) await forth(p, s.camera); return s.camera; } await s.camera.close(); } s.camera = null; s.ready = false;
  if (desk && !canStage()) throw Object.assign(new Error('Desktop programs run on a hidden Windows desktop, so they need the Windows version of ShowcaseAI.'), { code: 'no_stage' });
  let url = p.source.value; const root = join(dirOf(p.id), 'room'), code = p.source.kind === 'repo' || p.source.kind === 'folder';
  if (code && !existsSync(join(root, 'code'))) await fetchCode(p.source, join(root, 'code'), { signal });
  if (p.brief.vm && !s.vm) { say(p, 'Starting the virtual machine'); s.vm = await Machine.boot({ source: p.source, code: code ? join(root, 'code') : '', signal, say: (l) => note(p, l) }); s.did = null; if (code) { note(p, 'Copying the app into the virtual machine'); await s.vm.do('code', {}, { signal }); } }
  if (code) {
    const r = p.app.run, talk = { say: (l) => note(p, l) }; s.room = s.vm ? s.vm.room(talk) : new Room(root, { ...talk, kit: KIT });
    // Everything that has to be done once, in order. What was done already is not done again, so a cure costs only itself.
    const todo = [[r.install, r.cwd, 'Installing what the app needs'], ...(r.also || []).map((x) => [x.command, x.cwd, 'Installing what is missing']), [r.build, r.cwd, 'Building the app']].filter((x) => x[0]), id = (x) => `${x[1] || ''}>${x[0]}`, was = s.vm ? s.did || [] : Array.isArray(p.ready) ? p.ready : [];
    let n = 0; while (n < was.length && n < todo.length && was[n] === id(todo[n])) n++; const did = was.slice(0, n), keep = () => { if (s.vm) s.did = did; else { p.ready = did; Projects.save(p); } };
    for (const x of todo.slice(n)) { say(p, x[2]); try { await s.room.run(x[0], { cwd: x[1], env: r.env, signal }); } catch (e) { r.also = (r.also || []).filter((a) => a.command !== x[0]); throw e; } did.push(id(x)); keep(); }
    if (!desk) { say(p, 'Starting the app'); url = await s.room.start(r, { signal }); }
  }
  if (desk) {
    say(p, s.vm ? 'Opening it in the virtual machine' : 'Opening it on a hidden desktop'); if (code && !s.vm) await s.room.equip(needed(r.start), { cwd: r.cwd, signal }); const stage = await Stage.open({ signal, view, say: (l) => note(p, l), vm: s.vm }), r = p.app?.run;
    // A program gets a fresh profile, so nothing of the person's own is on screen and their open copy is left alone.
    const inside = async () => { if (code) { const e = await s.vm.do('env', { env: r.env, command: r.start, cwd: r.cwd }, { signal }); return { command: r.start, cwd: s.vm.path(e.cwd, r.cwd), env: e.env, clean: true, wait: 240e3 }; } note(p, 'Copying the program into the virtual machine'); const g = await s.vm.do('program', { chromium: isChromium(s.vm.host) }, { signal }); return { path: g.path, args: s.vm.args, host: s.vm.host, profile: g.profile, env: g.env }; };
    try { s.camera = await stage.start(s.vm ? await inside() : code ? { command: r.start, cwd: join(root, 'code', r.cwd || ''), env: roomEnv(root, r.env), clean: true, wait: 240e3 } : { path: p.source.value, profile: p.brief.own ? '' : join(root, 'profile') }, { signal, typing }); } catch (e) { await stage.close(); throw e; }
    // The screen in the virtual machine is nobody's, so it can be used without asking.
    if (s.camera.blank && s.vm) await s.camera.front(true); else await forth(p, s.camera); let blank = !!s.vm && s.camera.isFront; for (let i = 0; i < 16 && blank; i++) { await pause(300); blank = (await stage.ask('state')).blank; } if (blank) throw new Error("This program shows nothing in a virtual machine, most likely because it needs the computer's own graphics card. Switch the virtual machine off for it and try again.");
  } else { say(p, s.vm ? 'Opening it in the virtual machine' : 'Opening it on a hidden screen'); s.camera = await Camera.open(url, { signal, view, typing, vm: s.vm }); }
  s.camera.onLive = show; if (s.camera.last) show(s.camera.last); return s.camera;
}
// A program that draws straight to the graphics card can only be filmed while its desktop is on the screen. That takes
// the person's screen for a while, so it is theirs to allow.
const shy = (p, cam) => (cam.blank && !p.front && !p.brief.vm ? { what: 'front' } : null);
// The person said yes: from now on this program is on the screen while it is used.
async function forth(p, cam) { if (p.front && cam.native && !cam.isFront && (cam.blank || p.still)) await cam.front(true); }
// What a page says when the app behind it is broken: a package that is missing, an error where the app should be.
async function ails(p, cam) {
  const s = stages.get(p.id), said = await cam.ill?.() || ''; let l = await cam.look(); for (let i = 0; i < 6 && !linesOf(l).length; i++) { await cam.settle(1500, 900); l = await cam.look(); }
  const text = wordsOf(l).join('\n'), tail = s.room?.tail || '', lost = missing(`${said}\n${text}`), small = linesOf(l).length < 15;
  const why = said ? 'The app shows an error instead of its page.' : lost.js.length || lost.py.length ? 'The app says that a package is missing.' : small && /internal server error|application error|traceback \(most recent|unhandled runtime error|\b50[0234]\b.{0,30}error|cannot (get|read prop)|compiled with problems|failed to compile/i.test(text) ? 'The app shows an error instead of its page.' : !linesOf(l).length ? 'The app opens an empty page.' : '';
  // The page is there, but nothing behind it answers: only the interface was started, or its server is another one.
  if (!why && p.source.kind !== 'url') { await cam.ready?.(); const deaf = cam.deaf?.() || []; if (deaf.length) return Object.assign(new Error('The interface runs, but its own back end does not answer, so search, lists and everything else that needs it stays empty.'), { half: true, tail: `The page asked its own server and got no answer:\n${deaf.join('\n')}\nThe command that runs now: ${p.app.run.start}${p.app.run.cwd ? ` in ${p.app.run.cwd}` : ''}\n${tail.slice(-2500)}` }); }
  return why ? Object.assign(new Error(why), { tail: `${said}\n${text.slice(0, 1500)}\n${cam.errors.slice(-5).join('\n')}\n${tail.slice(-3000)}`.trim(), soft: !said && !small }) : null;
}
// Closes the app but keeps the place it runs in, with everything that is installed there.
async function halt(id) { const s = stages.get(id); if (!s) return; await s.camera?.close().catch(() => {}); s.camera = null; await s.room?.stop(); lastLive = null; }
const TRIES = 14, ASKS = 6;
// Gets the app to run. When it does not, what it says is read: a known failure has a known cure, for anything else the AI
// is asked, and hears what was tried before. Missing packages and tools are simply installed. The person said yes to
// running this app once, and mending it is part of that, so they are not asked again.
async function start(p, signal) {
  let cam, asked = 0; const did = new Set(), past = [], code = ['repo', 'folder'].includes(p.source.kind), dir = join(dirOf(p.id), 'room', 'code'), page = () => code && !isDesk(p); let half = null, halves = 0;
  if (code && !p.app.run.install) p.app.run = complete(dir, p.app.run).run;
  for (let tries = 1; ; tries++) {
    let e; try { cam = await open(p, signal); e = page() ? await ails(p, cam) : null; if (!e) break; } catch (x) { e = x; }
    signal.throwIfAborted();
    // Better half an app than none: when its back end can't be started either, the film is made of what does work, and that is said.
    if (e.half) { half ||= { run: structuredClone(p.app.run), ui: p.app.ui }; if (++halves > 2) { lacking(p); break; } } else if (half && halves > 0 && (asked >= 4 || tries >= 9)) { Object.assign(p.app, half); await halt(p.id); say(p, 'That did not work either. Going back to what ran before', 'fix'); cam = await open(p, signal); lacking(p); break; }
    if (e.soft && !missing(e.tail).js.length) break;
    if (!code || ['no_stage', 'no_vm', 'vm_busy'].includes(e.code) || (!e.tail && !/port|stopped|did not finish|never/i.test(e.message))) { await closeStage(p.id); throw e; }
    if (past.length) past.at(-1).end = `${e.message} ${String(e.tail || '').trim().split('\n').slice(-6).join(' / ').slice(0, 500)}`; console.error(`start ${tries}:`, e.message, String(e.tail || '').slice(-600)); await halt(p.id);
    if (stages.get(p.id)?.vm?.over) { await closeStage(p.id); throw e; } if (tries >= TRIES) { await closeStage(p.id); throw unready(p, e, past); }
    const r = p.app.run, c = remedy({ error: e.message, tail: e.tail, run: r, code: dir, did });
    if (c) {
      for (const x of c.ids || [c.id]) did.add(x); say(p, c.why, 'fix'); past.push({ why: c.why, did: JSON.stringify(c.run?.also?.at(-1) || c.run?.install || c.tools || c.env || ''), end: '' }); p.app.run = { ...r, ...c.run, env: { ...r.env, ...c.env } };
      if (c.tools) await stages.get(p.id).room.equip(c.tools, { cwd: r.cwd, signal }).catch((x) => { signal.throwIfAborted(); say(p, `${x.message}`, 'bad'); }); continue;
    }
    if (asked >= ASKS) { await closeStage(p.id); throw unready(p, e, past); } asked++; say(p, `${e.message} Working out why`, 'bad');
    const f = await director.fixRun({ run: r, error: e.message, tail: String(e.tail || '').slice(-5000), digest: digest(dir), past, signal }); if (f.ui) p.app.ui = f.ui;
    if (f.hopeless && past.some((x) => x.no)) { await closeStage(p.id); throw unready(p, Object.assign(new Error(f.why), { tail: e.tail }), past); }
    p.app.run = { ...complete(dir, f.run).run, also: [...(r.also || []), ...f.also.filter((x) => !(r.also || []).some((y) => y.command === x.command && y.cwd === x.cwd))] }; p.app.why = f.why; say(p, f.why, 'fix'); past.push({ why: f.why, did: JSON.stringify({ ...f.run, also: f.also }).slice(0, 700), end: '', no: f.hopeless });
  }
  if (shy(p, cam)) return shy(p, cam);
  // The person goes first when they asked to: signing in, entering keys, loading their own data.
  if (p.brief.setup && !stages.get(p.id).ready) { await arm(p, cam); say(p, 'The app is open. Set it up, then carry on', 'know'); return { what: 'setup', view: cam.view }; }
  let first = await cam.look(); for (let i = 0; i < 12 && linesOf(first).length < 3; i++) { await cam.settle(1500, 900); first = await cam.look(); }
  // Behind a splash screen the window itself can turn out to be one that shows nothing here.
  if (cam.native && !cam.isFront) { cam.blank = (await cam.stage.ask('state')).blank; await forth(p, cam); if (shy(p, cam)) return shy(p, cam); }
  first = await enter(p, cam, first, signal); p.home = first.url;
}
const lacking = (p) => say(p, `${p.name} runs without its back end, so whatever needs it, such as a search, stays empty. If you have it installed on this computer, add the installed program to the library instead of its code`, 'bad');
const unready = (p, e, past) => Object.assign(new Error(`${p.name} would not start. ${e.message.replace(/\.?$/, '.')} ${past.length ? `${past.length} ${past.length === 1 ? 'way' : 'ways'} to fix it did not help: ${past.slice(-3).map((x) => x.why.replace(/\.$/, '')).join('; ')}.` : ''}`.trim()), { code: 'no_start', tail: e.tail });
// What stands between a visitor and the app: a sign-in, a cookie banner, a welcome tour. None of it is footage.
async function enter(p, cam, look, signal) {
  const gate = (l) => (p.brief.signin && l.items.some((x) => x.password)) || (l.popup && l.items.some((x) => x.ref && /\b(yes|no|ok|start|skip|later|cancel|try|trial|demo|accept|agree|got it|skip|not now|maybe later|no thanks|get started|close|dismiss|continue|next)\b/i.test(x.name)));
  // A program that opens with a question or a small window first is asked about too.
  const first = cam.native && !cam.entered && (look.popup || look.items.filter((x) => x.ref && !x.drawn && !x.off).length < 5 && look.items.filter((x) => x.ref).length < 9);
  cam.entered = true; if (!gate(look) && !first) return look; say(p, 'Getting past the front door'); cam.quick = true;
  try { await improvise(p, cam, { title: 'Getting in', goal: `Get to the app's main screen, ready to use: sign in if details were given, dismiss banners, skip tours and welcome messages, answer first-time questions, such as where to keep files or which sound device to use, with the choice that changes least on this computer, and choose the trial or demo where one is offered. Never buy, register or send anything. Done as soon as nothing covers the app.` }, { signal, map: '', turns: 10, quiet: true }); } finally { cam.quick = false; }
  return cam.look();
}

// ---------- Explore ----------
const mapDir = (p) => join(dirOf(p.id), 'map');
const drawn = new Map(); // project id -> its map, while it is in use
// The index in the library can be brought up to date by a film, so outside its own work it is read afresh.
export const atlasOf = (p) => { if (p.kind === 'app' && job?.id !== p.id) return load(join(mapDir(p), 'atlas.json'), null); if (!drawn.has(p.id)) drawn.set(p.id, load(join(mapDir(p), 'atlas.json'), null)); return drawn.get(p.id); };
export const forget = (id) => { drawn.delete(id); unhistory(id); };
const chart = (p, atlas) => { drawn.set(p.id, atlas); mkdirSync(mapDir(p), { recursive: true }); save(join(mapDir(p), 'atlas.json'), JSON.stringify(atlas)); p.atlas = { ...p.atlas, ...maps.count(atlas) }; };
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`, HOUR = 36e5;
// Brings the index of the app up to date, or makes it, and hands it to the film. All of it belongs to the app in the
// library; a film only borrows. What is certain not to have changed is not looked at again.
async function explore(p, signal) {
  let cam = await open(p, signal); if (shy(p, cam)) return shy(p, cam);
  if (p.brief.setup && !stages.get(p.id).ready) { await arm(p, cam); return { what: 'setup', view: cam.view }; }
  const app = p.kind === 'app' ? p : library.ensure(p.source, p.brief), film = app !== p, size = library.layoutOf(cam.view), first = await cam.look(), live = p.source.kind === 'url' && !/^(localhost|127\.|\[?::1|192\.168\.|10\.)/.test(new URL(p.source.value).hostname); p.home ??= first.url;
  p.app = { ...(p.app || {}), colors: await cam.colors().catch(() => null) }; const own = library.recall(app, size); let atlas = p.brief.remap ? null : own || (cam.native ? null : library.seed(app, size)), found = null;
  const known = !!atlas, age = Date.now() - (atlas?.at || 0), same = p.now ? p.now === atlas?.of : age < HOUR / 6;
  // A video never explores an app that is in the library. It starts from what is known, and what it comes across that is
  // new or different is written down while it is filmed. Only the app's own page looks at everything again.
  if (film && atlas?.screens.length && (atlas.full || atlas.screens.length > 2)) { if (!own) atlas.full = true; maps.meet(atlas, null, '', first); say(p, `Knows this app: ${many(atlas.screens.length, 'screen')}, ${many(app.know?.flows.length || 0, 'recipe')}${app.notes?.length ? `, ${many(app.notes.length, 'note')}` : ''}. ${same ? 'Starting from the index' : 'It may have changed since it was indexed. Starting from what is known'}`, 'know'); }
  else {
    atlas ||= library.drop(app, size); if (!known) atlas.of = p.now; drawn.set(p.id, atlas); mkdirSync(mapDir(p), { recursive: true }); const deep = !!p.brief.deep, check = known && !deep && atlas.screens.length > 2; let checked = 0;
    say(p, deep ? 'Exploring every control that was not tried yet' : !known ? 'A quick look around: the main pages and what is on them' : check ? (own ? 'Checking the index against the app' : 'Checking the index in a window of this shape') : 'Going on with the index where it stopped');
    const shoot = (s, jpg = cam.last) => { if (!jpg) return; library.picture(app, size, s.id, jpg); if (film) writeFileSync(join(mapDir(p), `${s.id}.jpg`), jpg); };
    found = await maps.explore(cam, { atlas, live, check, quick: !deep, signal,
      // Asked when the plain controls are used up: a program that draws itself, or a page that gives little away.
      scout: async ({ screen: at, look, atlas: a, picture }) => { note(p, `Asking the AI what else ${at.name} can do`); const r = await director.scout({ app: p.app, brief: p.brief, name: p.name, look, known: maps.index(a, 6000), tried: at.uses.filter((u) => u.done && !u.skip).map((u) => u.on).slice(0, 60).join(', '), picture: picture && (await sees('map')) ? picture : null, signal }).catch((e) => { signal.throwIfAborted(); console.error('scout:', e.message); return null; }); if (r && r.refs.length + r.keys.length) say(p, `The AI suggested ${many(r.refs.length + r.keys.length, 'thing')} to try on ${at.name}`, 'know'); return r; },
      reopen: async () => { say(p, 'That closed the program. Opening it again', 'bad'); await halt(p.id); cam = await open(p, signal); await enter(p, cam, await cam.look(), signal); return cam; }, enough: () => !!job?.enough,
      onTry: (s, u, n, left) => note(p, `Trying ${u.on} on ${s.name}, ${left} to go`, n / (n + left)), onCheck: (s, i, of) => { checked = i + 1; note(p, `Checking ${s.name}`, i / of); },
      onFind: (s, l, other, jpg, again) => { shoot(s, jpg || undefined); if (again) { /* only a better picture of it */ } else if (!check || !other) say(p, `${s.kind === 'page' ? s.name : `${s.name} (${s.kind})`}`, 'found'); else say(p, `${s.name} has changed`, 'found'); tell('atlas', { id: p.id, n: atlas.screens.length }); }, onSave: (a) => { library.keep(app, size, a); if (film) chart(p, a); } });
    // Next to nothing was found. Going on would make a film about nothing, so this is where it is said.
    if (!maps.alive(atlas, cam.native)) { if (cam.native && !p.front && !p.brief.vm) { p.still = true; library.drop(app, size); drawn.delete(p.id); return { what: 'front', why: 'still' }; } library.keep(app, size, { ...atlas, full: false }); throw Object.assign(new Error(`${p.name} opened, but nothing in it reacted: ${many(found.tried, 'control')} and ${many(found.asked, 'idea')} of the AI were tried${cam.native ? `, ${p.brief.vm ? 'in the virtual machine' : 'on the screen'} with a real mouse and keyboard` : ''}. No video is made of that. Set it up by hand first with "Set it up myself", so it starts on a screen with something on it, or say in the notes how it is used.`), { code: 'nothing' }); }
    const { screens, controls } = maps.count(atlas), stopped = !atlas.full ? '. The rest is for another time' : '';
    if (found.away) say(p, 'Most of the screens that were known could not be reached, so nothing was taken off the index. If the app was rebuilt, index it again from scratch', 'bad');
    say(p, check ? `Checked ${many(checked, 'screen')}: ${found.changed.length} changed, ${found.added.length} new, ${found.gone.length} gone${stopped}` : `Indexed ${many(screens, 'screen')} and ${many(controls, 'control')}${stopped}`, 'know');
    app.news = { at: Date.now(), changed: found.changed, added: check ? found.added : [], gone: found.gone.map((g) => g.name) };
  }
  p.brief.remap = p.brief.deep = false; if (atlas.full && found) atlas.of = p.now;
  if (!p.app.what) { const k = app.app?.what ? app.app : await director.readPages({ map: maps.view(atlas, [], 14000), brief: p.brief, name: p.name, signal }); p.app = { ...k, ui: p.source.kind === 'program' ? 'desktop' : 'web', colors: p.app.colors }; p.name = p.app.name; say(p, p.app.what, 'know'); }
  // What the screens are for and how the app is used are worked out at the same time.
  const named = label(p, atlas, signal); named.catch(() => {});
  // The recipes are worked out again only when some of them no longer hold, or when there is more to know than before.
  const docs = createHash('sha256').update(`${p.brief.docs}`).digest('hex').slice(0, 12), now = library.current(app.know, atlas);
  if (now.know && (!found || (now.all && !found.added.length)) && (!links(p.brief.docs).length || app.know.of === docs)) { p.know = structuredClone(now.know); }
  else { await learn(p, atlas, signal); p.know.of = links(p.brief.docs).length ? docs : app.know?.of; const names = new Set(p.know.flows.map((f) => f.name.toLowerCase())); p.know.flows.push(...(now.know?.flows || []).filter((f) => f.filmed && !names.has(f.name.toLowerCase()))); }
  await named; if (film) { app.app = structuredClone(p.app); app.name = p.name; app.know = structuredClone(p.know); if (app.state === 'draft') { app.state = 'done'; app.stage = 'explore'; } } app.code = p.now; app.indexed = Date.now(); app.layouts = { ...app.layouts, [size]: atlas.screens.length }; Projects.save(app);
  library.keep(app, size, atlas); p.know = { ...p.know, notes: app.notes || [] }; if (film) library.lend(app, size, p); chart(p, atlas);
}
// A few words on what every screen is for, so the right one can be picked from the index alone. Only new screens need any.
async function label(p, atlas, signal) {
  const todo = atlas.screens.filter((s) => !s.what); const parts = []; for (let i = 0; i < todo.length;) { const part = []; let size = 0; while (i < todo.length && part.length < 40 && size < 11000) { const t = maps.details(atlas, [todo[i].id], 1600); part.push([todo[i], t]); size += t.length; i++; } parts.push(part); }
  if (parts.length) note(p, 'Writing down what each screen is for'); for (let i = 0; i < parts.length; i += 4) await Promise.all(parts.slice(i, i + 4).map(async (part) => {
    const got = await director.purposes({ app: p.app, text: part.map((x) => x[1]).join('\n'), ids: part.map((x) => x[0].id), signal }).catch((e) => { signal.throwIfAborted(); console.error('purposes:', e.message); return {}; }); for (const [s] of part) if (got[s.id]) s.what = got[s.id];
  }));
}
// The site map as a person reads it. A film shows that of its app.
export function sitemap(p) { const app = p.kind === 'app' ? p : library.find(p.source) || p, a = atlasOf(p); return a ? library.written(app, a) : ''; }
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
const ROOM = 30000;
async function plan(p, signal) {
  const drew = pictures(p.id, p.brief), images = drew.length && (await sees()) ? drew : [], given = texts(p.id, p.brief.files);
  if (drew.length && !images.length) say(p, 'The AI that plans cannot look at pictures, so it goes by the words of your instructions', 'know');
  // A small app is read whole. Of a big one the AI reads one line per screen, picks what this film needs, and gets that in full.
  // The pages the person picked are always among them. One is found by its name when the index was made anew since.
  const atlas = atlasOf(p), all = atlas?.screens || []; for (const s of p.brief.outline || []) if (s.page) { const t = all.find((x) => x.id === s.page.id && (!s.page.name || x.name === s.page.name)) || all.find((x) => x.name === s.page.name); if (t) s.page = { id: t.id, name: t.name }; else delete s.page; }
  for (const s of p.brief.outline || []) for (const m of s.moves || []) if (m.at && !all.some((x) => x.id === m.at && (!m.on || useOn(x, m.on)))) { const t = m.on && all.find((x) => useOn(x, m.on)); if (t) m.at = t.id; else delete m.at; }
  let ids = []; if (atlas && !maps.write(atlas, ROOM)) { say(p, 'Picking the screens this video needs'); ids = await director.choose({ app: p.app, brief: p.brief, given, know: p.know, index: maps.index(atlas, 40000, true), ids: atlas.screens.map((s) => s.id), signal }); ids = [...new Set([...(p.brief.outline || []).flatMap((s) => [s.page?.id, ...(s.moves || []).map((m) => m.at)]).filter((x) => x && all.some((s) => s.id === x)), ...ids])]; }
  const map = maps.view(atlas, ids, Math.max(ROOM, ids.length * 700)); await dream(p, map, all.map((s) => s.id), given, signal); say(p, 'Turning the idea into scenes'); const ask = { app: p.app, brief: p.brief, atlas, map, know: p.know, idea: p.idea, images, given, signal }; let r = await director.plan(ask);
  // The first idea is read once more the way a viewer would, and written again without what would lose them.
  if (r.scenes.length > 1) { note(p, 'Reading the storyboard as a viewer would'); r = await director.plan({ ...ask, draft: r }).catch((e) => { signal.throwIfAborted(); console.error('second draft:', e.message); return r; }); }
  p.tale = r.tale; if (r.tale.want) say(p, `The story: ${r.tale.want}`, 'know');
  p.app.name = r.name; p.app.tagline = r.tagline; if (!p.named) p.name = r.name; p.scenes = r.scenes.map((s) => ({ id: uid(), ...s })); p.flips = []; p.script = null; greet(p, r.question); say(p, `${p.scenes.length} scenes: ${p.scenes.map((s) => s.title).join(', ')}`, 'know');
  if (p.brief.ask) return { what: 'plan' };
}

// Several ideas for the film, and a viewer who is hard to please to pick one. The person can pick another at the storyboard,
// or ask for new ones. Without an idea the film is still made, only plainer.
async function dream(p, map, ids, given, signal) {
  const old = p.ideas; if (old?.keep && old.list[old.pick]) { old.keep = false; p.idea = old.list[old.pick]; say(p, `Telling it as "${p.idea.title}"`, 'know'); return; }
  say(p, 'Looking for the film in it'); const ask = { app: p.app, brief: p.brief, map, know: p.know, given, ids, signal };
  try {
    const { notice, ideas } = await muse.pitch({ ...ask, past: old?.past || [] }); say(p, `${ideas.length} ideas. Asking a viewer who is hard to please`); const r = await muse.judge({ ...ask, ideas }).catch((e) => { signal.throwIfAborted(); console.error('judge:', e.message); return { ideas, pick: 0 }; });
    p.ideas = { notice, list: r.ideas, pick: r.pick, past: [...(old?.past || []), ...ideas.map(({ title, hook }) => ({ title, hook }))].slice(-15) }; p.idea = r.ideas[r.pick]; say(p, `The idea: ${p.idea.title}. ${p.idea.question}`, 'know');
  } catch (e) { signal.throwIfAborted(); console.error('pitch:', e.message); p.idea = null; p.ideas = old ? { ...old, keep: false } : null; say(p, 'No idea came of it, so the film tells it straight', 'bad'); }
}
// The person's choice among the ideas, for the storyboard that is about to be written. n: which one, or 'new' for others.
export function choose(id, n) { const p = Projects.get(id), x = p.ideas; if (!x) return; if (n === 'new') x.keep = false; else if (x.list[n]) { x.pick = +n; x.keep = true; } else throw Object.assign(new Error('There is no such idea.'), { status: 400 }); }

// ---------- Film ----------
async function shoot(p, signal) {
  const cam = await open(p, signal); if (shy(p, cam)) return shy(p, cam);
  // The app the person set up has been closed since. It opens again and waits for them, so nothing is filmed signed out.
  if (p.brief.setup && !stages.get(p.id).ready) { await arm(p, cam); say(p, 'The app was closed since you set it up. Set it up again, then carry on', 'know'); return { what: 'setup', view: cam.view }; }
  if (p.scenes.every((s) => !s.take)) { await cam.go(p.home || '/'); await enter(p, cam, await cam.look(), signal); }
  // Films a scene, and films it again another way when it did not work. The program may have closed: then it opens again.
  let spare = 3; const one = async (s, next) => {
    for (let go = 0; go < 2; go++) {
      const c = await alive(p, signal); if (go) { say(p, `${s.title}: trying it another way`, 'fix'); await c.go(p.home || '/').catch(() => {}); }
      try { await film(p, c, s, next, signal, '', go ? s.tries : ''); } catch (e) { signal.throwIfAborted(); if (!(await c.ended?.().catch(() => true))) throw e; s.take = null; s.stuck = 'The program closed.'; }
      Projects.save(p); if (!s.stuck) { if (await inspect(p, s, next, spare > 0, signal)) spare--; return; }
    }
  };
  for (const [i, s] of p.scenes.entries()) { if ((s.take && !s.stale && !s.stuck) || s.off) continue; await one(s, p.scenes[i + 1]); }
  // What could not be filmed makes room for something that can. A scene that did not work is never in the film.
  for (let round = 0; round < 2; round++) {
    const bad = p.scenes.filter((s) => s.stuck && !s.off); if (!bad.length) break; say(p, `${many(bad.length, 'scene')} did not work. Planning something else in ${bad.length === 1 ? 'its' : 'their'} place`, 'fix'); const atlas = atlasOf(p), ids = new Set((atlas?.screens || []).map((x) => x.id));
    const r = await director.replan({ app: p.app, brief: p.brief, map: maps.view(atlas, bad.map((s) => s.at).filter(Boolean), ROOM), know: p.know, tale: p.tale, scenes: p.scenes.filter((s) => s.take && !s.stuck), failed: bad, signal }).catch((e) => { signal.throwIfAborted(); console.error('replan:', e.message); return { scenes: [] }; }); if (!r.scenes.length) break;
    for (const n of r.scenes) { const i = p.scenes.indexOf(bad[n.for]); if (i < 0 || p.scenes.some((s) => s.title.toLowerCase() === n.title.toLowerCase() || (n.moves.length && JSON.stringify(s.moves) === JSON.stringify(n.moves)))) continue; const { for: _, ...x } = n; if (atlas) x.moves = rehearse(atlas, x).moves; p.scenes[i] = { id: uid(), ...x, at: ids.has(x.at) ? x.at : '' }; await one(p.scenes[i], p.scenes[i + 1]); }
  }
  await putBack(p, signal);
  const out = p.scenes.filter((s) => !s.off && (s.stuck || !s.take)), good = p.scenes.filter((s) => s.take && !s.stuck && !s.off);
  if (!good.length) { p.scenes.forEach((s) => { s.take = null; }); Projects.save(p); throw Object.assign(new Error(`None of the scenes worked, also not a second time and not with other scenes in their place, so no video was made. The last one: ${out.at(-1)?.title || ''}: ${out.at(-1)?.stuck || 'nothing happened'} A note about how the app is used helps most, or "Set it up myself" to start it on the right screen.`), { code: 'nothing' }); }
  if (out.length) { p.scenes = p.scenes.filter((s) => !out.includes(s)); say(p, `Left out of the film because ${out.length === 1 ? 'it' : 'they'} did not work: ${out.map((s) => s.title).join(', ')}`, 'bad'); }
}
// Looks over a scene as an editor would, right after it was recorded: the app still stands where the scene left it, so a
// second take fits between the scenes around it. Later the app would have moved on, and the film would jump back in time.
// When the second take is no better than none, the first one stays. True when it was recorded again.
async function inspect(p, s, next, may, signal) {
  if (s.reviewed === s.take.id || s.exact) return false; const i = p.scenes.indexOf(s), see = await sees().catch(() => false); let picture = null; if (see) try { picture = { type: 'image/jpeg', data: readFileSync(join(dirOf(p.id), 'take', s.take.id, `${s.take.frames.length - 1}.jpg`)).toString('base64') }; } catch {}
  note(p, `Looking over ${s.title}`); const r = await director.review({ app: p.app, tale: p.tale, scene: s, before: p.scenes.slice(0, i).filter((x) => x.take && !x.stuck && !x.off), picture, signal }).catch((e) => { signal.throwIfAborted(); console.error('review:', e.message); return { good: true }; }); s.reviewed = s.take.id; if (r.good || !may) return false;
  const old = { ...s }; say(p, `${s.title}: ${r.wrong} Recording it again`, 'fix'); const cam = await alive(p, signal);
  try { await film(p, cam, s, next, signal, '', '', `A viewer found fault with the first take: ${r.wrong} Do it like this: ${r.do}`); } catch (e) { Object.assign(s, old); signal.throwIfAborted(); console.error('second take:', e.message); }
  if (!s.take || s.stuck) { Object.assign(s, old); say(p, `${s.title}: keeping the first take`, 'know'); } s.reviewed = s.take.id; Projects.save(p); return true;
}
// The person's own settings are not the film's to change. Every switch that ended up another way than it was is put back.
const flip = (p, look, x, r) => { if (!r.turned || !x || !/^(program|url)$/.test(p.source.kind)) return; // code runs in a room of its own, where nothing is anybody's
  const a = atlasOf(p), at = (a && maps.locate(a, look)?.id) || '', f = (p.flips ||= []).find((k) => k.on === maps.keyOf(x) && k.at === at); if (f) f.now = r.turned; else p.flips.push({ at, on: maps.keyOf(x), was: r.turned === 'on' ? 'off' : 'on', now: r.turned }); };
async function putBack(p, signal) {
  const todo = (p.flips || []).filter((f) => f.was !== f.now); if (!todo.length) return; note(p, 'Putting the settings back'); const cam = await alive(p, signal).catch(() => null), lost = []; if (!cam) return; cam.quick = true;
  try { for (const f of todo) { signal.throwIfAborted(); try { await reach(p, cam, { at: f.at }); cam.quick = true; const x = find((await cam.look()).items, f.on); if (!x?.ref || !x.sw) throw new Error('not there'); if (x.sw !== f.was) await cam.step({ do: 'click', ref: x.ref, name: x.name, role: x.role }); f.now = f.was; } catch (e) { signal.throwIfAborted(); console.error('put back:', e.message); lost.push(f); } } } finally { cam.quick = false; }
  if (todo.length > lost.length) say(p, `Put ${many(todo.length - lost.length, 'setting')} back the way ${todo.length - lost.length === 1 ? 'it was' : 'they were'}`, 'know'); for (const f of lost) say(p, `${f.on} was turned ${f.now} for the video and could not be put back. Turn it ${f.was} in the app if you want it as before`, 'bad'); p.flips = [];
}
// The app, opened again if it closed.
async function alive(p, signal) { const c = stages.get(p.id)?.camera; if (c && !(await c.ended?.().catch(() => true))) return c; await halt(p.id); const n = await open(p, signal); await enter(p, n, await n.look(), signal); return n; }
// Goes to where a scene starts by the shortest way on the map, before the recorder runs.
async function reach(p, cam, scene) {
  const atlas = atlasOf(p); cam.quick = true;
  try {
    let l = await cam.look(); const goal = atlas?.screens.find((s) => s.id === scene.at), there = () => goal && sameScreen(l, goal); if (!goal && scene.path && !cam.native) { await cam.go(scene.path); return; } if (!goal || there()) return;
    if (l.popup && goal.kind === 'page') { await cam.step({ do: 'press', key: 'Escape' }); l = await cam.look(); if (there()) return; }
    for (let i = 0; i < 6 && !there(); i++) {
      const here = maps.locate(atlas, l), way = here && maps.route(atlas, here.id, goal.id), e = way?.[0], key = e && (e.how === 'escape' ? 'Escape' : /^key "(.+)"$/.exec(e.on)?.[1]), x = e && !key && find(l.items, e.on); if (!e || (!x && !key)) break;
      const r = await cam.step(key ? { do: 'press', key } : { do: 'click', ref: x.ref, name: x.name, role: x.role }); l = await cam.look(); if (r.error) break;
    }
    if (!there() && goal.kind === 'page') { if (cam.native) await cam.go(); else if (goal.url) await cam.go(goal.url); }
  } finally { cam.quick = false; }
}
// What the writer is told about a step.
const noted = ({ n, do: d, label, name, typed, shown, turned, flags, drawn, gone, waited, met, for: want }) => ({ n, do: d, label, name, typed, shown, ...((drawn || gone > 2) && !shown?.length ? { drawn: true } : {}), ...(waited > 1500 ? { waited: Math.round(waited / 1000) } : {}), ...(met ? { met, for: want } : {}), ...(turned ? { turned } : {}), ...(flags ? { flags } : {}) });
const named = (m) => `${m.do}|${m.on || m.name || m.key || m.for || ''}|${m.text || m.by || ''}`;
// Whether a step did anything a viewer could see.
const vain = (r) => !r.error && /^(click|double|right|press|choose)$/.test(r.do) && r.from === r.to && !r.shown.length && !r.result && !r.popup && !r.shut && !r.moved && !r.turned && !r.drawn;
// The part of the index that matters where the app is now: this screen, where it leads, and where the scene belongs.
const around = (p, look, scene) => { const a = atlasOf(p); return a ? maps.view(a, [maps.locate(a, look)?.id, scene.at].filter(Boolean), 7000) : ''; };
// Where the things are that the scene still needs, and which presses lead there from this screen.
const guideTo = (p, look, scene, rest = []) => { const a = atlasOf(p), here = a && maps.locate(a, look); return here ? directions(a, here, [...new Set(rest.map((m) => m.on).filter(Boolean))].slice(0, 3)) : ''; };
const finds = new Map(); // project id -> what the scene that is being filmed came across
const PUSH = ['Take another way to the same goal: the menu bar, a keyboard shortcut this program is known for, a double click, or a right click on the thing itself.', 'The buttons without words now say what they are, as far as they tell. Read the screen again from the top and name to yourself what each part is for. Then use a part you have not touched yet, by its number or by x and y.', 'Last try: show the nearest thing to the goal that does work here, from a clean screen, and finish on it.'];
// The AI at the controls, for what the storyboard could not foresee. It is told what it has tried, can't try the same
// thing on the same screen twice, and what turned out to lead nowhere is left out of the film.
async function improvise(p, cam, scene, { signal, map, turns = TURNS, next, rest = [], wish = '', asked = '', noted = true, quiet, count = () => 0, talk = [], tried = new Set() }) {
  const been = new Map(), spared = !quiet && spares(p, asked); let idle = 0, pushed = 0; const see = await sees('drive').catch(() => false);
  for (let turn = 0; turn < turns; turn++) {
    const look = await cam.look(), a = await director.operate({ app: p.app || { name: p.name, what: '' }, scene, next, brief: p.brief, know: p.know, map: map ?? around(p, look, scene), look, talk, left: turns - turn, note: wish, noted, rest, way: guideTo(p, look, scene, rest), picture: see ? cam.picture?.() : null, signal });
    for (const c of a.cut) { const s = cam.take?.steps.find((x) => x.n === c); if (s && !s.planned) s.keep = false; }
    if (!quiet && a.ahead.length) note(p, `Next: ${a.ahead.slice(0, 3).join(', then ')}`); const did = []; let failed = false, useful = false, seen = look;
    for (const s of a.steps) {
      const x = look.items.find((i) => i.ref === s.ref), key = `${cam.lastStep?.to || ''}|${named({ ...s, on: x?.name || (s.x ? `${s.x >> 4},${s.y >> 4}` : '') })}`; if (tried.has(key) && s.do !== 'scroll' && s.do !== 'wait') { did.push(`${s.do} "${x?.name || s.key || ''}" was already tried on this very screen and led nowhere. Take another way.`); failed = true; break; } tried.add(key);
      if (spared && ((x && s.do !== 'type' && s.do !== 'show' && maps.RUIN.test(x.name)) || /Delete$/.test(s.key || ''))) { did.push(`"${x?.name || s.key}" takes away something that is in the app. This film never does that. Take another way.`); failed = true; break; }
      const r = await cam.step({ ...s, name: x?.name, role: x?.role }); r.n = count(); if (!quiet) flip(p, look, x, r); if (vain(r)) { r.keep = false; if (x) learnt(p, look, x, 'does nothing'); } else if (!r.error) useful = true; if (!r.error && (r.from !== r.to || r.popup)) seen = await saw(p, cam, seen, x ? maps.keyOf(x) : s.do === 'press' ? `key "${s.key}"` : '', s);
      // Back where it was before: what lies in between was a detour, not a demonstration.
      if (been.has(r.to) && !s.planned) { for (const k of cam.take?.steps.slice(been.get(r.to)) || []) if (!k.planned) k.keep = false; } else if (cam.take) been.set(r.from, cam.take.steps.length - 1);
      if (!r.error && r.keep && s.label && !quiet) say(p, s.label, 'act'); did.push(`${r.n || ''}. ${s.do} ${r.name ? `"${r.name}"` : ''} ${r.error ? `FAILED: ${r.error}` : vain(r) ? 'did nothing at all' : `ok${r.shown.length ? `; now on screen: ${r.shown.slice(0, 8).map((w) => `"${w}"`).join(', ')}` : '; nothing new on screen'}${r.turned ? `; it is now ${r.turned.toUpperCase()}` : ''}`}`); if (r.error) { failed = true; break; }
    }
    // Done before anything was done: the result was there from an earlier take. The viewer has seen nothing of it yet.
    const empty = a.done && !failed && !quiet && cam.take && !cam.take.steps.some((k) => k.keep), again = empty && !idle; if (again) did.push('Nothing has been done on camera in this take yet, so the viewer sees nothing happen. Carry the scene out now, also when the screen already shows its result from before.');
    if (a.done && !failed && !again) return ''; idle = useful ? 0 : idle + 1;
    // Giving up is the last thing to do, not the first: it is sent back with other ways to try, a few times.
    if ((a.stuck && !a.steps.length) || idle > 2) { if (pushed > 2) return a.stuck || 'Nothing it tried changed the screen.'; pushed++; idle = 0; did.push(`That did not get anywhere${a.stuck ? ` (you said: ${a.stuck})` : ''}, but do not give up. ${PUSH[pushed - 1]}`); if (pushed === 2) { await cam.step({ do: 'press', key: 'Escape', keep: false }); await cam.names?.(await cam.look()); } }
    talk.push({ role: 'assistant', content: JSON.stringify({ ahead: a.ahead, steps: a.steps.map(({ do: d, ref, text, label }) => ({ do: d, ref: ref || undefined, text, label })) }) }, { role: 'user', content: `What happened:\n${did.join('\n') || 'nothing'}` }); if (talk.length > 12) talk.splice(0, 2);
  }
  return 'The goal was not reached in time.';
}
// Whether this film keeps its hands off what deletes. It does, unless its maker asks to see that.
const spares = (p, wish = '') => !maps.RUIN.test([p.brief.story, p.brief.must, p.brief.context, wish, ...(p.brief.outline || []).map((x) => x.text)].join(' '));
// A step led to something. Whether the map knew that or not, it does now, and so will the library when the scene is done.
async function saw(p, cam, was, on, step) {
  const a = atlasOf(p), now = await cam.look(); if (!a || !on || !/^(click|double|right|press)$/.test(step.do) || /"(Enter|Escape|Tab)"$/.test(on)) return now;
  const [s, fresh] = maps.meet(a, was, on, now), jpg = fresh ? await cam.picture?.() : null; if (fresh) { if (jpg) { mkdirSync(mapDir(p), { recursive: true }); writeFileSync(join(mapDir(p), `${s.id}.jpg`), jpg); } say(p, `New on the map: ${s.name}`, 'found'); } finds.get(p.id)?.push({ was, on, now, jpg }); return now;
}
// What filming taught about the app is written on the map, so it is not found out twice.
function learnt(p, look, x, what) { const a = atlasOf(p); if (!a) return; const s = maps.locate(a, look); maps.lesson(a, `${x.role} "${x.name}"${s ? ` on ${s.id}` : ''} ${what}`); if (s && what === 'does nothing' && !a.dead.some((d) => d.at === s.id && d.on === maps.keyOf(x))) a.dead.push({ at: s.id, on: maps.keyOf(x) }); }
const tried = (steps) => steps.map((k) => `${k.do} ${k.name || k.keys?.at(-1)?.[1] || ''}${k.error ? ` (${k.error})` : k.keep ? '' : ' (nothing)'}`).slice(-16).join(', ');
// The next control is not on this screen, but the index knows where it is. The way there is taken on camera, like somebody
// who knows the app would, and no AI has to be asked for it.
async function lead(p, cam, m, look, count) {
  const a = atlasOf(p), here = a && maps.locate(a, look), goal = here && m.at !== here.id && a.screens.find((s) => s.id === m.at), way = goal && useOn(goal, m.on) ? maps.route(a, here.id, goal.id) : here && wayTo(a, here, m.on)?.way; if (!way?.length || way.length > 4) return null; let l = look;
  for (const s of presses(way)) { const x = s.on && find(l.items, s.on, 0.75); if (s.on && (!x?.ref || !maps.safe(x, false, maps.locate(a, l)))) return null; const r = await cam.step({ ...s, ref: x?.ref, name: x?.name, role: x?.role, planned: true }); r.n = count(); if (r.error || vain(r)) { r.keep = false; return null; } if (s.label) say(p, s.label, 'act'); l = await cam.look(); } return l;
}
// wish: what the person said about the last take. before: what went wrong the first time. advice: what the reviewer says.
async function film(p, cam, scene, next, signal, wish = '', before = '', advice = '') {
  say(p, scene.title, 'scene'); const id = uid(), dir = join(dirOf(p.id), 'take', id); let stuck = '', n = 0, off = false, ended, told; const count = () => ++n, moves = wish || ((before || advice) && !scene.exact) ? [] : scene.moves || [], atlas = atlasOf(p); cam.errors = [];
  const spared = spares(p, wish); finds.set(p.id, []); await reach(p, cam, scene); cam.begin(dir); cam.rest(true);
  try {
    let i = 0;
    for (; i < moves.length && !off; i++) {
      signal.throwIfAborted(); const m = moves[i]; let l = await cam.look(), x = null;
      // The storyboard says what to use in words. It is looked up on the screen as it is now, and given a moment to appear.
      if (m.on) { for (let k = 0; k < 6 && !(x = find(l.items, m.on)); k++) { if (k === 2) { const c = await lead(p, cam, m, l, count); if (c) { l = c; continue; } } await cam.settle(600, 300); l = await cam.look(); } if (!x) { off = true; maps.lesson(atlas || { lessons: [] }, `${m.on} was not there in "${scene.title}"`); break; } if ((!x.ref && m.do !== 'show') || (spared && !m.mine && !/^(type|show)$/.test(m.do) && maps.RUIN.test(x.name))) { off = true; break; } } if (spared && !m.mine && /Delete$/.test(m.key || '')) continue;
      // Words can't be brought up by a number. If they are in sight, the camera goes there by itself.
      if (m.do === 'show' && !x?.ref) { const r = await cam.step({ do: 'wait', seconds: 1, label: m.label, planned: true }); r.n = count(); r.do = 'show'; r.name = x?.name; r.rect = x?.rect && !x.off ? x.rect.map(Math.round) : undefined; if (!r.rect) r.keep = false; continue; }
      // A switch that already stands as it should is shown, not pressed: pressing it would do the opposite of what is said.
      if (m.to && x?.sw === m.to) { const r = await cam.step({ do: 'show', ref: x.ref, name: x.name, role: x.role, label: m.label, planned: true }); r.n = count(); if (r.error) { off = true; break; } continue; }
      const r = await cam.step({ ...m, ref: x?.ref, name: x?.name, role: x?.role, planned: true }); r.n = count(); flip(p, l, x, r);
      if (r.error) { off = true; break; } if (vain(r)) { r.keep = false; if (x) learnt(p, l, x, 'does nothing'); if (m.do !== 'press' && !m.mine) { off = true; i++; break; } } else if (m.label) say(p, m.label, 'act'); if (r.from !== r.to || r.popup) await saw(p, cam, l, x ? maps.keyOf(x) : m.do === 'press' ? `key "${m.key}"` : '', m);
    }
    // Everything went as written when the words the scene ends on are there. Only otherwise is the AI asked to look.
    const l = await cam.look(), want = (scene.end || '').toLowerCase().trim(), all = !off && moves.length && (!want || wordsOf(l).some((w) => w.toLowerCase().includes(want) || (want.length > 12 && w.length > 5 && want.includes(w.toLowerCase()))));
    ended = !!all; if (!ended) stuck = await improvise(p, cam, scene, { signal, next, rest: off ? moves.slice(i) : [], asked: wish, wish: wish || advice || (before && `This is the second take. The first one failed: ${scene.stuck} Tried then: ${before}. Do it another way.`), noted: !!wish, count });
    cam.rest(false); await cam.settle(1200); scene.colors = await cam.colors().catch(() => null);
  } finally { scene.take = null; const t = cam.end(); told = t?.steps || []; if (t) { if (t.steps.some((s) => s.keep) || !stuck) scene.take = { id, ...t }; scene.steps = t.steps.filter((s) => s.keep).map(noted); } }
  scene.stale = false; scene.stuck = stuck; scene.errors = cam.errors.slice(0, 3); 
  // A take in which nothing was done is not a scene, whatever the AI thought of it.
  if (!stuck && !scene.steps?.length) { stuck = scene.stuck = 'Nothing happened on screen.'; scene.take = null; }
  p.filmed = [...(p.filmed || []), { title: scene.title, goal: scene.goal, at: scene.at, stuck, did: (told || []).map((k) => `  ${k.do} ${k.name ? `"${k.name}"` : k.keys?.at(-1)?.[1] || ''}${k.error ? ` failed: ${k.error}` : k.shown?.length ? ` -> ${k.shown.slice(0, 5).map((x) => `"${x}"`).join(', ')}` : k.keep ? '' : ' -> nothing'}`).slice(0, 14).join('\n') }].slice(-16);
  scene.tries = stuck ? tried(told || []) : ''; if (stuck) say(p, `${scene.title}: ${stuck}`, 'bad'); if (atlas) { chart(p, atlas); library.met(p, library.layoutOf(cam.view), finds.get(p.id) || []); finds.delete(p.id); library.teach(p, library.layoutOf(cam.view), atlas); if (ended && !stuck) library.proven(p, scene); }
}

// Footage no scene uses any more.
function sweep(p) { const dir = join(dirOf(p.id), 'take'), keep = new Set(p.scenes.map((s) => s.take?.id)); if (existsSync(dir)) for (const d of readdirSync(dir)) if (!keep.has(d)) rmSync(join(dir, d), { recursive: true, force: true }); }

// ---------- Write ----------
const shot = (p) => p.scenes.filter((s) => s.take);
// The backdrop takes the app's own colour. One screen may show none of it, so every screen that was filmed is asked.
function tint(p) { const all = [p.app.colors, ...p.scenes.map((s) => s.colors)].filter(Boolean), bold = all.map((c) => c.accent).filter(Boolean), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 60, best = bold.map((c) => [c, bold.filter((x) => near(x, c)).length]).sort((a, b) => b[1] - a[1])[0]; p.app.colors = { ground: all.at(-1)?.ground || null, accent: best?.[0] || null }; }
async function write(p, signal) {
  p.scenes = shot(p); sweep(p); tint(p); say(p, 'Writing the narration from the footage'); const learnt = jot(p, signal), script = await director.write({ app: p.app, brief: p.brief, know: p.know, tale: p.tale, idea: p.idea, scenes: p.scenes, signal }); await learnt;
  await sharpen(p, script, signal); say(p, 'Checking every line against the footage'); await proof(p, script, p.scenes, signal); p.script = script; p.fitted = false; p.cut = false; p.seen = false; p.watch = null;
}
// The words are read aloud to somebody with their thumb on the next video, and the lines that lose them are written again.
async function sharpen(p, script, signal) {
  note(p, 'Reading it aloud and cutting what is dull'); const known = director.knownOf({ app: p.app, brief: p.brief, know: p.know, scenes: p.scenes }), r = await muse.table({ app: p.app, brief: p.brief, tale: p.tale, idea: p.idea, scenes: p.scenes, script, known, signal }).catch((e) => { signal.throwIfAborted(); console.error('table:', e.message); return null; });
  if (r) { if (r.open) script.open.say = script.open.others[r.open - 1]; let n = r.open ? 1 : 0; for (const l of r.lines) { if (l.line === 'open' && r.open) continue; muse.lineAt(script, l.line).say = l.say; n++; } if (n) say(p, `Made ${many(n, 'line')} livelier`, 'fix'); } delete script.open.others;
  // Large words that are no longer said have lost their reason.
  tidy(script);
}
const tidy = (script) => { const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); for (const s of script.scenes) for (const b of s.beats) if (b.pop && !plain(b.say).includes(plain(b.pop))) delete b.pop; };
// The finished cut is watched the way a stranger would. What loses them is mended, and it is watched again; a change that
// does not make it better is taken back. Done once for a script, so nothing the person changes later is touched.
async function premiere(p, signal) {
  if (p.seen !== false) return; const known = director.knownOf({ app: p.app, brief: p.brief, know: p.know, scenes: p.scenes }), eyes = await sees('muse', true).catch(() => false); let best = null; const marks = [];
  for (let round = 0; round < 3; round++) {
    note(p, round ? 'Watching it again' : 'Watching the cut as a stranger would'); const tl = timeline(p), times = eyes ? muse.glimpses(tl) : [], pictures = eyes ? await stills(p, times, env).catch((e) => { signal.throwIfAborted(); console.error('stills:', e.message); return []; }) : [];
    const r = await muse.watch({ app: p.app, brief: p.brief, idea: p.idea, script: p.script, scenes: p.scenes, known, text: muse.cutText(p, tl), secs: Math.round(tl.dur / 1000), pictures, times, signal }).catch((e) => { signal.throwIfAborted(); console.error('watch:', e.message); return null; }); if (!r) break; marks.push(r.score);
    if (best && r.score < best.r.score) { p.script = best.script; await speak(p, signal); p.stage = 'check'; say(p, 'The changes did not make it better, so they are taken back', 'know'); break; }
    say(p, `Watched as a stranger: ${r.score} of 10. ${r.verdict}`, 'know'); best = { r, script: structuredClone(p.script) }; if (!r.fixes.length || round === 2 || r.score >= 8.5) break;
    for (const f of r.fixes) { const l = muse.lineAt(p.script, f.line); if (!l) continue; l.say = f.cut ? '' : f.say; l.voice = null; if (f.cut) delete l.pop; say(p, f.cut ? `Lets the picture speak: ${f.why}` : `Said better: ${f.why}`, 'fix'); }
    tidy(p.script); await proof(p, p.script, p.scenes, signal); await speak(p, signal);
  }
  if (best) p.watch = { marks: best.r.marks, score: best.r.score, curve: best.r.curve, verdict: best.r.verdict, rounds: marks, saw: eyes }; p.seen = true; Projects.save(p);
}
// Adds what this film found out to the written site map of the app, once, while the narration is being written.
async function jot(p, signal) {
  const app = library.find(p.source), atlas = atlasOf(p), size = library.layoutOf(viewportOf(p.brief)); if (!app || !atlas || !p.filmed?.length) return; const scenes = p.filmed, fresh = atlas.screens.filter((s) => !s.what).slice(0, 30).map((s) => s.id);
  try {
    const got = await director.jot({ app: p.app, map: maps.view(atlas, [...fresh, ...scenes.map((s) => s.at).filter(Boolean)], 9000), notes: app.notes, fresh, scenes, signal }); p.filmed = []; library.noted(app, got, p.id); const own = library.recall(app, size);
    for (const [id, what] of Object.entries(got.screens)) { const s = atlas.screens.find((x) => x.id === id), t = s && own?.screens.find((x) => !x.what && x.name === s.name && x.kind === s.kind && x.url === s.url); if (s) s.what = what; if (t) t.what = what; }
    if (own) library.keep(app, size, own); chart(p, atlas); p.know = { ...p.know, notes: app.notes }; Projects.save(app); if (got.notes.length) say(p, `Added to the site map: ${got.notes.join(' ')}`, 'know');
  } catch (e) { signal.throwIfAborted(); console.error('jot:', e.message); }
}
async function proof(p, script, scenes, signal) { const known = director.knownOf({ app: p.app, brief: p.brief, know: p.know, scenes }), { fixes } = await director.proof({ app: p.app, tale: p.tale, scenes, script, signal }).catch((e) => { signal.throwIfAborted(); console.error('proof:', e.message); return { fixes: [] }; }); for (const f of fixes) { const b = script.scenes[f.at[0]].beats[f.at[1]], s = scenes[f.at[0]]; if (director.unfair(f.say, { scene: s, steps: b.steps }, known)) continue; b.say = f.say; say(p, `Corrected a line: ${f.wrong}`, 'fix'); } }

// ---------- Voice ----------
const VOICED = (style) => STYLES[style]?.act || '';
const lines = (p) => [p.script.open, ...p.script.scenes.flatMap((s) => s.beats), p.script.close].filter((l) => l?.say);
export async function speak(p, signal) {
  if (!(await voice.status()).ready) throw Object.assign(new Error('The narrator is not set up yet.'), { code: 'no_voice' });
  const dir = join(dirOf(p.id), 'voice'); say(p, 'Recording the narrator'); await record(p, dir, signal);
  // Two reasons to say less: the film runs far past what was asked for, or a line goes on while its picture has long
  // stopped. Saying more, only to fill the time, is never a reason.
  for (let tries = 0; tries < 2 && !p.fitted; tries++) {
    const tl = timeline(p), over = tl.dur / 1000 / p.brief.length, n = (t) => t.split(/\s+/).filter(Boolean).length, most = {}; const cap = (id, line, part) => { const k = n(line.say), to = Math.max(6, Math.round(k * part)); if (line.say && k - to >= 3) most[id] = Math.min(most[id] || 1e3, to); };
    if (over > 1.25) { p.script.scenes.forEach((s, i) => s.beats.forEach((b, k) => cap(`${i + 1}.${k + 1}`, b, 1.05 / over))); }
    p.script.scenes.forEach((s, i) => { const g = tl.segs.find((x) => x.id === p.scenes[i]?.id); if (g) s.beats.forEach((b, k) => { const said = b.voice?.dur || 0, still = stood(g, g.beats[k]); if (said && still > 3500) cap(`${i + 1}.${k + 1}`, b, Math.max(0.45, (said - still + 1800) / said)); }); });
    if (!Object.keys(most).length) break; note(p, 'Making the words fit the picture'); const { lines: change } = await director.refit({ app: p.app, scenes: p.scenes, script: p.script, brief: p.brief, most, signal }).catch((e) => { signal.throwIfAborted(); console.error('refit:', e.message); return { lines: [] }; }); if (!change.length) break;
    for (const { line, say: words } of change) { const [i, k] = line.split('.').map((x) => x - 1), l = p.script.scenes[i]?.beats[k]; if (l && n(words) < n(l.say)) l.say = words; } await record(p, dir, signal);
  }
  p.fitted = true; for (const l of [p.script.open, p.script.close]) if (l && !l.say) l.voice = null; voice.prune(dir, new Set([...lines(p).map((l) => l.voice.file), ...spoken(p.id)])); Projects.save(p);
}
// How long the picture of one line stands still while nothing is pointed at, no large words stand there and the camera rests.
const stood = (g, b) => g.clips.filter((c) => c.a === c.b && c.at >= b.at - 1 && c.at < b.at + b.dur).reduce((n, c) => n + c.dur - [...g.focus, ...(g.pops || []), ...g.cam.filter((x) => !x.slow && x.to > x.from)].reduce((m, f) => m + Math.max(0, Math.min(f.to, c.at + c.dur) - Math.max(f.from, c.at)), 0), 0);
async function record(p, dir, signal) {
  const all = lines(p); let as; const model = VOICED(p.brief.style);
  // Everything that is still to be read is read together, in one voice and one mood, and cut into its lines afterwards.
  await voice.together(dir, all.map((l) => l.say), { signal, act: model, note: (t, part) => note(p, t, part) }).catch((e) => { signal.throwIfAborted(); console.error('together:', e.message); });
  for (let i = 0; i < all.length; i++) {
    note(p, all[i].say, i / all.length);
    try { all[i].voice = await voice.say(dir, all[i].say, { signal, as, act: model, note: (t) => note(p, t) }); }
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
    if (g) { const still = Math.max(0, ...g.beats.map((b) => stood(g, b))); if (still > 6000) add(false, `${name} stands still for ${Math.round(still / 1000)} seconds while the narrator talks. Shorten that line.`, s.id); }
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
async function check(p, signal) { if (signal) await premiere(p, signal); p.report = report(p); for (const r of p.report.filter((x) => !x.ok)) say(p, r.text, 'bad'); say(p, p.report.every((r) => r.ok) ? 'Everything checks out' : 'Checked', 'know'); Projects.save(p); if (p.brief.ask && !p.cut) { p.cut = true; return { what: 'cut' }; } }

async function make(p, signal) {
  say(p, 'Rendering the film'); p.film = await render(p, { ...env, signal, note: (t, part) => note(p, t, part) }); p.film.of = mark(p);
  // The film is done, whatever happens to the text around it.
  note(p, 'Writing the title and the description'); await publish(p, { ...env, signal }).catch((e) => { signal.throwIfAborted(); console.error('publish:', e.message); say(p, `The title and thumbnail could not be made: ${e.message}`, 'bad'); }); say(p, 'The film is ready', 'done');
}
// What a film was made from, as a short mark. Choices that came with a later version count only when they are used, and
// what the person asked for before filming doesn't count: it is not in the file.
const LATER = ['musicVol', 'musicFile', 'musicName'], BEFORE = { music: 'none', sounds: false };
const marked = (p, brief) => `${timeline(p).dur}:${JSON.stringify([p.script, Object.fromEntries(Object.entries(brief).filter(([k, v]) => !((LATER.includes(k) && v === DEFAULTS[k]) || (k in BEFORE && v === BEFORE[k])))), p.scenes.map((s) => [s.take?.id, s.off])]).split('').reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)}`;
export const mark = (p) => marked(p, Object.fromEntries(Object.keys(DEFAULTS).filter((k) => !TOLD.includes(k)).map((k) => [k, p.brief[k]])));
// Whether the finished file still matches what is on the editing table. Films from before went by the whole brief.
export const fresh = (p) => { if (!p.film || !p.script) return false; const { deep: _, ...b } = p.brief; return [() => mark(p), () => marked(p, b), () => marked(p, { ...b, deep: false })].some((f) => f() === p.film.of); };

// ---------- After the first cut ----------
// Films one scene again, with a note from the person, and writes new words for that scene only.
export function reshoot(id, sceneId, wish, set) {
  const p = Projects.get(id), i = p.scenes.findIndex((s) => s.id === sceneId); if (i < 0) throw Object.assign(new Error('No such scene'), { status: 404 }); if (job) throw Object.assign(new Error('Wait for the current film to finish.'), { status: 409 });
  if (set) ready(id);
  const stop = new AbortController(), old = { ...p.scenes[i] }, words = p.script.scenes[i]; job = { id, stop }; p.state = 'working'; p.stage = 'shoot'; p.error = null; p.ask = null; unhistory(id); Projects.save(p); const began = Date.now();
  // The app was closed since the person set it up: it opens again and waits for them before the scene is filmed.
  if (p.brief.setup && !stages.get(id)?.ready) {
    job.done = (async () => { const cam = await open(p, stop.signal); await arm(p, cam); p.state = 'ask'; p.ask = { what: 'setup', view: cam.view, scene: sceneId, note: String(wish || '').slice(0, 600) }; })().catch((e) => { p.state = 'done'; p.stage = 'render'; if (!stop.signal.aborted) { console.error(e); p.error = { text: e.message, code: e.code }; } return closeStage(id); }).finally(() => { job = null; Projects.save(p); });
    return p;
  }
  job.done = (async () => {
    const cam = await open(p, stop.signal), s = p.scenes[i]; if (!s.at) await cam.go(s.path || p.home || '/'); await film(p, cam, s, p.scenes[i + 1], stop.signal, String(wish || '').slice(0, 600)); if (!s.take) throw new Error(`${s.title} could not be filmed: ${s.stuck}`);
    p.stage = 'write'; Projects.save(p); const one = await director.write({ app: p.app, brief: { ...p.brief, length: Math.max(20, p.brief.length / p.scenes.length) }, know: p.know, tale: p.tale, idea: p.idea, scenes: [s], signal: stop.signal }); tidy(one); await proof(p, one, [s], stop.signal); p.script.scenes[i] = one.scenes[0]; p.stage = 'voice'; Projects.save(p); await speak(p, stop.signal); await check(p); p.stage = 'render'; p.state = 'done'; say(p, `${s.title} is ready`, 'done');
  })().catch((e) => { p.scenes[i] = old; p.script.scenes[i] = words; p.state = 'done'; p.stage = 'render'; if (!stop.signal.aborted) { console.error(e); p.error = { text: e.message, code: e.code }; } }).finally(async () => { job = null; sweep(p); if (!kept(p)) await closeStage(id); Projects.save(p); ring(p, began); if (!closing) next(); });
  return p;
}
// Records changed lines, without touching the picture.
export function revoice(id) { const p = Projects.get(id); if (job) throw Object.assign(new Error('Wait for the current film to finish.'), { status: 409 }); const stop = new AbortController(); job = { id, stop }; p.state = 'working'; p.stage = 'voice'; p.error = null; Projects.save(p); job.done = speak(p, stop.signal).then(() => check(p)).catch((e) => { if (!stop.signal.aborted) p.error = { text: e.message, code: e.code }; }).finally(() => { job = null; p.state = 'done'; p.stage = 'render'; Projects.save(p); if (!closing) next(); }); return p; }
// The storyboard as the person wants it: reordered, reworded, with moves added or taken out. Footage and words stay
// with the scene they belong to. A scene whose moves changed is filmed again.
const bare = (moves = []) => moves.map(({ at: _a, lost: _l, mine: _m, ...m }) => m);
export function board(id, list) {
  const p = Projects.get(id); if (busy() === id) throw Object.assign(new Error('Wait until this step is done.'), { status: 409 }); if (!Array.isArray(list) || !list.length) throw Object.assign(new Error('Keep at least one scene.'), { status: 400 });
  const was = p.scenes, words = new Map((p.script?.scenes || []).map((s, i) => [was[i]?.id, s])), text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n), ids = new Set((atlasOf(p)?.screens || []).map((x) => x.id));
  p.scenes = list.slice(0, SCENES_MOST).map((s) => {
    const old = was.find((x) => x.id === s.id), next = { ...(old || { id: uid(), why: '' }), title: text(s.title, 48) || 'Scene', goal: text(s.goal, 900), at: ids.has(s.at) ? s.at : '', end: text(s.end, 120), moves: director.cleanMoves(s.moves ?? old?.moves, true), off: !!s.off, secs: +s.secs > 0 ? Math.round(Math.min(180, Math.max(2, +s.secs))) : undefined };
    for (const k of ['why', 'because', 'open', 'say']) if (s[k] != null) next[k] = text(s[k], 300); if (next.exact && !next.moves.some((m) => m.mine)) delete next.exact; if (!next.goal && !next.moves.length) next.goal = next.title;
    if (old?.take && JSON.stringify([old.goal, old.at || '', bare(old.moves)]) !== JSON.stringify([next.goal, next.at, bare(next.moves)])) next.stale = true; return next;
  });
  // Where each move happens, as far as the index knows. Nothing the person wrote is changed or added to.
  const a = atlasOf(p); if (a) p.scenes = rehearseAll(a, p.scenes, { bridge: false }).scenes;
  if (p.scenes.every((s) => s.off)) p.scenes[0].off = false; if (p.script) p.script.scenes = p.scenes.map((s) => words.get(s.id) || { title: s.title, beats: [] }); return Projects.save(p);
}
// Takes a filmed step out of the cut, or puts it back.
export function trim(id, sceneId, n, keep) { const p = Projects.get(id), s = p.scenes.find((x) => x.id === sceneId), k = s?.take?.steps.find((x) => x.n === n); if (!k || busy() === id) throw Object.assign(new Error(k ? 'Wait until this step is done.' : 'No such step'), { status: k ? 409 : 404 }); k.keep = !!keep; s.steps = s.take.steps.filter((x) => x.keep).map(noted); return Projects.save(p); }
export const cover = (p) => { const s = shot(p).at(-1); return s ? join(dirOf(p.id), 'take', s.take.id, `${s.take.frames.length - 1}.jpg`) : null; };
