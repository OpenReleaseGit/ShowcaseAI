// The way a film is made now: the app is explored once, the storyboard is carried out from its map, and the AI is only
// asked where the storyboard ran out. Once with a page, once with a program on a (stand-in) hidden desktop.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { studio } from './help/film.mjs';

const board = fileURLToPath(new URL('./board', import.meta.url)), idOf = (map, re) => map.split('\n').find((l) => re.test(l))?.match(/^(S\d+)/)?.[1] || '';
const asks = (s, how) => s.brain.asked.filter((x) => x[0] === 'chat' && x[1].startsWith(how)).length, narrator = { provider: 'openrouter', model: 'test/voice', voice: 'one' };
const web = {
  read: { name: 'Slate', tagline: 'Plan the week', what: 'Slate is a task board. It is for small teams.', ui: 'web', run: { start: 'static' }, features: [] },
  plan: (map) => ({ name: 'Slate', tagline: 'Plan the week', scenes: [
    { title: 'Add a task', goal: 'Make a new task.', at: idOf(map, / "Board"[ :]/), moves: [{ do: 'click', on: 'button "New task"', label: 'Open the form' }, { do: 'type', on: 'textbox "Task name"', text: 'Call the printer', label: 'Name it' }, { do: 'click', on: 'button "Create"', label: 'Add it' }], end: 'Call the printer' },
    { title: 'See the week', goal: 'Open the reports.', at: idOf(map, / "Reports"[ :]/), moves: [{ do: 'show', on: 'text "31"', label: 'The number that matters' }], end: '' },
    { title: 'About', goal: 'Open About.', at: idOf(map, / "Settings"[ :]/), moves: [{ do: 'click', on: 'button "Nowhere to be found"', label: 'Lost' }], end: '' }] }),
  scenes: { About: [{ do: 'click', on: 'button "About"', label: 'Open it' }] },
  write: { open: { title: 'Slate', line: 'Plan the week', say: 'This is Slate.' }, close: { line: 'Plan it', say: 'It is free.' }, scenes: { 'Add a task': { beats: [[0, 'Open the form.'], [1, 'Give it a name.'], [2, 'It lands on top of the board.', 'Call the printer']] }, 'See the week': { beats: [[0, 'Thirty-one tasks are done.', '31']] }, About: { beats: [[0, 'And this is who made it.']] } } },
};
test('explored once, then filmed from the map', { timeout: 280e3 }, async () => {
  const s = await studio(web); try {
    await s.call('/api/voice', 'PUT', narrator); let p = await s.call('/api/projects', 'POST', { source: board, draft: true, brief: { length: 10, fps: 30, ask: false } }); assert.equal(p.state, 'draft'); const at = `/api/projects/${p.id}`; await s.call(`${at}/go`, 'POST', {});
    p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text); const atlas = await s.call(`${at}/atlas`); assert.ok(atlas.screens.length >= 6 && atlas.edges.length >= 6); assert.equal((await fetch(`${s.base}/media/${p.id}/map/S1.jpg`, { headers: { 'x-showcase': 'test' } })).status, 200);
    assert.ok(atlas.dead.some((d) => /Sparkle/.test(d.on)), 'a button that does nothing is known'); assert.ok(!atlas.edges.concat(atlas.dead).some((e) => /Delete/.test(e.on)), 'what destroys is left alone');
    // Two scenes went as written without asking anyone. The third had to improvise.
    assert.equal(asks(s, 'You operate'), 1, 'the AI is asked only where the storyboard ran out'); assert.deepEqual(p.scenes.map((x) => x.stuck), ['', '', '']); assert.deepEqual(p.scenes[0].take.steps.map((k) => [k.do, k.keep]), [['click', true], ['type', true], ['click', true]]);
    assert.ok(p.scenes[0].take.steps[0].popup && p.scenes[0].take.steps[2].shut, 'the pop-up is known to the camera'); assert.equal(p.scenes[2].take.steps.filter((k) => k.keep).length, 1); assert.ok(p.report.some((r) => r.ok && /aimed for about 0:10/.test(r.text)), 'the length is an aim, not a test');
    // The same app again: it is known.
    let q = await s.call('/api/projects', 'POST', { source: board, brief: { length: 10, fps: 30, ask: true } }); q = await s.until(q.id); assert.equal(q.ask?.what, 'plan', q.error?.text); assert.ok(q.log.some((l) => /same as last time/.test(l.text)) && q.log.some((l) => /Starting from the index/.test(l.text)), 'nothing is read or explored twice'); assert.deepEqual(q.know.notes.map((n) => n.text), ['A new task lands on top of the board.'], 'a video starts with what the one before it found out'); assert.match((await s.call(`/api/projects/${q.id}/sitemap`)).text, /\*\*Board\*\*[\s\S]*Add a task\*\* \(worked in a video\)[\s\S]*lands on top of the board/); assert.equal(asks(s, 'You keep the written site map'), 1); assert.ok(q.know.flows.some((f) => f.filmed && f.name === 'Add a task'), 'what worked on film is a recipe now'); assert.equal(q.scenes[0].moves.length, 3);
    // The storyboard is the person's to change.
    q = await s.call(`/api/projects/${q.id}/scenes`, 'PUT', { scenes: [q.scenes[1], { ...q.scenes[0], title: 'First things' }] }); assert.deepEqual(q.scenes.map((x) => x.title), ['See the week', 'First things']);
    // A step taken out of the cut makes it shorter; put back, it is there again.
    const step = (keep) => s.call(`${at}/scene/${p.scenes[0].id}/step`, 'PUT', { n: 2, keep }); assert.equal((await step(false)).scenes[0].steps.length, 2); assert.equal((await step(true)).scenes[0].steps.length, 3);
  } finally { await s.close(); }
});
test('a program on a hidden desktop', { timeout: 280e3 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'showcase-p-')), exe = join(dir, 'tidy.exe'); mkdirSync(dir, { recursive: true }); writeFileSync(exe, 'MZ');
  const s = await studio({ pages: { name: 'Tidy Desktop', tagline: 'A short list', what: 'Tidy Desktop is a to-do list. It is for busy people.', features: [] },
    plan: (map) => ({ name: 'Tidy Desktop', tagline: 'A short list', scenes: [{ title: 'Add a task', goal: 'Add a task.', at: idOf(map, /window/), moves: [{ do: 'click', on: 'button "New task"', label: 'Open the form' }, { do: 'type', on: 'textbox "Name"', text: 'Call the baker', label: 'Name it' }, { do: 'click', on: 'button "OK"', label: 'Add it' }], end: 'Call the baker' }] }),
    write: { open: { title: 'Tidy', line: 'Short', say: 'This is Tidy.' }, close: { line: 'Done', say: '' }, scenes: { 'Add a task': { beats: [[0, 'Open the form.'], [1, 'Name it.'], [2, 'And it is on the list.']] } } } }, { env: { SHOWCASE_STAGE: fileURLToPath(new URL('./help/stage.mjs', import.meta.url)) } });
  try {
    await s.call('/api/voice', 'PUT', narrator); assert.equal((await s.call('/api/state')).desk, true); let p = await s.call('/api/projects', 'POST', { source: exe, brief: { length: 10, fps: 30, ask: false } }); assert.equal(p.source.kind, 'program');
    p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text); assert.ok(existsSync(p.film.file)); assert.ok(s.brain.asked.filter((x) => x[1]?.startsWith('You operate')).every((x) => /Scene "Getting in"/.test(x[3][0].content)), 'only the first window needed a look'); assert.deepEqual(p.scenes[0].take.steps.map((k) => [k.do, k.keep, !!k.popup]), [['click', true, true], ['type', true, true], ['click', true, false]]); assert.ok(p.atlas.screens >= 2);
  } finally { await s.close(); }
});
