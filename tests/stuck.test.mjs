// What happens when things do not go by themselves: an app that is missing its packages, a program that draws its own
// interface, a scene that can't be filmed. The studio finds another way, and never makes a film of nothing.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { studio } from './help/film.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), narrator = { provider: 'openrouter', model: 'test/voice', voice: 'one' }, has = (p, re) => p.log.some((l) => re.test(l.text)), refOf = (t, re) => +(t.split('\n').find((l) => l.startsWith('[') && re.test(l))?.match(/\[(\d+)\]/)?.[1] || 0);
const copy = (what) => { const d = mkdtempSync(join(tmpdir(), 'showcase-b-')); cpSync(at(what), d, { recursive: true }); return d; }, note = (l) => console.log(l);
const app = (name, run) => ({ read: { name, tagline: 'Small', what: `${name} is small. It is for testing.`, ui: 'web', run, features: [] }, plan: () => ({}), write: {} });

test('a web app without its packages', { timeout: 280e3 }, async () => {
  const s = await studio(app('Tally', { start: 'node server.js', port: 4311 }), { log: note });
  try {
    let a = await s.call('/api/apps', 'POST', { source: copy('./broken/web'), index: true }); a = await s.until(a.id); assert.equal(a.ask?.what, 'run', a.error?.text); assert.equal(a.app.run.install, 'npm install', 'an install nobody asked for is filled in'); assert.ok(has(a, /\.env\.example/));
    await s.call(`/api/projects/${a.id}/go`, 'POST', {}); a = await s.until(a.id); assert.equal(a.state, 'done', `${a.error?.text} ${a.error?.tail}`); assert.ok(has(a, /Installing what is missing: is-odd/)); assert.equal(s.brain.asked.filter((x) => x[1]?.startsWith('You get apps')).length, 0, 'known failures need no AI'); assert.ok(a.atlas.controls >= 1);
  } finally { await s.close(); }
});
test('a Python app without Python packages', { timeout: 280e3 }, async () => {
  const s = await studio(app('Sizes', { start: 'python app.py', port: 4312 }), { log: note });
  try {
    let a = await s.call('/api/apps', 'POST', { source: copy('./broken/py'), index: true }); a = await s.until(a.id); assert.equal(a.app.run.install, 'python -m pip install -r requirements.txt'); await s.call(`/api/projects/${a.id}/go`, 'POST', {}); a = await s.until(a.id);
    assert.equal(a.state, 'done', `${a.error?.text} ${a.error?.tail}`); assert.ok(has(a, /Installing what is missing: python-slugify/));
  } finally { await s.close(); }
});
test('an app that needs the AI to start hears what was tried, and says so when nothing helps', { timeout: 280e3 }, async () => {
  const d = copy('./broken/web'); writeFileSync(join(d, 'package.json'), '{"name":"tally","private":true}'); let n = 0; const heard = [];
  const s = await studio({ ...app('Tally', { start: 'node nowhere.js', port: 4313 }), fix: (last) => { heard.push(last); n++; return { run: { start: n < 3 ? `node nowhere-${n}.js` : 'static', port: 4313 }, why: n < 3 ? `Guess ${n}` : 'It is only a page' }; } }, { log: note });
  try {
    writeFileSync(join(d, 'index.html'), '<title>Tally</title><h1>Tally</h1><a href="#x">More</a><p>Something to read</p>'); let a = await s.call('/api/apps', 'POST', { source: d, index: true }); a = await s.until(a.id); await s.call(`/api/projects/${a.id}/go`, 'POST', {}); a = await s.until(a.id);
    assert.equal(a.state, 'done', a.error?.text); assert.equal(n, 3); assert.ok(!/TRIED BEFORE/.test(heard[0]) && /Guess 1/.test(heard[1]) && /Guess 2/.test(heard[2]), 'every try knows the ones before');
  } finally { await s.close(); }
});

const tunes = () => { const f = join(mkdtempSync(join(tmpdir(), 'showcase-d-')), 'tunes.exe'); writeFileSync(f, 'MZ'); return f; }, pages = { name: 'Tunes', tagline: 'Make a beat', what: 'Tunes makes music. It is for beginners.', features: [] }, idOf = (map, re) => map.split('\n').find((l) => re.test(l))?.match(/^(S\d+)/)?.[1] || '';
const scout = (last) => ({ refs: [refOf(last, /"FILE"/), refOf(last, /"Play or pause"/), refOf(last, /"Add sampler"/)].filter(Boolean), keys: [{ key: 'f9', why: 'the mixer' }, { key: 'Alt+F4', why: 'bad idea' }] });
test('a program that draws its own interface', { timeout: 280e3 }, async () => {
  let map = ''; const s = await studio({ pages, scout,
    plan: (last) => { map = last; return { name: 'Tunes', tagline: 'Make a beat', scenes: [
      { title: 'Add a sampler', goal: 'Add a sampler to the rack.', at: idOf(last, /window.*Tunes/), moves: [{ do: 'click', on: 'button "FILE"', label: 'Open the menu' }, { do: 'click', on: 'button "Add sampler"', label: 'Add one' }], end: 'Sampler 1' },
      { title: 'Export', goal: 'Export the song.', at: '', moves: [{ do: 'click', on: 'button "Export"', label: 'Export it' }], end: 'Exported' },
      { title: 'Share', goal: 'Share the song.', at: '', moves: [{ do: 'click', on: 'button "Share"', label: 'Share it' }], end: 'Shared' }] }; },
    scenes: { Export: Array.from({ length: 30 }, () => () => ({ steps: [], stuck: 'There is no export here' })), Share: Array.from({ length: 30 }, () => () => ({ steps: [], stuck: 'There is no share here' })) },
    replan: () => ({ scenes: [{ for: 1, title: 'The mixer', goal: 'Open the mixer.', at: '', moves: [{ do: 'press', key: 'F9', label: 'Open the mixer' }], end: 'Master' }] }),
    write: { open: { title: 'Tunes', line: 'Make a beat', say: 'This is Tunes.' }, close: { line: 'Go', say: '' }, scenes: { 'Add a sampler': { beats: [[0, 'The menu has more channels.'], [1, 'A sampler joins the rack.', 'Sampler 1']] }, 'The mixer': { beats: [[0, 'Every channel has a strip here.', 'Master']] } } } }, { env: { SHOWCASE_STAGE: at('./help/drawn.mjs') }, log: note });
  try {
    await s.call('/api/voice', 'PUT', narrator); let p = await s.call('/api/projects', 'POST', { source: tunes(), brief: { length: 10, fps: 30, ask: false } }); p = await s.until(p.id); console.log(map.slice(map.indexOf('THE MAP'), map.indexOf('Plan a film')));
    assert.equal(p.state, 'done', p.error?.text); assert.ok(existsSync(p.film.file)); const atlas = await s.call(`/api/projects/${p.id}/atlas`); assert.ok(atlas.screens.length >= 3, 'the main window, a menu and the mixer'); assert.ok(atlas.edges.some((e) => e.on === 'key "F9"'), 'a key is a way like any other'); assert.ok(!JSON.stringify(atlas).includes('"done":1,"on":"key \\"Alt+F4'), 'the key that closes it is left alone');
    assert.ok(atlas.screens.some((x) => x.uses.some((u) => u.name === 'Play or pause')), 'a button without words got its name');
    // What could not be done was tried again, replaced, or left out. None of it is in the film.
    assert.deepEqual(p.scenes.map((x) => [x.title, x.stuck]), [['Add a sampler', ''], ['The mixer', '']]); assert.ok(has(p, /another way/) && has(p, /Left out of the film.*Share/)); assert.ok(p.scenes[0].take.steps[0].popup, 'a painted menu is a pop-up too');
  } finally { await s.close(); }
});
test('a program in which nothing reacts makes no film', { timeout: 280e3 }, async () => {
  const s = await studio({ pages, scout, plan: () => { throw new Error('there is nothing to plan'); }, write: {} }, { env: { SHOWCASE_STAGE: at('./help/drawn.mjs'), TUNES_NUMB: '1' }, log: note });
  try {
    await s.call('/api/voice', 'PUT', narrator); let p = await s.call('/api/projects', 'POST', { source: tunes(), brief: { length: 10, fps: 30, ask: false } }); p = await s.until(p.id); assert.equal(p.ask?.what, 'front', 'first it asks for a real mouse'); assert.equal(p.ask.why, 'still');
    await s.call(`/api/projects/${p.id}/go`, 'POST', { front: true }); p = await s.until(p.id); assert.equal(p.state, 'failed'); assert.match(p.error.text, /nothing in it reacted/); assert.ok(!p.film && !p.script, 'and no video is made about nothing');
  } finally { await s.close(); }
});
