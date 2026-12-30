// What only Windows can prove: an ordinary program is started on the hidden desktop, explored, used and filmed, while
// the person's own desktop shows none of it. Everywhere else there is no such desktop, so there is nothing to test.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { studio } from './help/film.mjs';

const exe = fileURLToPath(new URL('./winapp/bin/Ledger.exe', import.meta.url)), here = process.platform === 'win32' && existsSync(exe), shots = join(process.cwd(), 'shots'), idOf = (map, re) => map.split('\n').find((l) => re.test(l))?.match(/^(S\d+)/)?.[1] || '';
test('a real program on the hidden desktop, by hand', { skip: !here, timeout: 120e3 }, async () => {
  const { Stage } = await import('../server/stage.mjs'), { find, linesOf } = await import('../server/recorder.mjs'), said = [], stage = await Stage.open({ say: (l) => said.push(l) }); mkdirSync(shots, { recursive: true });
  try {
    const cam = await stage.start({ path: exe }), read = async () => { const l = await cam.look(); console.log(linesOf(l).join('\n'), l.popup || '', (await stage.ask('state')).list?.join(' | ')); return l; }, keep = (n) => writeFileSync(join(shots, `${n}.jpg`), cam.last); assert.equal(cam.native, true); assert.equal(cam.blank, false, 'there is a picture');
    let l = await read(); keep('main'); const use = async (on, s = { do: 'click' }) => { const x = find(l.items, on); assert.ok(x, `${on} is on the screen`); const r = await cam.step({ ...s, ref: x.ref, name: x.name, role: x.role }); console.log(on, r.error || '', r.calm, JSON.stringify(r.shown), JSON.stringify(r.popup || r.result || '')); assert.equal(r.error, undefined); l = await read(); return r; };
    cam.begin(join(shots, 'take')); const a = await use('button "New invoice"'); keep('dialog'); assert.ok(a.popup, 'the dialog is a pop-up'); await use('textbox "Client name"', { do: 'type', text: 'Lighthouse Cafe' }); keep('typed'); const c = await use('button "Add invoice"'); keep('added'); assert.ok(c.shut); assert.ok(l.items.some((x) => /Lighthouse Cafe/.test(x.name)), 'the invoice is in the list'); assert.ok(l.items.some((x) => /3 invoices/.test(x.name)));
    await use('tab "Summary"'); keep('summary'); assert.ok(l.items.some((x) => /Paid on time/.test(x.name))); const t = cam.end(); console.log('frames', t.frames.length); assert.ok(t.frames.length > 12, 'it was filmed as it happened');
  } catch (e) { console.log(said.join('\n')); throw e; } finally { await stage.close(); }
});
test('the same program through the far half of the virtual machine', { skip: !here, timeout: 200e3 }, async () => {
  const s = await studio({ pages: { name: 'Ledger', tagline: 'Invoices in one list', what: 'Ledger keeps invoices. It is for small shops.', features: [] }, plan: () => ({}), write: {} }, { env: { SHOWCASE_VM: 'local' }, log: console.log });
  try { let a = await s.call('/api/apps', 'POST', { source: exe, index: true, brief: { vm: true } }); a = await s.until(a.id); assert.equal(a.state, 'done', a.error?.text); assert.ok(a.atlas.screens >= 2); assert.ok(a.log.some((l) => /Opening it in the virtual machine/.test(l.text))); } finally { await s.close(); }
});
test('a film of a real program', { skip: !here, timeout: 400e3 }, async () => {
  const s = await studio({ pages: { name: 'Ledger', tagline: 'Invoices in one list', what: 'Ledger keeps invoices. It is for small shops.', features: [] },
    plan: (map) => { console.log(map); return { name: 'Ledger', tagline: 'Invoices in one list', scenes: [{ title: 'Add an invoice', goal: 'Add an invoice for a client.', at: idOf(map, /window/), moves: [{ do: 'click', on: 'button "New invoice"', label: 'Open the form' }, { do: 'type', on: 'textbox "Client name"', text: 'Lighthouse Cafe', label: 'Name the client' }, { do: 'click', on: 'button "Add invoice"', label: 'Add it' }], end: 'Lighthouse Cafe' }] }; },
    write: { open: { title: 'Ledger', line: 'Invoices in one list', say: 'This is Ledger.' }, close: { line: 'Every invoice, one list', say: 'It runs on Windows.' }, scenes: { 'Add an invoice': { beats: [[0, 'A new invoice starts here.'], [1, 'It needs a client and an amount.'], [2, 'And it joins the list, with the total brought up to date.', '3 invoices']] } } } }, { log: console.log });
  try {
    const v = await s.call('/api/voice'); if (v.ready) await s.call('/api/voice', 'PUT', { provider: 'local', voice: 'kokoro:am_michael' }); else await s.call('/api/voice', 'PUT', { provider: 'openrouter', model: 'test/voice', voice: 'one' });
    let p = await s.call('/api/projects', 'POST', { source: exe, brief: { length: 20, fps: 30, ask: false } }); p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text); assert.equal(p.scenes[0].stuck, ''); assert.ok(p.scenes[0].take.steps[0].popup); assert.equal(s.brain.asked.filter((x) => x[1]?.startsWith('You operate')).length, 0, 'it went as the storyboard said');
    mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, 'ledger.mp4'), readFileSync(p.film.file));
  } finally { await s.close(); }
});
// A program that paints its own interface: Windows knows of one window and nothing in it. It is read by its picture.
const paint = fileURLToPath(new URL('./winpaint/bin/Tunes.exe', import.meta.url)), refOf = (t, re) => +(t.split('\n').find((l) => l.startsWith('[') && re.test(l))?.match(/\[(\d+)\]/)?.[1] || 0);
test('a film of a program that draws its own interface', { skip: !here || !existsSync(paint), timeout: 500e3 }, async () => {
  const s = await studio({ pages: { name: 'Tunes', tagline: 'Make a beat', what: 'Tunes makes music. It is for beginners.', features: [] }, scout: (last) => { console.log(last.slice(last.indexOf('THE SCREEN NOW'), last.indexOf('Reply with'))); return { refs: [refOf(last, /"FILE"/), refOf(last, /Play or pause/), refOf(last, /Add sampler/)].filter(Boolean), keys: [{ key: 'F9', why: 'the mixer' }] }; },
    plan: (map) => { console.log(map.slice(map.indexOf('THE MAP'), map.indexOf('Plan a film'))); return { name: 'Tunes', tagline: 'Make a beat', scenes: [{ title: 'Add a sampler', goal: 'Add a sampler.', at: idOf(map, /window/), moves: [{ do: 'click', on: 'button "FILE"', label: 'Open the menu' }, { do: 'click', on: 'button "Add sampler"', label: 'Add one' }], end: 'Sampler' }, { title: 'The mixer', goal: 'Open the mixer.', at: '', moves: [{ do: 'press', key: 'F9', label: 'Open the mixer' }], end: 'Master' }] }; },
    write: { open: { title: 'Tunes', line: 'Make a beat', say: 'This is Tunes.' }, close: { line: 'Go', say: '' }, scenes: { 'Add a sampler': { beats: [[0, 'The menu has more channels.'], [1, 'A sampler joins the rack.']] }, 'The mixer': { beats: [[0, 'Every channel has a strip here.', 'Master']] } } } }, { log: console.log });
  try {
    await s.call('/api/voice', 'PUT', { provider: 'openrouter', model: 'test/voice', voice: 'one' }); let p = await s.call('/api/projects', 'POST', { source: paint, brief: { length: 20, fps: 30, ask: false } }); p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text);
    const atlas = await s.call(`/api/projects/${p.id}/atlas`); assert.ok(atlas.screens.length >= 3); assert.ok(atlas.screens.some((x) => x.uses.some((u) => u.name === 'Play or pause')), 'a button without words was asked what it is'); assert.deepEqual(p.scenes.map((x) => [x.title, x.stuck]), [['Add a sampler', ''], ['The mixer', '']]); assert.deepEqual(s.brain.asked.filter((x) => x[1]?.startsWith('You operate') && !/Scene "Getting in"/.test(x[3][0].content)).map((x) => x[3].map((m) => m.content.slice(-1500)).join('\n----\n')), [], 'both scenes went as the storyboard said');
    mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, 'tunes.mp4'), readFileSync(p.film.file));
  } finally { await s.close(); }
});
