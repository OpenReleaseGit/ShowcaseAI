// A small film of a small page through the whole road: server, hidden browser, editing, voice and render.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { presetOf } from '../shared/options.js';
import { studio } from './help/film.mjs';

const site = fileURLToPath(new URL('./site', import.meta.url));
const script = {
  read: { name: 'Tidy', tagline: 'A list that stays short', what: 'Tidy is a to-do list. It is for people with full days.', ui: 'web', run: { start: 'static' }, features: [] },
  plan: { name: 'Tidy', tagline: 'A list that stays short', scenes: [{ title: 'Add a task', goal: 'Type a task and add it.' }, { title: 'A key', goal: 'Show the key.' }] },
  scenes: { 'Add a task': [{ do: 'type', on: 'textbox', text: 'Call the baker', enter: true, label: 'Write a task' }, { do: 'hover', on: 'button "Add', label: 'Look at the button' }], 'A key': [{ do: 'click', on: 'button "Show key', label: 'Show the key' }] },
  write: { open: { title: 'Tidy', line: 'A list that stays short', say: 'This is Tidy.' }, close: { line: 'Start short', say: 'It is free.' }, scenes: { 'Add a task': { beats: [[0, 'Type it and press Enter.']] }, 'A key': { beats: [[0, 'Keys are blurred.']] } } },
};
test('from a folder to a film', { timeout: 280e3 }, async () => {
  const s = await studio(script); try {
    assert.equal((await fetch(`${s.base}/api/state`)).status, 401); assert.equal((await fetch(`${s.base}/api/state`, { headers: { 'x-showcase': 'test', origin: 'https://evil.example' } })).status, 403);
    await s.call('/api/voice', 'PUT', { provider: 'openrouter', model: 'test/voice', voice: 'one' });
    let p = await s.call('/api/projects', 'POST', { source: site, brief: { length: 30, fps: 30, ask: true } }); const at = `/api/projects/${p.id}`;
    p = await s.until(p.id); assert.equal(p.state, 'ask', p.error?.text); assert.equal(p.ask.what, 'run'); await assert.rejects(s.call(`${at}/go`, 'POST', { from: 'nowhere' }));
    await s.call(`${at}/go`, 'POST', { run: p.app.run }); p = await s.until(p.id); assert.equal(p.ask?.what, 'plan', p.error?.text);
    await s.call(`${at}/go`, 'POST', { scenes: p.scenes }); p = await s.until(p.id); assert.equal(p.ask?.what, 'cut', p.error?.text); assert.ok(p.script && !p.film, 'the cut is there to look at before anything is rendered');
    await s.call(`${at}/go`, 'POST', {}); p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text);

    assert.deepEqual(p.scenes.map((x) => x.stuck), ['', '']); assert.ok(p.scenes[0].steps[0].shown.some((x) => /Call the baker/.test(x))); assert.deepEqual(p.app.colors.accent, [36, 86, 230]);
    assert.ok(!JSON.stringify(s.brain.asked).includes('abcdefghijklmnop') && !JSON.stringify(p).includes('abcdefghijklmnop'), 'a key on screen reaches neither the AI nor the project');
    assert.ok(p.fresh && existsSync(p.film.file) && existsSync(p.film.file.replace('.mp4', '.srt')));
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', p.film.file])).streams, v = probe.find((x) => x.codec_type === 'video'), a = probe.find((x) => x.codec_type === 'audio'); assert.deepEqual([v.width, v.height, v.r_frame_rate, v.pix_fmt], [1920, 1080, '30/1', 'yuv420p']); assert.ok(Math.abs(v.duration * 1000 - p.film.dur) < 50 && Math.abs(v.duration - a.duration) < 0.1);

    // What goes out with it, and the way back.
    assert.equal(p.kit.title, 'A short list, start to finish'); assert.ok(p.thumb && statSync(p.film.file.replace('.mp4', '.jpg')).size > 20e3); assert.match(readFileSync(p.film.file.replace('.mp4', '.txt'), 'utf8'), /How it does it\.[\s\S]+0:00 Intro[\s\S]+Tags: to-do, list/); assert.equal((await fetch(`${s.base}/media/${p.id}/thumb`, { headers: { 'x-showcase': 'test' } })).headers.get('content-type'), 'image/jpeg');
    const words = p.script.scenes[0].beats[0].say; p = await s.call(`${at}/line`, 'POST', { do: 'reword', at: '0.0', wish: 'Shorter' }); assert.deepEqual([p.script.scenes[0].beats[0].say, p.history.undo, p.fresh], ['Said another way.', 1, false]); p = await s.call(`${at}/undo`, 'POST', {}); assert.deepEqual([p.script.scenes[0].beats[0].say, p.history.undo, p.history.redo, p.fresh], [words, 0, 1, true]); await assert.rejects(s.call(`${at}/undo`, 'POST', {}));
    // A changed line costs one recording and only the segments it touches.
    const spoken = () => s.brain.asked.filter((x) => x[0] === 'speech').length, before = spoken(), parts = () => readdirSync(join(s.home, 'docs', 'Projects', p.id, 'render')).filter((f) => /^[0-9a-f]{20}\.mp4$/.test(f)), was = parts();
    p = await s.call(`${at}/line`, 'PUT', { at: '1.0', say: 'Anything that looks like a key is blurred.' }); assert.equal(p.fresh, false); await assert.rejects(s.call(`${at}/line`, 'PUT', { at: '1.0', say: ' ' }));
    await s.call(`${at}/brief`, 'PUT', { music: 'calm' });
    await s.call(`${at}/go`, 'POST', { from: 'voice' }); p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text); assert.equal(spoken(), before + 1); assert.ok(parts().filter((f) => was.includes(f)).length >= 2);
    // One scene filmed again, with a note, leaves the other alone.
    const [one, two] = p.scenes.map((x) => x.take.id); await s.call(`${at}/scene/${p.scenes[0].id}/again`, 'POST', { note: 'Slower' }); p = await s.until(p.id); assert.equal(p.error, null); assert.notEqual(p.scenes[0].take.id, one); assert.equal(p.scenes[1].take.id, two);
    p = await s.call(`${at}/scene/${p.scenes[0].id}`, 'PUT', { off: true }); await assert.rejects(s.call(`${at}/scene/${p.scenes[1].id}`, 'PUT', { off: true })); assert.match(readFileSync(p.film.file.replace('.mp4', '.srt'), 'utf8'), /This is Tidy/);
    // Asked for while another one is being made: it starts when that one is done.
    await s.call(`${at}/go`, 'POST', { from: 'check' }); const q = await s.call('/api/projects', 'POST', { source: site, brief: { ask: true } }); assert.equal(q.state, 'new'); await s.until(p.id); assert.equal((await s.until(q.id)).ask?.what, 'plan', 'the same code asks for its commands only once'); p = await s.call(at);
    // Another shape: from the same footage, or with the storyboard waiting to be filmed again.
    const c = await s.call(`${at}/copy`, 'POST', { preset: 'x' }), r = await s.call(`${at}/copy`, 'POST', { preset: 'instagram-feed', again: true, name: 'Tidy, short' }); assert.deepEqual([c.state, c.film ?? null, c.scenes.length, c.brief.preset], ['done', null, 2, 'x']); assert.ok(readdirSync(join(s.home, 'docs', 'Projects', c.id, 'take')).length); assert.deepEqual([r.name, r.state, r.ask.what, r.brief.aspect, r.scenes.map((x) => x.take)], ['Tidy, short', 'ask', 'plan', '4:5', [null, null]]);
    // A short is a film of its own, not a long one squeezed.
    const k = await s.call(`${at}/copy`, 'POST', { preset: 'youtube-short' }); assert.deepEqual([k.brief.style, k.brief.aspect, k.scenes.length, k.script ?? null, k.film ?? null], ['short', '9:16', 0, null, null]);
    await s.call(at, 'DELETE'); await assert.rejects(s.call(at)); assert.ok(existsSync(p.film.file), 'the finished film is kept');
  } finally { await s.close(); }
});

// The studio's road: a platform, the app's manual, a rough outline with a picture, and the person setting the app up first.
test('a vertical film of an app the person set up by hand', { timeout: 280e3 }, async () => {
  const SECRET = 'plum-Harbor-4471-kite', head = { 'x-showcase': 'test' }; // nothing about it looks like a key: it is secret because of the field it was typed into
  const manual = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>Tidy manual</title><main><h1>Tidy manual</h1><p>${'Press Enter to add a task to the list. '.repeat(12)}The quokka shortcut clears the list.</p></main>`); });
  await new Promise((r) => manual.listen(0, '127.0.0.1', r));
  const s = await studio({ ...script, learn: { summary: 'Tidy keeps a short list.', flows: [{ name: 'Add a task', steps: ['Type into New task', 'Press Enter'], result: 'The task is on the list', needs: '' }], terms: [], avoid: [] }, plan: { ...script.plan, scenes: [{ title: 'Add a task', goal: 'Type a task and add it.', covers: [1] }, { title: 'A key', goal: 'Show the key.', covers: [2, 9] }] } });
  try {
    await s.call('/api/voice', 'PUT', { provider: 'openrouter', model: 'test/voice', voice: 'one' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), up = await (await fetch(`${s.base}/api/assets`, { method: 'POST', headers: head, body: png })).json();
    assert.match(up.file, /^[0-9a-f]{12}\.png$/); assert.equal((await fetch(`${s.base}/api/assets`, { method: 'POST', headers: head, body: 'not a picture' })).status, 400); assert.equal((await fetch(`${s.base}/media/inbox/${up.file}`, { headers: head })).status, 200);
    let p = await s.call('/api/projects', 'POST', { source: site, brief: { ...presetOf('instagram-reel'), length: 20, ask: false, setup: true, intent: 'feature', story: 'Adding a task', docs: `http://127.0.0.1:${manual.address().port}/guide`, outline: [{ text: 'Add a task', image: up.file }, { text: 'Show the key' }], capStyle: 'pop', bg: 'sunset' } }); const at = `/api/projects/${p.id}`;
    assert.ok(existsSync(join(s.home, 'docs', 'Projects', p.id, 'asset', up.file)), 'the picture moved in with its project');
    // The app opens and waits for the person. What they do is done in the app.
    p = await s.until(p.id); assert.equal(p.ask?.what, 'setup', p.error?.text); assert.deepEqual(p.ask.view, [820, 1280]);
    for (let i = 0; i < 5; i++) await s.call(`${at}/hand`, 'POST', { type: 'key', key: 'Tab' });
    await s.call(`${at}/hand`, 'POST', { type: 'text', text: SECRET }); await s.call(`${at}/hand`, 'POST', { type: 'key', key: 'Tab' }); await s.call(`${at}/hand`, 'POST', { type: 'key', key: 'Enter' });
    await assert.rejects(s.call(`${at}/hand`, 'POST', { type: 'nonsense' })); await assert.rejects(s.call(`${at}/hand`, 'POST', { type: 'key', key: 'not a key' }));
    await s.call(`${at}/go`, 'POST', { ready: true }); p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text); await assert.rejects(s.call(`${at}/hand`, 'POST', { type: 'key', key: 'Tab' }), 'hands off once the film is being made');

    // The app kept what was typed, and the studio kept none of it: not for the AI, not in the project, not on disk.
    const sent = JSON.stringify(s.brain.asked); assert.ok(sent.includes('Connected with'), 'the app was filmed signed in'); assert.ok(!sent.includes(SECRET), 'the AI never reads it'); assert.ok(!JSON.stringify(p).includes(SECRET));
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)])); for (const f of walk(s.home)) if (!/\.(jpg|mp4|wav)$/.test(f) && statSync(f).size < 4e6) assert.ok(!readFileSync(f).includes(SECRET), f);
    // It learned from the manual, and planned from the outline.
    assert.ok(sent.includes('quokka'), 'the manual reached the AI'); assert.equal(p.know.summary, 'Tidy keeps a short list.'); assert.deepEqual([p.know.sources.length, p.know.sources[0].title, p.know.missed], [1, 'Tidy manual', []]);
    assert.ok(sent.includes('Adding a task') && /THE MAKER'S STEPS/.test(sent) && sent.includes('1. Add a task')); assert.deepEqual(p.scenes.map((x) => x.covers), [[1], [2]]); assert.ok(p.log.some((l) => /cannot look at pictures/.test(l.text)));
    // The film has the platform's shape, and the keys that were pressed are in it.
    assert.deepEqual(p.scenes[0].take.size, [820, 1280]); assert.ok(p.scenes[0].take.steps.some((x) => x.keys?.some((k) => k[1] === 'Enter' && k[2]))); assert.ok(p.report.some((r) => r.ok && /Short enough for Instagram Reel/.test(r.text)));
    const v = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', p.film.file])).streams.find((x) => x.codec_type === 'video'); assert.deepEqual([v.width, v.height, v.r_frame_rate], [1080, 1920, '30/1']);
    // A look that changes only the picture needs no new footage and no new voice.
    const spoken = s.brain.asked.filter((x) => x[0] === 'speech').length, takes = p.scenes.map((x) => x.take.id); p = await s.call(`${at}/brief`, 'PUT', { capStyle: 'outline', bg: 'ocean', cursor: 'dot', keyFx: false }); assert.equal(p.fresh, false);
    await s.call(`${at}/go`, 'POST', { from: 'check' }); p = await s.until(p.id); assert.equal(p.state, 'done', p.error?.text); assert.ok(p.fresh); assert.deepEqual(p.scenes.map((x) => x.take.id), takes); assert.equal(s.brain.asked.filter((x) => x[0] === 'speech').length, spoken);
    const mp4 = p.film.file; assert.ok(existsSync(mp4)); await s.call(`${at}?film=1`, 'DELETE'); await assert.rejects(s.call(at)); assert.ok(!existsSync(mp4) && !existsSync(mp4.replace('.mp4', '.srt')), 'the finished film goes too when asked');
  } finally { await s.close(); manual.close(); }
});
