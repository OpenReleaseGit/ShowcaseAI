import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
const home = mkdtempSync(join(tmpdir(), 'showcase-u-')); Object.assign(process.env, { SHOWCASE_HOME: join(home, 'docs'), SHOWCASE_STATE: join(home, 'state') });
const { parse, secretFile, guessRun, digest } = await import('../server/source.mjs'), { readJson, choose } = await import('../server/ai/llm.mjs'), { FILLER, cleanRun, beatsOf } = await import('../server/director.mjs'), { spoken } = await import('../server/voice/index.mjs'), { roomEnv } = await import('../server/workspace.mjs'), { seal, unseal } = await import('../server/store.mjs');
const { timeline, along, captions, lively, swell, viewOf, srt, chapters, camAt } = await import('../shared/timeline.js'), { cleanBrief } = await import('../shared/options.js'), { readWav, writeWav, tidy, pauses, resample } = await import('../shared/wave.js'), { paint } = await import('../shared/compose.js');

test('addresses', () => {
  assert.deepEqual(parse('you/my-app'), { kind: 'repo', value: 'https://github.com/you/my-app', name: 'My App' });
  assert.deepEqual(parse('git@github.com:you/app.git').value, 'https://github.com/you/app');
  const t = parse('https://github.com/you/mono/tree/dev/apps/web'); assert.deepEqual([t.value, t.branch, t.sub], ['https://github.com/you/mono', 'dev', 'apps/web']);
  assert.equal(parse('localhost:3000').kind, 'url'); assert.equal(parse(home).kind, 'folder');
  for (const bad of ['', 'https://me:pw@github.com/a/b', 'file:///etc/passwd', 'https://github.com/you']) assert.throws(() => parse(bad));
});
test('keys stay behind', () => {
  for (const f of ['.env', '.env.local', 'server.pem', 'id_rsa', '.npmrc', 'credentials.json']) assert.ok(secretFile(f), f);
  for (const f of ['.env.example', 'keys.js', 'package.json']) assert.ok(!secretFile(f), f);
  process.env.MY_API_TOKEN = 'x'; const e = roomEnv(join(home, 'room')); assert.ok(!('MY_API_TOKEN' in e) && !Object.keys(e).some((k) => k.startsWith('SHOWCASE'))); assert.equal(e.USERNAME, 'demo');
  assert.equal(unseal(seal('secret')), 'secret'); assert.ok(!seal('secret').includes('secret'));
});
test('how an app starts', () => {
  const d = join(home, 'app'); mkdirSync(join(d, 'web'), { recursive: true }); writeFileSync(join(d, 'README.md'), '# App'); writeFileSync(join(d, 'web', 'package.json'), JSON.stringify({ scripts: { dev: 'vite --port 4100' }, devDependencies: { vite: '7' } }));
  const r = guessRun(d); assert.deepEqual([r.cwd, r.install, r.start, r.port], ['web', 'npm install', 'npm run dev', 4100]); assert.match(digest(d), /--- README\.md\n# App/);
  const c = cleanRun({ cwd: '/x', start: 'a\nb', port: '99999', env: { OK: 1, PATH: '/evil', 'BAD KEY': 1, NODE_OPTIONS: 'x' } }); assert.deepEqual(c, { cwd: 'x', install: '', build: '', start: 'a b', port: 65535, env: { OK: '1' } });
});
test('answers from an AI', () => {
  assert.deepEqual(readJson('Sure!\n```json\n{"a": "}{", "b": [1]}\n```\nDone {x}'), { a: '}{', b: [1] }); assert.throws(() => readJson('no'));
  assert.equal(choose([{ id: 'x/other' }, { id: 'openai/gpt-5.9-sol' }, { id: 'openai/gpt-6-sol' }], 'deep').id, 'openai/gpt-6-sol'); assert.equal(choose([{ id: 'x/only' }], 'deep').id, 'x/only');
  assert.match('A seamless way', FILLER); assert.doesNotMatch('Add a task and it lands on the calendar.', FILLER);
});
test('every step belongs to one line, in order', () => {
  const steps = [1, 2, 3, 4].map((n) => ({ n })), b = beatsOf([{ say: 'one', steps: [2] }, { say: '', steps: [9] }, { say: 'two', steps: [4, 3] }, { say: 'three', steps: [] }], steps, 0);
  assert.deepEqual(b.map((x) => x.say), ['one', 'two', 'three']); assert.deepEqual(b.flatMap((x) => x.steps), [1, 2, 3, 4]); assert.deepEqual(b[0].steps, [1, 2]); assert.throws(() => beatsOf([{ say: '' }], steps, 0));
});
test('choices are cleaned', () => { const b = cleanBrief({ style: 'nope', length: '120', size: 2160, fps: 59, captions: false, evil: 1, context: 'x'.repeat(9999) }); assert.deepEqual([b.style, b.length, b.size, b.fps, b.captions, b.context.length, b.evil], ['youtube', 120, 2160, 60, false, 8000, undefined]); });
test('pronunciation', () => { assert.equal(spoken('SQLite and SQLiteX, sqlite.', 'SQLite = sequel light\n=\nA='), 'sequel light and SQLiteX, sequel light.'); });

const take = { id: 'aaaaaaaaaaaa', size: [1440, 810], frames: [0, 40, 80, 900, 940, 6000, 6040, 6900], cursor: [[0, 800, 500], [60, 700, 400], [880, 300, 200], [7000, 300, 200]], steps: [{ n: 1, do: 'click', keep: true, t0: 0, click: 900, t1: 960, t2: 1500, rect: [280, 180, 90, 40], result: [200, 160, 300, 200] }, { n: 2, do: 'wait', keep: false, t0: 1500, t1: 5900, t2: 6000 }, { n: 3, do: 'click', keep: true, t0: 6000, click: 6900, t1: 6950, t2: 7000, rect: [900, 600, 100, 40] }] };
const film = (style, durs = [3000, 2500]) => ({ brief: cleanBrief({ style }), source: { kind: 'url', value: 'http://x' }, scenes: [{ id: 's1', title: 'One', take }], script: { open: { title: 'Tidy', line: 'Lists', say: 'This is Tidy.', voice: { dur: 1200, file: 'a.wav', gaps: [] } }, scenes: [{ title: 'One', beats: [{ say: 'Press the button, and the list opens.', steps: [1], voice: { dur: durs[0], file: 'b.wav', gaps: [[1200, 1500]] } }, { say: 'Then pick one.', steps: [3], voice: { dur: durs[1], file: 'c.wav', gaps: [] } }] }], close: { line: 'Done', say: '' } } });
test('the timeline', () => {
  for (const style of ['professional', 'youtube', 'launch', 'tutorial']) for (const durs of [[400, 400], [3000, 2500], [14000, 9000]]) {
    const tl = timeline(film(style, durs)), g = tl.segs[1]; assert.deepEqual(tl.segs.map((s) => s.kind), ['open', 'scene', 'close']);
    let at = 0; for (const c of g.clips) { assert.equal(c.at, at); assert.ok(c.b >= c.a && c.dur > 0); at += c.dur; } assert.equal(at, g.dur); // no gap, no overlap
    for (let i = 1; i < tl.lines.length; i++) assert.ok(tl.lines[i].at >= tl.lines[i - 1].at + tl.lines[i - 1].dur, 'lines never talk over each other'); assert.ok(tl.lines.at(-1).at + tl.lines.at(-1).dur <= tl.dur);
    assert.ok(!g.clips.some((c) => c.a > 1600 && c.b < 5900 && c.b > c.a), 'housekeeping is cut'); assert.equal(g.clicks.length, 2);
    for (let i = 1; i < g.cam.length; i++) assert.ok(g.cam[i].from >= g.cam[i - 1].to && g.cam[i].to > g.cam[i].from);
    for (let t = 0; t < g.dur; t += 100) { const v = camAt(g, t); assert.ok(v.z >= 0.999 && v.x - 720 / v.z > -2 && v.x + 720 / v.z < 1442, `camera inside the picture at ${t}`); }
  }
  const off = film('professional'); off.scenes[0].off = true; assert.deepEqual(timeline(off).segs.map((s) => s.kind), ['open', 'close']); assert.equal(timeline({ ...off, script: null }).dur, 0);
  const a = film('professional'), l1 = timeline(a).dur; a.script.scenes[0].beats[0].voice.dur += 4000; assert.ok(timeline(a).dur > l1 + 3000, 'a longer line makes a longer film');
});
test('captions', () => {
  const tl = timeline(film('professional')); assert.ok(tl.cues.every((c, i) => c.end > c.at && (!i || c.at >= tl.cues[i - 1].at))); assert.equal(captions({ at: 0, dur: 1000, gaps: [], text: '' }).length, 0);
  assert.match(srt(tl), /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\nThis is Tidy\.\n/); assert.match(chapters(tl), /^0:00 Intro\n0:0\d One$/);
  const w = captions({ at: 0, dur: 3000, gaps: [[1000, 2000]], text: 'one two three four' }).flatMap((c) => c.words); assert.ok(!w.some((x) => x.at > 1010 && x.at < 1990), 'no word starts inside a pause');
});
test('views', () => { assert.equal(viewOf(null, [1440, 810], 2).z, 1); const v = viewOf([1400, 780, 30, 20], [1440, 810], 2); assert.deepEqual(v, { x: 1080, y: 607.5, z: 2 }); assert.deepEqual(lively({ frames: [0, 50, 3000], cursor: [] }, 0, 3000).length, 2); });
test('sound', () => {
  const rate = 24000, d = new Float32Array(rate * 2); for (let i = rate * 0.5; i < rate * 1.5; i++) d[i] = (i > rate * 0.9 && i < rate * 1.1 ? 0 : 0.4) * Math.sin(i / 20);
  const s = tidy(readWav(Buffer.from(writeWav({ rate, channels: [d] })))); assert.ok(Math.abs(s.data.length / rate - 1.1) < 0.05); const p = pauses(s); assert.equal(p.length, 1); assert.ok(p[0][1] - p[0][0] > 0.17); assert.equal(resample(s, 48000).length, s.data.length * 2);
});
test('backdrops always carry readable type', () => {
  const lum = (h) => { const [, H, S, L] = h.match(/hsl\((\d+) (\d+)% (\d+)%\)/).map(Number), f = (n) => { const k = (n + H / 30) % 12, a = (S / 100) * Math.min(L / 100, 1 - L / 100), v = L / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4); };
  for (const c of [null, [255, 210, 63], [36, 86, 230], [0, 255, 0], [0, 255, 255], [255, 0, 0], [128, 128, 128], [255, 120, 0], [160, 200, 40]]) { const p = paint(c && { accent: c }); for (const k of ['base', 'shape', 'deep']) { const l = lum(p[k]), ink = p.ink === '#ffffff' ? 1 : 0.009, r = (Math.max(l, ink) + 0.05) / (Math.min(l, ink) + 0.05); assert.ok(r > 3, `${c} ${k} ${r.toFixed(1)}`); } }
});
test('the printed address beats a port that answers first', async () => {
  const { Room } = await import('../server/workspace.mjs'), root = join(home, 'late'); mkdirSync(join(root, 'code'), { recursive: true });
  writeFileSync(join(root, 'code', 'app.js'), "require('http').createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('x')}).listen(process.env.PORT,'127.0.0.1',()=>setTimeout(()=>console.log('http://localhost:'+process.env.PORT+'/?key=1'),900))");
  const { freePort } = await import('../server/workspace.mjs'), room = new Room(root), port = await freePort(); try { assert.equal(await room.start({ start: 'node app.js', cwd: '', env: {}, port }), `http://localhost:${port}/?key=1`); } finally { await room.stop(); }
});

// ---------- The studio: platforms, camera, documentation, files ----------
const { presetOf, styled, isShort, PHONE, USUAL, scenesFor, matches, frameSize, viewportOf, cleanOutline, sticky, PRESETS } = await import('../shared/options.js'), { cameraOf, viewAt } = await import('../shared/timeline.js'), { lookOf, lookKey, filmOf } = await import('../shared/compose.js');
test('a platform sets the format, and every value can be changed', () => {
  assert.deepEqual(presetOf('instagram-reel'), { preset: 'instagram-reel', aspect: '9:16', size: 1080, fps: 30, length: 30, style: 'short', ...PHONE }); assert.deepEqual(presetOf('nope'), { preset: 'custom' });
  assert.deepEqual([frameSize('9:16', 1080), frameSize('16:9', 2160), frameSize('4:5', 1080), frameSize('1:1', 720)], [[1080, 1920], [3840, 2160], [1080, 1350], [720, 720]]);
  for (const k of Object.keys(PRESETS)) if (k !== 'custom') assert.ok(matches(cleanBrief(presetOf(k))), k); assert.equal(matches(cleanBrief({ ...presetOf('tiktok'), length: 31 })), false);
  assert.deepEqual([viewportOf({ aspect: '9:16', viewport: 'auto' }), viewportOf({ aspect: '9:16', viewport: 'mobile' }), viewportOf({ aspect: '16:9' })], [[820, 1280], [430, 860], [1440, 810]]);
  const b = cleanBrief({ aspect: '7:3', preset: 'nope', intensity: 400, bgColor: 'red', bgImage: '../../etc/passwd', bg: 'sunset', capStyle: 'pop', length: 99999, fxColor: '#ABCDEF', intent: 'feature', follow: 'yes' });
  assert.deepEqual([b.aspect, b.preset, b.intensity, b.bgColor, b.bgImage, b.bg, b.capStyle, b.length, b.fxColor, b.intent, b.follow], ['16:9', 'youtube', 100, '#1d2b53', '', 'sunset', 'pop', 600, '#abcdef', 'feature', true]);
});
test('an outline is a short list of steps', () => {
  const o = cleanOutline([{ text: '  Go to the   main page ' }, { text: '' }, { image: 'abcdef012345.png' }, { text: 'x', image: '../x.png' }, ...Array.from({ length: 30 }, () => ({ text: 'more' }))]);
  assert.equal(o.length, 20); assert.deepEqual(cleanOutline([{ page: { id: 'S3', name: 'Reports', x: 1 } }, { page: { id: '../S3' } }]), [{ text: '', page: { id: 'S3', name: 'Reports' } }]); assert.deepEqual(o.slice(0, 3), [{ text: 'Go to the main page' }, { text: '', image: 'abcdef012345.png' }, { text: 'x' }]); assert.deepEqual(cleanOutline('no'), []);
  const kept = sticky(cleanBrief({ story: 'secret plan', signin: 'a / b', docs: 'https://x.y', outline: [{ text: 'a' }], setup: true, capStyle: 'pop' })); assert.equal(kept.capStyle, 'pop'); for (const k of ['story', 'signin', 'docs', 'outline', 'setup', 'context', 'bgImage']) assert.equal(k in kept, false, k);
});
test('the camera follows the pointer only while something is dragged', () => {
  assert.equal(cameraOf({ style: 'professional', zoom: false }).zoom, 1); assert.equal(cameraOf({ style: 'professional', intensity: 0 }).zoom, 1); assert.ok(cameraOf({ style: 'professional', intensity: 100 }).zoom > cameraOf({ style: 'professional', intensity: 50 }).zoom);
  const still = film('professional'); still.brief = cleanBrief({ zoom: false }); assert.ok(timeline(still).segs.filter((g) => g.kind === 'scene').every((g) => g.cam.every((c) => c.z === 1)));
  const seg = { size: [1440, 810], chase: [[0, 5000]], cam: [{ from: 0, to: 0, x: 400, y: 300, z: 2 }], clips: [{ at: 0, dur: 5000, a: 0, b: 5000 }] }, far = { cursor: [[0, 700, 300], [5000, 700, 300]] }, v = viewAt(seg, far, 2000);
  assert.ok(Math.abs(v.x - 498.4) < 0.01 && v.y === 300 && v.z === 2, 'the view goes with a pointer that nears its edge'); assert.equal(viewAt(seg, { cursor: [[0, 450, 320], [5000, 450, 320]] }, 2000).x, 400, 'and stays put while the pointer is well inside');
  assert.equal(viewAt({ ...seg, chase: [] }, far, 2000).x, 400); assert.equal(viewAt({ ...seg, cam: [{ from: 0, to: 0, x: 720, y: 405, z: 1 }] }, far, 2000).x, 720);
  const edge = viewAt(seg, { cursor: [[0, 1439, 809], [5000, 1439, 809]] }, 2000); assert.ok(edge.x <= 1440 - 360 && edge.y <= 810 - 202.5, 'never past the edge of the window');
});
test('the camera goes close for a reason and comes back', () => {
  const seen = [['Revenue this week', 1000, 90, 300, 120], ['New task', 60, 90, 120, 40]], base = { t0: 0, t1: 300, t2: 900, keep: true, seen }, shot = (steps, beats) => { const at = (s, i) => ({ ...base, ...s, n: i + 1, t0: i * 1000, click: i * 1000 + 200, t1: i * 1000 + 300, t2: i * 1000 + 900 }), t = { id: 'aaaaaaaaaaaa', size: [1440, 810], frames: Array.from({ length: steps.length * 25 }, (_, i) => i * 40), cursor: [[0, 1300, 700]], steps: steps.map(at) }; return timeline({ brief: cleanBrief({}), source: {}, scenes: [{ id: 's', title: 'S', take: t }], script: { open: null, close: null, scenes: [{ title: 'S', beats: beats.map((b) => ({ say: 'Words about it.', voice: { dur: 4000, gaps: [] }, ...b })) }] } }).segs[0]; };
  const on = (g, k) => { const b = g.beats[k]; return camAt(g, b.at + b.dur * 0.75); }, click = { do: 'click', rect: [60, 90, 120, 40], shown: [] };
  const popup = [470, 240, 500, 320], g = shot([{ ...click, popup }, { do: 'type', rect: [500, 330, 440, 32], popup, shown: [] }, { ...click, rect: [740, 500, 90, 32], shut: true }], [{ steps: [1] }, { steps: [2] }, { steps: [3] }]);
  const up = (list, s, k) => { const b = s.beats[k], t = b.at + b.dur * 0.75; return list.find((x) => x.from <= t && x.to >= t); }; assert.deepEqual(up(g.panels, g, 0)?.rect, popup, 'a pop-up comes forward'); assert.equal(up(g.panels, g, 1), up(g.panels, g, 0), 'and stays while it is used'); assert.equal(up(g.panels, g, 2), undefined, 'then the whole window is back'); assert.ok([0, 1, 2].every((k) => on(g, k).z < 1.05));
  const l = shot([{ ...click, moved: true }], [{ steps: [1] }, { steps: [], look: 'revenue' }, { steps: [] }]); assert.ok(on(l, 0).z < 1.05, 'a new page is shown whole'); assert.ok(l.lifts.some((x) => String(x.rect) === String(seen[0].slice(1)) && x.from >= l.beats[1].at - 200 && x.to <= l.beats[1].at + l.beats[1].dur + 200), 'what is talked about comes forward'); assert.ok(on(l, 2).z < 1.05);
  const idle = shot([click], [{ steps: [1] }, { steps: [] }]); assert.ok(idle.cam.every((c) => c.z < 1.05), 'a click by itself, or a pointer in a corner, moves nothing');
});
test('a screen is found again, and so is what is on it', async () => {
  const { find, sameScreen, print } = await import('../server/recorder.mjs'), items = [{ ref: 1, role: 'button', name: 'New task' }, { ref: 2, role: 'link', name: 'Tasks' }, { ref: 3, role: 'textbox', name: 'Task name' }, { role: 'text', name: '31 tasks done' }];
  assert.deepEqual([find(items, 'button "New task"')?.ref, find(items, 'New Task…')?.ref, find(items, 'textbox "Task name"')?.ref, find(items, 'link "Reports"'), find(items, 'text "31 tasks"')?.name], [1, 1, 3, null, '31 tasks done']);
  const l = { url: '/tasks/12', title: 'T', items }; assert.ok(sameScreen(l, { ...l, url: '/tasks/99', items: [...items.slice(0, 3), { role: 'text', name: '32 tasks done' }] })); assert.ok(!sameScreen(l, { ...l, popup: { name: 'New task' } })); assert.notEqual(print(l), print({ ...l, items: items.slice(1) }));
});
test('the map: short, and it knows the way', async () => {
  const { blank, chart, link, route, write, locate, safe, lesson } = await import('../server/atlas.mjs'), nav = ['Board', 'Reports'].map((name, i) => ({ ref: i + 1, role: 'link', name, at: 'nav' })), a = blank(), l1 = { url: '/', title: 'A', items: [...nav, { role: 'heading', name: 'Board' }, { ref: 3, role: 'button', name: 'New task' }] }, l2 = { url: '/reports', title: 'A', items: [...nav, { role: 'heading', name: 'Reports' }, { ref: 3, role: 'button', name: 'Export' }] }, l3 = { ...l1, popup: { name: 'New task', kind: 'dialog' }, items: [{ role: 'heading', name: 'New task' }, { ref: 1, role: 'textbox', name: 'Name' }] };
  const [s1] = chart(a, l1), [s2] = chart(a, l2, s1), [s3] = chart(a, l3, s1); assert.equal(chart(a, l1)[1], false); link(a, s1, s2, 'link "Reports"'); link(a, s2, s1, 'link "Board"'); link(a, s1, s3, 'button "New task"'); lesson(a, 'x'); lesson(a, 'x'); assert.equal(a.lessons.length, 1);
  assert.deepEqual(route(a, 'S2', 'S3').map((e) => e.on), ['link "Board"', 'button "New task"']); assert.equal(route(a, 'S3', 'S1'), null); assert.equal(locate(a, l2).id, 'S2'); assert.match(write(a), /S3 dialog on S1 "New task": i"Name"/); assert.ok(write(a).length < 900);
  const b = (name, x) => ({ role: 'button', name, ...x }); assert.ok(safe(b('New task')) && safe(b('Settings'))); for (const n of ['Delete all', 'Log out', 'Send invoice', 'Pay now', 'Save', 'Exit']) assert.ok(!safe(b(n)), n); assert.ok(!safe(b('Create'), false, { kind: 'dialog' }));
});
test('programs', () => {
  const d = join(home, 'Notes App'); mkdirSync(d); for (const f of ['notes.exe', 'unins000.exe', 'Setup.exe', 'read.txt']) writeFileSync(join(d, f), f === 'notes.exe' ? 'MZ....' : 'MZ');
  assert.deepEqual(parse(join(d, 'notes.exe')), { kind: 'program', value: join(d, 'notes.exe'), name: 'Notes' }); assert.deepEqual(parse(d), { kind: 'program', value: join(d, 'notes.exe'), name: 'Notes App' }); assert.throws(() => parse(join(d, 'Setup.exe')), /installer/); assert.throws(() => parse(join(d, 'read.txt'))); writeFileSync(join(d, 'package.json'), '{}'); assert.equal(parse(d).kind, 'folder');
});
test('keys and transitions land in the film', () => {
  const p = film('professional'); p.scenes[0].take = { ...take, steps: take.steps.map((s) => (s.n === 3 ? { ...s, keys: [[6910, 'H'], [6930, 'i'], [6960, 'Enter', 1]] } : s)) };
  const tl = timeline(p), g = tl.segs.find((x) => x.kind === 'scene'); assert.equal(g.keys.length, 3); assert.deepEqual(g.keys.map((k) => k.k), ['H', 'i', 'Enter']); assert.equal(g.keys[2].named, true); assert.ok(g.keys.every((k, i) => k.at >= 0 && k.at <= g.dur && (!i || k.at >= g.keys[i - 1].at))); assert.deepEqual(tl.keys, g.keys.map((k) => g.at + k.at));
  assert.equal(g.trans, 'grow'); p.brief = cleanBrief({ transition: 'cut' }); assert.equal(timeline(p).segs.find((x) => x.kind === 'scene').trans, 'cut');
});
test('the look is the person\'s to choose', () => {
  const p = film('professional'), look = (b) => { p.brief = cleanBrief(b); return filmOf(p, timeline(p), {}); };
  const a = look({ bg: 'sunset', capStyle: 'pop', capPos: 'top', capSize: 'xl', cursor: 'dot', keyFx: false, clickFx: false, frame: 'browser' }); assert.deepEqual([a.bg.kind, a.cap, a.fx.cursor, a.fx.keys, a.fx.click, a.frame], ['sunset', { style: 'pop', pos: 'top', scale: 1.65 }, 'dot', false, false, 'browser']);
  for (const b of [{ bg: 'sunset' }, { bg: 'paper' }, { bg: 'solid', bgColor: '#ffffff' }, { bg: 'solid', bgColor: '#000000' }, { bg: 'gradient', bgColor: '#ffee00', bgColor2: '#102040' }, { bg: 'image' }]) { const l = lookOf(look(b)); assert.ok(l.ink && l.soft, JSON.stringify(b)); }
  assert.notEqual(lookKey(cleanBrief({ capStyle: 'pop' })), lookKey(cleanBrief({}))); assert.equal(lookKey(cleanBrief({ story: 'x', length: 30 })), lookKey(cleanBrief({})), 'what does not change the picture does not cost a render');
});
test('documentation is read as words', async () => {
  const { links, read } = await import('../server/docs.mjs');
  assert.deepEqual(links('docs.example.com/start, https://a.b/c#x\nfile:///etc/passwd http://user:pw@x.y/ nonsense https://a.b/c'), ['https://docs.example.com/start', 'https://a.b/c']); assert.equal(links(Array.from({ length: 9 }, (_, i) => `https://d.e/${i}`).join(' ')).length, 4);
  const r = read('<html><head><title>Tidy &amp; you</title><style>p{}</style></head><body><nav><a href="/nav">Menu</a></nav><h1>Start</h1><p>Press <b>Enter</b> to add.</p><ul><li>One</li><li>Two</li></ul><script>alert(1)</script><a href="next.html#top">Next</a></body></html>', 'https://d.e/guide/index.html');
  assert.equal(r.title, 'Tidy & you'); assert.match(r.text, /^# Start\nPress Enter to add\.\n\n- One\n- Two/); assert.ok(!/alert|Menu|p\{\}/.test(r.text)); assert.ok(r.hrefs.includes('https://d.e/guide/next.html'));
});
test('lines come and go without losing footage', async () => {
  const { Projects } = await import('../server/store.mjs'), edit = await import('../server/edit.mjs'), f = film('professional'), p = Object.assign(Projects.create({ source: { kind: 'url', value: 'http://localhost', name: 'Tidy' }, brief: {} }), { scenes: f.scenes, script: f.script }), beats = () => p.script.scenes[0].beats, steps = () => beats().flatMap((b) => b.steps).join(), was = [steps(), beats().length, JSON.stringify(timeline(p))];
  edit.change(p.id, 'add', (x) => edit.addLine(x, '0.0')); assert.equal(beats()[1].say, ''); assert.equal(JSON.stringify(timeline(p).lines.filter((l) => l.text)), JSON.stringify(JSON.parse(was[2]).lines), 'a line without words takes no time');
  const long = timeline(p).dur; edit.change(p.id, 'pause', () => { beats()[1].pause = 2000; }); assert.equal(timeline(p).dur, long + 2000);
  for (let n = beats().length; n > 1; n--) edit.change(p.id, 'remove', (x) => edit.dropLine(x, `0.${n % 2 ? n - 1 : 0}`)); assert.equal(steps(), was[0], 'what was shown stays in the film'); edit.change(p.id, 'remove', (x) => edit.dropLine(x, '0.0')); assert.deepEqual([beats().length, beats()[0].say], [1, '']); assert.ok(timeline(p).dur > 0);
  assert.ok(edit.depth(p.id).undo > 3); while (edit.depth(p.id).undo) edit.undo(p.id); assert.deepEqual([steps(), beats().length, JSON.stringify(timeline(p))], was); edit.undo(p.id, true); assert.equal(beats().length, was[1] + 1); assert.throws(() => { for (;;) edit.undo(p.id, true); }, /nothing to redo/);
  edit.change(p.id, 'told', (x) => { x.brief.story = 'New words'; }); assert.equal(edit.undo(p.id).brief.story, 'New words', 'undo is for the cut, not for what was asked');
});
test('music makes room for the narrator', () => {
  const at = (pts, t) => Math.round(along(pts, t) * 100) / 100, pts = swell({ dur: 20000, lines: [{ at: 3000, dur: 2000 }, { at: 5600, dur: 1400 }, { at: 12000, dur: 1000 }] });
  assert.deepEqual([0, 1500, 3000, 5300, 7000, 9000, 12500, 16000, 20000].map((t) => at(pts, t)), [0, 1, 0.3, 0.3, 0.3, 1, 0.3, 1, 0]); assert.ok(pts.every((x, i) => !i || x[0] > pts[i - 1][0]));
  assert.ok(swell({ dur: 900, lines: [{ at: 0, dur: 900 }] }).every(([, k]) => k >= 0 && k <= 1)); assert.deepEqual([cleanBrief({ music: 'own', musicFile: '../x.mp3', musicVol: 900 }).musicFile, cleanBrief({ musicVol: 900 }).musicVol, cleanBrief({ music: 'x' }).music], ['', 100, 'auto']);
});
test('files the person hands over are checked', async () => {
  const { keepImage, adopt, assetsOf, unzip, INBOX } = await import('../server/files.mjs'), { existsSync, readFileSync } = await import('node:fs'), { deflateRawSync } = await import('node:zlib');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]), f = keepImage(png); assert.match(f, /^[0-9a-f]{12}\.png$/); assert.throws(() => keepImage(Buffer.from('<svg onload=alert(1)>')));
  const b = adopt('aaaaaaaaaaaa', cleanBrief({ bg: 'image', bgImage: f, outline: [{ text: 'One', image: f }, { text: 'Two', image: '0123456789ab.png' }] })); assert.ok(existsSync(join(assetsOf('aaaaaaaaaaaa'), f)) && !existsSync(join(INBOX, f))); assert.deepEqual(b.outline, [{ text: 'One', image: f }, { text: 'Two' }]);
  assert.equal(adopt('bbbbbbbbbbbb', cleanBrief({ bg: 'image', bgImage: '0123456789ab.png' })).bg, 'auto', 'a picture that is not there is not a backdrop');
  // What goes with the instructions: pictures and anything that is text. A web page is kept as its words.
  const { keepFile, texts, pictures } = await import('../server/files.mjs'), note = await keepFile(Buffer.from('<h1>Plan</h1><script>x</script><p>Start calm</p>'), 'C:\\me\\plan.html'.split('\\').at(-1)), shot = await keepFile(png, 'shot.png'); assert.equal(note.name, 'plan.html'); await assert.rejects(keepFile(Buffer.from('%PDF-1.7 x'), 'a.pdf'), /PDF could not be read/); await assert.rejects(keepFile(Buffer.from([0, 1, 255, 254]), 'a.bin'), /text files/);
  const w = adopt('cccccccccccc', cleanBrief({ files: [note, shot, { file: '0123456789ab.txt', name: 'gone' }, { file: '../x.txt' }], outline: [{ page: { id: 'S2', name: 'Week' } }] })); assert.deepEqual(w.files, [note, shot]); assert.equal(w.outline[0].page.id, 'S2'); assert.match(texts('cccccccccccc', w.files)[0].text, /# Plan\nStart calm/); assert.equal(pictures('cccccccccccc', w).length, 1);
  // A zip written by hand: what a project is made of, and what must never be unpacked.
  const entries = [['app/index.html', '<h1>Hi</h1>', 8], ['app/.env', 'KEY=1', 0], ['../evil.txt', 'x', 0], ['app/node_modules/x/i.js', 'x', 0], ['app/src/a.js', 'export {}', 0]], locals = [], cds = []; let at = 0;
  for (const [name, text, method] of entries) { const n = Buffer.from(name), raw = Buffer.from(text), data = method ? deflateRawSync(raw) : raw, h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(method, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); locals.push(h, n, data); cds.push(c, n); at += 30 + n.length + data.length; }
  const cd = Buffer.concat(cds), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  const zip = join(home, 'app.zip'), out = join(home, 'unzipped'); writeFileSync(zip, Buffer.concat([...locals, cd, end])); mkdirSync(out); const root = unzip(zip, out);
  assert.equal(root, join(out, 'app')); assert.equal(readFileSync(join(root, 'index.html'), 'utf8'), '<h1>Hi</h1>'); assert.ok(existsSync(join(root, 'src', 'a.js'))); for (const gone of [join(root, '.env'), join(root, 'node_modules'), join(home, 'evil.txt'), join(out, '..', 'evil.txt')]) assert.ok(!existsSync(gone), gone);
  writeFileSync(zip, 'not a zip'); assert.throws(() => unzip(zip, join(home, 'nothing')));
});
test('what an app misses is read from what it says', async () => {
  const { remedy, missing, complete, installOf } = await import('../server/provide.mjs'), { rmSync } = await import('node:fs'), code = join(home, 'needs'), put = (f, t) => { mkdirSync(join(code, f, '..'), { recursive: true }); writeFileSync(join(code, f), typeof t === 'string' ? t : JSON.stringify(t)); };
  put('package.json', { dependencies: { express: '4' } }); put('web/package.json', { devDependencies: { vite: '7' } }); put('pnpm-lock.yaml', ''); assert.equal(installOf(code), 'pnpm install'); rmSync(join(code, 'pnpm-lock.yaml'));
  assert.deepEqual(missing(`Error: Cannot find module 'express/lib/x'\nFailed to resolve import "@scope/a/b" from "src/x.js"\nCannot find module './own.js'\nCan't resolve '@/lib/mine'\nNo module named 'yaml.nodes'`), { js: ['express', '@scope/a'], py: ['yaml'] });
  const run = { start: 'npm run dev', install: 'npm ci', cwd: '' }, cure = (tail, did = new Set()) => remedy({ tail, run, code, did });
  assert.equal(cure("'vite' is not recognized as an internal or external command").run.also[0].command, 'npm install', 'packages that were never installed'); assert.equal(cure('sh: 1: pnpm: not found') != null, true);
  assert.equal(cure('npm error code ERESOLVE').run.install, 'npm ci --legacy-peer-deps'); assert.equal(cure('npm error `npm ci` can only install packages when your package.json and package-lock.json are in sync').run.install, 'npm install');
  assert.deepEqual(cure('/bin/sh: 1: python: not found').tools, ['python']); assert.equal(cure("ModuleNotFoundError: No module named 'cv2'").run.also[0].command, 'python -m pip install opencv-python'); assert.equal(cure("Cannot find module 'left-pad'").run.also[0].command, 'npm install --legacy-peer-deps left-pad');
  assert.equal(cure('npm error code ERESOLVE', new Set(['peer'])), null, 'no cure is tried twice'); assert.equal(cure('Segmentation fault'), null); assert.equal(cure("Cannot find module 'x; rm -rf ~'"), null, 'only what looks like a package is a package');
  put('.env.example', 'A=1'); const c = complete(code, { start: 'npm run dev', install: '' }); assert.match(c.run.install, /^npm install$/); assert.ok(c.notes.length === 1 && !complete(code, c.run).notes.length, 'settings are taken once');
});
test('a film never apologises', async () => {
  const { SORRY, keyName } = await import('../server/director.mjs');
  for (const t of ['The recording stops short here.', 'This demo could not show the mixer.', 'No controls were found.', 'The video was unable to open the menu.', 'The export could not be shown.']) assert.match(t, SORRY); for (const t of ['The video exports in seconds.', "You can't lose a draft.", 'Nothing is sent before you say so.', 'Find a file that was not saved.', 'Record a demo without leaving the app.']) assert.doesNotMatch(t, SORRY);
  assert.deepEqual(['ctrl + shift+n', 'f9', 'alt+F8', 'esc', 'rm -rf'].map(keyName), ['Control+Shift+N', 'F9', 'Alt+F8', 'Escape', '']);
});
test('a picture is read without an AI', async () => {
  const { pixels, words, shapes } = await import('../server/sight.mjs'), { execFileSync } = await import('node:child_process'), font = process.platform === 'win32' ? 'fontfile=C\\\\:/Windows/Fonts/segoeui.ttf' : 'font=Sans';
  const jpg = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0x30363b:s=800x400,drawtext=${font}:text='Channel rack':x=100:y=100:fontsize=16:fontcolor=white,drawbox=300:200:34:34:0x9fe070:fill`, '-frames:v', '1', '-q:v', '2', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1']);
  const pic = await pixels(jpg), text = await words(pic); assert.equal(text.length, 1); assert.match(text[0].name, /^Channel ?rack$/); assert.ok(Math.abs(text[0].rect[0] - 100) < 8 && Math.abs(text[0].rect[1] - 100) < 8); const [b] = shapes(pic, text); assert.ok(Math.abs(b[0] - 300) < 6 && Math.abs(b[2] - 34) < 12, `${b}`);
});

// ---------- A video worth watching ----------
const { frameOn, mentions, fitIn, winAt } = await import('../shared/timeline.js');
test('a close-up never saws the screen in half, and the voice is followed', () => {
  const size = [1440, 810], rows = Array.from({ length: 8 }, (_, i) => [`Row ${i}`, 60, 200 + i * 60, 1180, 40]), v = frameOn([1100, 260, 90, 36], size, 2, rows); assert.ok(v.z < 1.2, 'a table is shown whole');
  const free = frameOn([1100, 260, 90, 36], size, 2, [['Logo', 20, 20, 80, 30]]); assert.ok(free.z > 1.5 && Math.abs(free.x - 1145) < 720 / free.z && 296 < free.y + 405 / free.z - (810 / free.z) * 0.14, 'and the thing stays clear of the captions');
  const at = { at: 0, dur: 4000, gaps: [], text: 'Now the picker lists Downloads and Big Buck Bunny as well.' }, seen = [['Downloads', 10, 10, 90, 20], ['Big Buck Bunny (2008)', 10, 60, 300, 20], ['picker', 500, 60, 90, 20]], m = mentions(at, () => seen);
  assert.deepEqual(m.map((x) => x.name), ['Downloads', 'Big Buck Bunny (2008)'], 'names, not every word that happens to be on a button'); assert.ok(m[0].at > 800 && m[1].at > m[0].at);
});
test('a program that folds into a small window is not blown up', () => {
  const f = fitIn([360, 270], [1440, 810]); assert.ok(f.w <= 541 && Math.abs(f.w / f.h - 4 / 3) < 0.001); assert.deepEqual(fitIn([2880, 1620], [1440, 810]).k, 0.5); const t = { size: [1440, 810], wins: [[1000, 360, 270], [3000, 1440, 810]] }; assert.deepEqual([winAt(t, 500), winAt(t, 1500), winAt(t, 4000)], [null, [360, 270], null]);
});
test('the window is one thing from the title to the end', () => {
  const p = film('professional'); p.scenes.push({ ...p.scenes[0], id: 's2' }); p.script.scenes.push(structuredClone(p.script.scenes[0])); p.script.close.say = 'That is it.'; const tl = timeline(p);
  assert.deepEqual(tl.segs.map((g) => [g.trans, !!g.stays]), [[undefined, true], ['grow', true], ['stay', true], ['grow', false]]); assert.ok(tl.segs[0].reel.at(-1).shot === 's1' && tl.segs[0].reel.at(-1).b === 0, 'the title ends on the picture the film begins with'); assert.ok(camAt(tl.segs[2], tl.segs[2].dur).z < 1.05);
  p.brief = cleanBrief({ transition: 'fade' }); assert.ok(timeline(p).segs.every((g) => !g.stays));
});
test('a living picture goes on while somebody talks', () => {
  const p = film('professional', [9000, 9000]), t = (p.scenes[0].take = structuredClone(take)); t.steps[2].t3 = 10000; const g = timeline(p).segs[1], c = g.clips.find((x) => x.b === 10000); assert.ok(c && c.b - c.a === c.dur && c.dur > 2500);
});
test('a path on this computer never gets into the picture', async () => {
  const { publicLink } = await import('../shared/compose.js'), of = (kind, value) => publicLink({ kind, value }); assert.deepEqual([of('program', 'C:\\Users\\me\\App.lnk'), of('folder', '/home/me/app'), of('url', 'http://localhost:3000/'), of('url', 'http://192.168.1.4/x'), of('url', 'https://www.tidy.app/?key=1'), of('repo', 'https://me:pw@github.com/a/b')], ['', '', '', '', 'tidy.app', 'github.com/a/b']);
});
test('what is said fits what was done', async () => {
  const { contrary, repeats } = await import('../server/director.mjs'), off = [{ turned: 'off', name: 'Choose first' }]; assert.ok(contrary('Turn on Choose first so you can look.', off)); assert.equal(contrary('I turn Choose first off here.', off), ''); assert.ok(contrary('Sort into folders is already on.', [], [['Sort into folders', 'off']])); assert.equal(contrary('Sort into folders is on.', [], [['Sort into folders', 'on']]), '');
  const type = { do: 'type', on: 'textbox "Search"', text: 'Bunny' }; assert.equal(repeats([{ moves: [type] }, { moves: [{ do: 'click', on: 'x' }] }, { moves: [type] }]).length > 0, true); assert.equal(repeats([{ moves: [type] }, { moves: [{ ...type, text: 'Cat' }] }]).length, 0);
});
test('lines read in one go are cut apart where they belong', async () => {
  const { apportion, voiceprint, apart } = await import('../shared/wave.js'), { aloud } = await import('../server/voice/index.mjs'), rate = 24000, lines = ['One short line.', 'This one is a good deal longer than that, and it has a comma in it.', 'And the last.'], parts = [1, 4.2, 0.9], quiet = 0.4, d = new Float32Array(Math.round(rate * (6.1 + quiet * 3)));
  let at = 0; const say = (s, hz) => { for (let i = 0; i < s * rate; i++) d[Math.round(at * rate) + i] = 0.3 * Math.sin((i / rate) * 2 * Math.PI * hz) + 0.1 * Math.sin((i / rate) * 6 * Math.PI * hz); at += s; }; say(1, 200); at += quiet; say(2.2, 200); at += quiet; say(2, 200); at += quiet; say(0.9, 200);
  const cut = apportion({ rate, data: d }, lines); assert.deepEqual(cut.map((c, i) => Math.abs(c.data.length / rate - parts[i] - quiet) < 0.45), [true, true, true]); assert.equal(apportion({ rate, data: d }, ['a', 'b', 'c', 'd', 'e', 'f']), null);
  const v = voiceprint(cut[1]); assert.ok(Math.abs(v.pitch - 200) < 4); at = 0; d.fill(0); say(4, 300); assert.ok(apart(v, voiceprint({ rate, data: d })) > 1); assert.equal(aloud('4.8 MB/s of 1080p, 726 MB'), '4.8 megabytes per second of ten eighty p, 726 megabytes');
});

// ---------- The part that thinks about the viewer ----------
test('nothing is counted that nobody can see', async () => {
  const { invented, unfair, popOf } = await import('../server/director.mjs'), known = new Set(['13', '4.8']);
  assert.equal(invented('It has 13 seeds and four friends', known), undefined); assert.equal(invented('10,000 people use it', known), '10000'); assert.equal(invented('Three of 7', known), undefined);
  assert.match(unfair('Used by 500 teams', null, known), /500/); assert.equal(unfair('A dot that is a film', null, known), '');
  assert.equal(popOf('13 seeds.', known), '13 seeds'); assert.equal(popOf('99 seeds', known), ''); assert.equal(popOf('far too many words to read at once', known), '');
});
const told = (open = {}, beats = [{}, {}]) => { const p = film('youtube'); Object.assign(p.script.open, { cold: true, ...open }); beats.forEach((b, i) => Object.assign(p.script.scenes[0].beats[i], b)); return p; };
test('a film begins in the middle, with sound, and ends on the result', () => {
  const tl = timeline(told({}, [{ mood: 'quick' }, { mood: 'win', pop: 'pick one' }])), [open, g] = tl.segs; assert.ok(open.cold > 1200 && open.dur > open.cold && open.reel[0].b > open.reel[0].a && open.reel[0].v.length === 3);
  let at = 0; for (const r of open.reel) { assert.equal(r.at, at); assert.ok(r.dur > 0); at += r.dur; } assert.equal(at, open.dur, 'the opening has no hole');
  assert.equal(g.wins.length, 1); assert.ok(tl.fx.length > 2 && tl.fx.every((x, i) => x.at >= 0 && x.at <= tl.dur && (!i || x.at >= tl.fx[i - 1].at)));
  assert.deepEqual(timeline(film('youtube')).segs[0].cold, undefined);
});
test('a click that is the answer waits for its word', () => {
  const p = told({}, [{ cue: 'opens' }]), g = timeline(p).segs[1], word = captions(g.voice[0]).flatMap((c) => c.words).find((w) => w.w === 'opens.' || w.w === 'opens'); assert.ok(word && Math.abs(g.clicks[0].at - word.at) < 400, `${g.clicks[0].at} against ${word?.at}`);
  const q = timeline(told()).segs[1]; assert.ok(g.clicks[0].at > q.clicks[0].at + 500);
});
test('what takes long is shown whole, but fast', () => {
  const p = told(), t = (p.scenes[0].take = structuredClone(take)); t.steps[2] = { n: 3, do: 'wait', keep: true, t0: 6000, t1: 36000, t2: 36200 }; t.frames = [...t.frames.filter((x) => x < 6000), ...Array.from({ length: 300 }, (_, i) => 6000 + i * 100), 36000];
  const g = timeline(p).segs[1], c = g.clips.find((x) => x.b - x.a > 20000); assert.ok(c && c.dur < 7000 && c.dur > 2000, JSON.stringify(g.clips));
});
// ---------- Shorts ----------
const brief = (more = {}) => { const p = told({ show: ['1.1'] }, [{}, { mood: 'win' }]); p.brief = cleanBrief(presetOf('youtube-short')); p.script.close.say = 'And that is why'; p.script.close.voice = { dur: 1100, file: 'd.wav', gaps: [] }; return Object.assign(p, more); };
test('a phone platform brings the short style, and takes it away again', () => {
  const b = cleanBrief(presetOf('tiktok')); assert.ok(isShort(b)); assert.equal(b.capStyle, PHONE.capStyle); const back = cleanBrief({ ...b, ...presetOf('youtube', b) }); assert.ok(!isShort(back)); assert.equal(back.capStyle, USUAL.capStyle);
  assert.deepEqual(styled('launch', { style: 'youtube' }), { style: 'launch' }, 'captions somebody chose stay'); assert.ok(scenesFor(35, 'short') <= 3);
});
test('a short has no title card, no still moment, and ends where it began', () => {
  for (const durs of [[400, 400], [3000, 2500], [9000, 7000]]) {
    const p = brief(); p.script.scenes[0].beats.forEach((b, i) => { b.voice.dur = durs[i]; }); const tl = timeline(p), [open, g, close] = tl.segs; assert.ok(tl.short); assert.deepEqual(tl.segs.map((s) => s.kind), ['open', 'scene', 'close']);
    assert.ok(open.dur < 2000, 'the film is under way at once'); for (const s of [open, close]) { let at = 0; for (const r of s.reel) { assert.equal(r.at, at); assert.ok(r.dur > 0 && r.b > r.a); at += r.dur; } assert.equal(at, s.dur); }
    if (close.reel.length > 1) assert.equal(close.reel.at(-1).b, open.reel[0].a, 'the last picture runs into the first'); let at = 0; for (const c of g.clips) { assert.equal(c.at, at); at += c.dur; } assert.equal(at, g.dur);
    const cuts = [0, ...g.cam.filter((m) => m.jump || !m.slow).map((m) => m.from), ...g.clicks.map((c) => c.at), g.dur].sort((x, y) => x - y); for (let i = 1; i < cuts.length; i++) assert.ok(cuts[i] - cuts[i - 1] <= 2700, `something happens before ${cuts[i]}: ${JSON.stringify(g.cam)}`);
    for (let i = 1; i < g.cam.length; i++) assert.ok(g.cam[i].from >= g.cam[i - 1].to && g.cam[i].z >= 0.9); assert.ok(tl.cues.every((c) => c.words.length <= 4)); assert.ok(tl.subs.length <= tl.cues.length); assert.match(srt(tl), /Press the button,/);
  }
});
test('a pop-up is whole on a phone, and big words wait for all of theirs', async () => {
  const { closeOn, placeOn } = await import('../shared/timeline.js'); for (const size of [[1440, 810], [820, 1280]]) { const r = [size[0] / 2 - 220, 250, 440, 260], s = placeOn(1080, 1920, size, closeOn(r, size, [1080, 1920])); assert.ok(s.x + r[0] * s.z >= -1 && s.x + (r[0] + r[2]) * s.z <= 1081 && s.y + r[1] * s.z >= 0 && s.y + (r[1] + r[3]) * s.z < 1920 * 0.66, JSON.stringify(s)); }
  const p = brief(); Object.assign(p.script.scenes[0].beats[1], { say: 'It is a list. But it is done.', pop: 'it is done' }); const g = timeline(p).segs[1], w = captions(g.voice[1]).flatMap((c) => c.words).filter((x) => /^it$/i.test(x.w)); assert.ok(Math.abs((g.pops[0]?.at ?? 0) - w[1].at) < 400, `${g.pops[0]?.at} against ${w.map((x) => x.at)}`);
});
test('nothing that matters is ever cut off', async () => {
  const { whereIs, needs } = await import('../shared/compose.js'), { STYLES } = await import('../shared/options.js'), { cursorAt, sourceAt } = await import('../shared/timeline.js');
  // Names all over the window, some of them close to where things happen.
  const seen = [['Open the list', 280, 180, 90, 40], ['Inbox', 40, 180, 160, 20], ['The list opens here', 210, 170, 260, 24], ['Settings far to the right', 1180, 190, 220, 20], ['Pick one', 900, 600, 100, 40], ['A long row that goes on', 420, 610, 420, 20]];
  for (const size of [[1440, 810], [820, 1280]]) for (const [aspect, style] of [['16:9', 'youtube'], ['16:9', 'tutorial'], ['9:16', 'short'], ['9:16', 'youtube'], ['1:1', 'launch']]) {
    const p = told({ show: ['1.1'] }, [{}, { look: 'Pick one' }]), k = structuredClone(take), fit = (r) => (size[0] === 820 ? [r[0] * 0.55, r[1], r[2] * 0.55, r[3]] : r); k.size = size; k.cursor = k.cursor.map(([t, x, y]) => [t, size[0] === 820 ? x * 0.55 : x, y]);
    for (const s of k.steps) Object.assign(s, { ...(s.rect ? { rect: fit(s.rect) } : {}), ...(s.result ? { result: fit(s.result) } : {}), had: seen.map(([n, ...r]) => [n, ...fit(r)]), seen: seen.map(([n, ...r]) => [n, ...fit(r)]) }); p.scenes[0].take = k; p.brief = cleanBrief({ ...p.brief, aspect, style });
    const [W, H] = frameSize(aspect, 1080), tl = timeline(p), f = filmOf(p, tl, STYLES), g = tl.segs.find((x) => x.kind === 'scene');
    for (let t = 0; t < g.dur; t += 50) {
      const at = whereIs(f, g.at + t, W, H), c = cursorAt(k, sourceAt(g, t).t), [x, y] = at([c[0], c[1], 0, 0]), say = `${size} ${aspect} ${style} at ${t}`; assert.ok(x >= 0 && y >= 0 && x < W && y < H, `the pointer is in the picture, ${say}`);
      const still = g.cam.findLast((m) => m.from <= t); if (t > g.clicks[0].at + 400 && (still.slow || t >= still.to)) for (const [n, ...r] of k.steps[0].seen) { const [a, b, w, h] = at(r); assert.ok(b + h < 0 || b > H || a + w <= 1 || a >= W - 1 || (a > -2 && a + w < W + 2), `"${n}" is whole or gone, ${say}`); }
      for (const [id, n] of needs(f, g.at + t)) assert.ok(id === k.id && n >= 0 && n < k.frames.length);
    }
    for (let i = 1; i < g.lifts.length; i++) assert.ok(g.lifts[i].from >= g.lifts[i - 1].to, 'one thing is lifted at a time');
  }
});
test('a pop-up and a small word come forward whole', async () => {
  const { liftOf, panelOf } = await import('../shared/timeline.js'); for (const [frame, short] of [[[1920, 1080], false], [[1080, 1920], true]]) for (const size of [[1440, 810], [820, 1280]]) { const s = liftOf([100, 100, 58, 17], size, frame, short), q = panelOf([90, 200, 640, 333], size, frame, short); assert.ok(s > 1.5 && s * 58 < frame[0]); assert.ok(!q || (q * 640 <= frame[0] && q * 333 <= frame[1])); assert.equal(liftOf([0, 0, size[0], size[1]], size, frame, short), 0, 'a whole window is not lifted'); }
});
test('a render that fails says so and never hangs', async () => { const { start, halt } = await import('../server/ffmpeg.mjs'), { p, done } = start(['-f', 'image2pipe', '-c:v', 'mjpeg', '-i', 'pipe:0', '-f', 'null', '-']); await new Promise((r) => setTimeout(r, 300)); halt(p); await assert.rejects(Promise.race([done, new Promise((r) => setTimeout(r, 5000))])); });
test('the sounds are whole', async () => { const { SOUNDS, sound } = await import('../shared/sound.js'); for (const n of Object.keys(SOUNDS).length ? (Array.isArray(SOUNDS) ? SOUNDS : Object.keys(SOUNDS)) : []) { const s = sound(n, 24000); assert.ok(s.length > 500 && s.every((v) => Number.isFinite(v) && Math.abs(v) <= 1), n); assert.ok(Math.abs(s.at(-1)) < 0.02, `${n} ends quietly`); } });
test('waiting ends when it is seen, and says so when it is not', async () => {
  const { Recorder } = await import('../server/recorder.mjs'); if (!Recorder) return; const r = Object.create(Recorder.prototype), say = async (words, s) => { const rec = {}; Object.assign(r, { view: [1440, 810], at: Date.now(), look: async () => ({ items: words.map((name) => ({ role: 'text', name })) }) }); await r.until(s, rec); return rec.met; };
  assert.equal(await say(['All Done'], { for: 'done' }), 'words'); assert.equal(await say(['Busy'], { for: 'done', seconds: 0.6 }), 'no');
});
