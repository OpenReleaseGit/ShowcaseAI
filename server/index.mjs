// The studio's own small web server. It listens on this computer only and answers only the window it opened.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { JOBS, PRESETS, cleanBrief, recall, sticky } from '../shared/options.js';
import * as chatgpt from './ai/chatgpt.mjs';
import { connections, crew } from './ai/llm.mjs';
import * as openrouter from './ai/openrouter.mjs';
import { reveal, visit } from './browse.mjs';
import { cleanRun } from './director.mjs';
import * as edit from './edit.mjs';
import * as talk from './talk.mjs';
import { IMAGE_MOST, INBOX, SONG_MOST, adopt, assetsOf, keepFile, keepImage, keepSong, keepZip, pickFolder, pickProgram } from './files.mjs';
import * as library from './library.mjs';
import { piece } from './music.mjs';
import { cleanKit, keepSheet, keepThumb, publish, sheet, thumbOf, unpublish } from './publish.mjs';
import { announce, receive } from './render.mjs';
import { parse } from './source.mjs';
import { canStage, installed } from './stage.mjs';
import { Projects, Secrets, Settings, dirOf, tell, watch } from './store.mjs';
import * as studio from './studio.mjs';
import * as update from './update.mjs';
import * as voice from './voice/index.mjs';
import * as voicebox from './voice/voicebox.mjs';
import * as vm from './vm.mjs';

const WEB = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'web', 'dist'), TOKEN = process.env.SHOWCASE_TOKEN || randomBytes(24).toString('base64url');
const PORT = Number(process.env.PORT || 0) || (process.env.SHOWCASE_DESKTOP ? 0 : 8899);
const MIME = { '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json' };
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body ?? {})); };
const oops = (m, status = 400) => Object.assign(new Error(m), { status });
async function read(req) { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > 2e6) throw oops('Too large', 413); parts.push(c); } try { return n ? JSON.parse(Buffer.concat(parts)) : {}; } catch { throw oops('Bad request'); } }
// Something that is not words: a picture as it is.
async function blob(req, most) { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > most) throw oops('That file is too large.', 413); parts.push(c); } return Buffer.concat(parts); }
const same = (a) => a.length === TOKEN.length && timingSafeEqual(Buffer.from(a), Buffer.from(TOKEN));

// Files with parts, so films can be scrubbed.
function file(req, res, path, cache = 'no-store') {
  if (!existsSync(path) || !statSync(path).isFile()) return send(res, 404, { error: 'missing' });
  const { size } = statSync(path), head = { 'content-type': MIME[extname(path).toLowerCase()] || 'application/octet-stream', 'cache-control': cache, 'accept-ranges': 'bytes' }, r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!r || !size) { res.writeHead(200, { ...head, 'content-length': size }); return createReadStream(path).pipe(res); }
  const a = r[1] ? +r[1] : Math.max(0, size - +r[2]), b = r[1] && r[2] ? Math.min(+r[2], size - 1) : size - 1; if (a > b) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
  res.writeHead(206, { ...head, 'content-length': b - a + 1, 'content-range': `bytes ${a}-${b}/${size}` }); createReadStream(path, { start: a, end: b }).pipe(res);
}

// raw: the handler reads what was sent by itself, because it is a file and not JSON.
const routes = [], on = (m, p, h, raw) => routes.push([m, new RegExp(`^${p.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`), h, raw]);
const card = (p) => ({ id: p.id, name: p.name, state: p.state, stage: p.stage, updated: p.updated, source: p.source, film: p.film ? { dur: p.film.dur, at: p.film.at } : null, cover: !!studio.cover(p), colors: p.app?.colors, brief: { preset: p.brief.preset, aspect: p.brief.aspect, intent: p.brief.intent, length: p.brief.length } });
const full = (p) => { const { tour, ...rest } = p, app = p.kind === 'app' ? p : library.find(p.source); return { ...(p.kind === 'app' ? { videos: library.films(p).map(card) } : { library: app?.id }), ...rest, history: { ...edit.depth(p.id), last: edit.latest(p.id) }, talking: talk.busy(p.id), thumb: !!p.film && !!thumbOf(p), fresh: studio.fresh(p) && existsSync(p.film.file) }; };
// An app as the library shows it.
const shelf = (a) => ({ id: a.id, name: a.name, what: a.app?.tagline || a.app?.what || '', state: a.state, stage: a.stage, source: a.source, atlas: a.atlas, indexed: a.indexed, recipes: a.know?.flows.length || 0, videos: library.films(a).length, updated: a.updated });
const account = async () => ({ ...(await connections()), brain: Settings.get('brain', {}) });

on('GET', '/api/state', async () => ({ projects: Projects.list().filter((p) => p.kind !== 'app').map(card), apps: library.all().map(shelf), account: await account(), voice: await voice.status(), last: cleanBrief(recall(Settings.get('last', {}))), busy: studio.busy(), desk: canStage(), vm: await vm.status(), theme: Settings.get('theme', ''), update: update.status() }));
on('POST', '/api/source', ({ b }) => parse(b.text));
// Puts an app in the library and starts to index it. One that is there already is opened as it is.
on('POST', '/api/apps', ({ b }) => { const source = parse(b.source), was = library.find(source), a = library.ensure(source, b.brief); if (!was && b.name) a.name = String(b.name).slice(0, 60); if (was && b.brief) a.brief = cleanBrief({ ...a.brief, ...b.brief }); Projects.save(a); if (b.index && a.state === 'draft') { if (studio.busy()) a.state = 'new'; else studio.go(a.id, 'read'); Projects.save(a); } return { ...full(a), known: !!was }; });
on('POST', '/api/apps/:id/videos', ({ p }) => { const a = Projects.get(p.id); if (a.kind !== 'app') throw oops('No such app', 404); const s = library.starter(a), x = Projects.create({ ...s.more, source: a.source, brief: { ...cleanBrief(recall(Settings.get('last', {}))), ...Object.fromEntries(['context', 'docs', 'signin', 'audience', 'setup', 'own', 'vm'].map((k) => [k, s.brief[k]])) } }); if (x.brief.bg === 'image') x.brief.bg = 'auto'; x.name = a.name; x.state = 'draft'; if (a.atlas) { library.lend(a, 'wide', x); x.atlas = a.atlas; } if (a.know) x.know = structuredClone(a.know); Projects.save(x); return full(x); });
on('POST', '/api/projects/:id/enough', ({ p }) => { studio.enough(p.id); });
on('POST', '/api/projects', ({ b }) => { const p = Projects.create({ source: parse(b.source), brief: b.brief }); adopt(p.id, p.brief); if (b.name) p.name = String(b.name).slice(0, 60); if (b.draft) p.state = 'draft'; Projects.save(p); if (!b.draft) { Settings.set('last', sticky(p.brief)); if (!studio.busy()) studio.go(p.id, 'read'); } return full(p); });
const DOC_MOST = 40e6;
// Files the person hands over: a picture for a step of the outline or for the backdrop, the app as a zip, or a folder
// they point to in the computer's own dialog.
on('POST', '/api/assets', async ({ req, u }) => (u.searchParams.has('name') ? keepFile(await blob(req, DOC_MOST), u.searchParams.get('name')) : { file: keepImage(await blob(req, IMAGE_MOST)) }), true);
on('POST', '/api/projects/:id/assets', async ({ p, req, u }) => { Projects.get(p.id); const b = await blob(req, u.searchParams.has('name') ? DOC_MOST : IMAGE_MOST); return u.searchParams.has('name') ? keepFile(b, u.searchParams.get('name'), assetsOf(p.id)) : { file: keepImage(b, assetsOf(p.id)) }; }, true);
on('POST', '/api/projects/:id/music', async ({ p, req, u }) => { Projects.get(p.id); return keepSong(await blob(req, SONG_MOST), u.searchParams.get('name') || '', assetsOf(p.id)); }, true);
on('POST', '/api/upload', async ({ req, u }) => { const r = await keepZip(req, u.searchParams.get('name') || ''); return { ...parse(r.path), name: r.name, path: r.path }; }, true);
on('POST', '/api/folder', async () => { const path = await pickFolder(); if (path == null) throw oops('This computer has no folder dialog to offer. Type or paste the path of the folder instead.', 501); return { path }; });
// The programs in the Start menu, and the computer's own dialog for one that isn't there.
on('GET', '/api/programs', () => ({ can: canStage(), programs: canStage() ? installed() : [] }));
on('POST', '/api/program', async () => { const path = await pickProgram(); if (path == null) throw oops('This computer has no file dialog to offer. Paste the path of the program instead.', 501); return { path }; });
// The Windows feature behind the virtual machine. Windows asks for permission itself.
on('POST', '/api/vm/on', () => vm.enable());
on('GET', '/api/projects/:id', ({ p }) => full(Projects.get(p.id)));
// Films keep their own copy of what they need, so an app can leave the library without them. The finished MP4 stays in the
// Videos folder unless the person says it goes too, and one that another version still points at always stays.
on('DELETE', '/api/projects/:id', async ({ p, u }) => {
  const x = Projects.get(p.id), all = [...(x.kind === 'app' && u.searchParams.has('videos') ? library.films(x) : []), x];
  for (const y of all) {
    talk.stop(y.id); await studio.stop(y.id).catch((e) => console.error(e)); studio.forget(y.id); Projects.remove(y.id);
    if (u.searchParams.has('film') && y.film?.file && !Projects.list().some((z) => z.film?.file === y.film.file)) { unpublish(y); for (const f of [y.film.file, y.film.file.replace(/\.mp4$/, '.srt')]) rmSync(f, { force: true }); }
  }
});
on('POST', '/api/projects/:id/go', async ({ p, b }) => {
  const x = Projects.get(p.id); if (studio.busy()) throw oops('Another film is being made. Wait for it, or stop it first.', 409);
  if (b.ready) await studio.ready(p.id);
  if (b.run) x.app.run = cleanRun(b.run);
  if (Array.isArray(b.scenes)) studio.board(p.id, b.scenes);
  if (b.idea !== undefined) studio.choose(p.id, b.idea); if (b.front) x.front = true; if (x.state === 'draft' && x.kind !== 'app') Settings.set('last', sticky(x.brief)); if (b.remap) x.brief.remap = true; if (b.deep) x.brief.deep = true;
  return full(studio.go(p.id, b.from));
});
on('POST', '/api/projects/:id/stop', async ({ p }) => { await studio.stop(p.id); return full(Projects.get(p.id)); });
on('PUT', '/api/projects/:id/brief', ({ p, b }) => full(edit.change(p.id, edit.briefKey(b), (x) => { x.brief = adopt(p.id, cleanBrief({ ...x.brief, ...b })); })));
// What the person does to the app while they set it up by hand. It is passed on and forgotten.
on('POST', '/api/projects/:id/hand', async ({ p, b }) => { await studio.hand(p.id, b); });
// Words and titles, one at a time. at: "open", "close" or "scene.beat".
const idle = (id) => { if (studio.busy() === id) throw oops('Wait until this step is done.', 409); return Projects.get(id); };
on('POST', '/api/projects/:id/undo', ({ p, b }) => { idle(p.id); return full(edit.undo(p.id, !!b.redo)); });
on('PUT', '/api/projects/:id/name', ({ p, b }) => { const x = Projects.get(p.id), name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60); if (!name) throw oops('A video needs a name.'); x.name = name; x.named = true; return full(Projects.save(x)); });
on('POST', '/api/projects/:id/copy', async ({ p, b }) => { idle(p.id); if (b.preset && !Object.hasOwn(PRESETS, b.preset)) throw oops('There is no such platform.'); const n = await edit.copy(p.id, { preset: b.preset, again: !!b.again, name: b.name }); if (n.state === 'stopped' && !studio.busy()) studio.go(n.id); return full(n); });
// A line comes, goes or gets new words from the AI. at: "scene.line".
on('POST', '/api/projects/:id/line', async ({ p, b }) => {
  const x = idle(p.id); if (!x.script) throw oops('There is no script yet.');
  if (b.do === 'add') return full(edit.change(p.id, 'add', (y) => edit.addLine(y, b.at))); if (b.do === 'remove') return full(edit.change(p.id, 'remove', (y) => edit.dropLine(y, b.at)));
  if (b.do === 'reword') return full(await edit.reword(x, String(b.at), b.wish)); throw oops('There is no such change.');
});
// The text and the picture that go with the video.
on('PUT', '/api/projects/:id/kit', ({ p, b }) => { const x = idle(p.id); if (!x.kit) throw oops('Render the video first.', 409); x.kit = { ...cleanKit(b, x.kit), mine: true }; keepSheet(x); return full(Projects.save(x)); });
on('POST', '/api/projects/:id/kit', async ({ p }) => { const x = idle(p.id); if (!x.script) throw oops('There is no script yet.', 409); await publish(x, { ...studio.env, again: true }); return full(Projects.save(x)); });
on('GET', '/api/projects/:id/kit', ({ p }) => { const x = Projects.get(p.id); return { text: x.kit && x.script ? sheet(x) : '' }; });
on('POST', '/api/projects/:id/thumb', async ({ p, req }) => { const x = idle(p.id); keepThumb(x, await blob(req, IMAGE_MOST)); return full(Projects.save(x)); }, true);
on('PUT', '/api/projects/:id/line', ({ p, b }) => full(edit.change(p.id, `line ${b.at} ${Object.keys(b).join()}`, (x) => {
  const s = x.script; if (!s) throw oops('There is no script yet.'); if (studio.busy() === p.id) throw oops('Wait until this step is done.', 409); const t = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  if (b.at === 'open' || b.at === 'close') { for (const [k, n] of [['title', 40], ['line', 80], ['say', 400]]) if (b[k] != null) s[b.at][k] = t(b[k], n); if (b.say != null) s[b.at].voice = null; } else { const [i, j] = String(b.at).split('.').map(Number), sc = s.scenes[i]; if (!sc) throw oops('No such line'); if (b.title != null) sc.title = t(b.title, 48); if (b.say != null) { if (!sc.beats[j]) throw oops('No such line'); const say = t(b.say, 600); if (!say) throw oops('A line needs words. Use “Remove it” to take the line out.'); sc.beats[j].say = say; sc.beats[j].voice = null; } if (b.look != null) { if (!sc.beats[j]) throw oops('No such line'); sc.beats[j].look = t(b.look, 80); } if (b.pause != null) { if (!sc.beats[j]) throw oops('No such line'); sc.beats[j].pause = Math.round(Math.min(8000, Math.max(0, +b.pause || 0))); if (!sc.beats[j].pause) delete sc.beats[j].pause; } }
})));
on('PUT', '/api/projects/:id/scene/:scene', ({ p, b }) => full(edit.change(p.id, `off ${p.scene}`, (x) => { const s = x.scenes.find((k) => k.id === p.scene); if (!s) throw oops('No such scene', 404); if (b.off && x.scenes.filter((k) => !k.off).length < 2) throw oops('A film needs at least one scene.'); s.off = !!b.off; })));
on('PUT', '/api/projects/:id/scenes', ({ p, b }) => full(edit.change(p.id, 'scenes', () => studio.board(p.id, b.scenes))));
// The chat with the director. The answer can take a while, and can be called off.
on('POST', '/api/projects/:id/talk', async ({ p, b }) => { const x = idle(p.id); if (b.clear) { x.chat = []; return full(Projects.save(x)); } return full(await talk.say(p.id, b.text, { scene: b.scene })); });
on('POST', '/api/projects/:id/talk/stop', ({ p }) => { talk.stop(p.id); return full(Projects.get(p.id)); });
on('PUT', '/api/projects/:id/scene/:scene/step', ({ p, b }) => full(edit.change(p.id, `step ${p.scene} ${b.n}`, () => studio.trim(p.id, p.scene, +b.n, b.keep))));
on('GET', '/api/projects/:id/sitemap', ({ p }) => ({ text: studio.sitemap(Projects.get(p.id)) }));
on('GET', '/api/projects/:id/atlas', ({ p }) => studio.atlasOf(Projects.get(p.id)) || { screens: [], edges: [], dead: [], lessons: [] });
on('POST', '/api/projects/:id/scene/:scene/again', ({ p, b }) => full(studio.reshoot(p.id, p.scene, b.note, !!b.ready)));
on('POST', '/api/projects/:id/voice', ({ p }) => full(studio.revoice(p.id)));
on('POST', '/api/projects/:id/reveal', ({ p }) => { const f = Projects.get(p.id).film?.file; if (!f || !existsSync(f)) throw oops('The file has been moved or deleted. Render it again.', 404); reveal(f); });

on('POST', '/api/chatgpt', async () => { await chatgpt.signIn(); return account(); });
on('POST', '/api/chatgpt/cancel', async () => { await chatgpt.cancel(); });
on('DELETE', '/api/chatgpt', async () => { await chatgpt.signOut(); return account(); });
on('POST', '/api/openrouter', async ({ b }) => { if (b.key) await openrouter.useKey(b.key); else await openrouter.signIn(); return account(); });
on('POST', '/api/openrouter/cancel', () => openrouter.cancel());
on('DELETE', '/api/openrouter', () => { Secrets.set('openrouter', ''); return account(); });
on('GET', '/api/models', async () => { const c = await connections(); return { chatgpt: c.chatgpt.on ? (await chatgpt.models()).map((m) => ({ id: m.slug, name: m.displayName })) : [], openrouter: c.openrouter.on ? (await openrouter.models()).map(({ id, name }) => ({ id, name })) : [] }; });
on('GET', '/api/crew', () => crew());
// One choice for everything, or with job, the AI for one of the jobs.
on('PUT', '/api/brain', async ({ b }) => {
  const was = Settings.get('brain', {}) || {}, one = ['chatgpt', 'openrouter'].includes(b.provider) ? { provider: b.provider, ...(b.model ? { model: String(b.model) } : {}) } : null;
  if (b.job) { if (!JOBS.some(([id]) => id === b.job)) throw Object.assign(new Error('There is no such job.'), { status: 400 }); const jobs = { ...was.jobs }; if (one) jobs[b.job] = one; else delete jobs[b.job]; Settings.set('brain', { ...was, jobs }); } else Settings.set('brain', { ...one, ...(was.jobs ? { jobs: was.jobs } : {}) });
  return account();
});
on('POST', '/api/update', ({ b }) => update.update(!!b.force));
on('POST', '/api/update/check', () => (update.status().state === 'idle' ? update.check() : update.status()));
on('POST', '/api/update/look', () => update.look());
on('POST', '/api/update/seen', () => update.seen());
on('PUT', '/api/theme', ({ b }) => { Settings.set('theme', ['light', 'dark'].includes(b.theme) ? b.theme : null); });

on('GET', '/api/voice', async () => ({ ...(await voice.status()), choices: await voice.choices(), sayings: Settings.get('sayings', '') }));
on('PUT', '/api/voice', async ({ b }) => { if (b.sayings != null) Settings.set('sayings', String(b.sayings).slice(0, 4000)); if (b.provider) Settings.set('voice', { provider: b.provider === 'openrouter' ? 'openrouter' : 'local', voice: String(b.voice || ''), speed: Math.min(1.3, Math.max(0.75, +b.speed || 1)), ...(b.model ? { model: String(b.model) } : {}) }); return voice.status(); });
on('POST', '/api/voice/setup', async ({ b }) => { const say = { note: (text, part) => tell('voice', { text, part }) }; if (b.what === 'voicebox') await voicebox.setup(say); else await voice.setup(say); return voice.status(); });
on('GET', '/api/voice/sample', async ({ res }) => { const b = await voice.sample(); res.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'no-store' }); res.end(b); return false; });
const LINKS = { news: 'https://github.com/OpenReleaseGit/ShowcaseAI/releases', voicebox: 'https://github.com/jamiepine/voicebox/releases/latest', credits: 'https://openrouter.ai/settings/credits', chatgpt: 'https://chatgpt.com/settings/usage' };
on('POST', '/api/visit/:to', ({ p }) => { if (LINKS[p.to]) visit(LINKS[p.to]); });

const server = createServer(async (req, res) => {
  try {
    // Another site in the person's browser can reach this port too. It knows neither the name nor the token.
    const host = req.headers.host || ''; if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || (req.headers.origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.origin))) return send(res, 403, { error: 'no' });
    const u = new URL(req.url, `http://${host}`), path = u.pathname, key = u.searchParams.get('key');
    if (key && same(key)) { res.writeHead(302, { location: '/', 'set-cookie': `sc=${TOKEN}; HttpOnly; SameSite=Strict; Path=/` }); return res.end(); }
    const cookie = /(?:^|; )sc=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || req.headers['x-showcase'] || '';
    if (/^\/(api|media|render|live|film)\b/.test(path) && path !== '/render.html' && !same(cookie)) return send(res, 401, { error: 'Open ShowcaseAI from its own window.' });
    let m;
    if (path === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); res.write(':\n\n'); const off = watch((type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(type === 'project' ? full(data) : data)}\n\n`)), beat = setInterval(() => res.write(':\n\n'), 20e3); return req.on('close', () => { off(); clearInterval(beat); }); }
    if (path === '/live') { const gone = new AbortController(); res.on('close', () => gone.abort()); const x = await studio.live(+u.searchParams.get('after') || 0, gone.signal); if (gone.signal.aborted) return; if (!x) { res.writeHead(204); return res.end(); } res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-seq': String(x.seq) }); return res.end(x.buf); }
    if ((m = /^\/render\/([\w-]+)$/.exec(path)) && req.method === 'POST') { announce(m[1], +u.searchParams.get('n')); await receive(m[1], req); return send(res, 200, {}); }
    if ((m = /^\/media\/([0-9a-f]{12})\/(take\/[0-9a-f]{12}\/\d+\.jpg|voice\/[0-9a-f]{20}\.wav|map\/S\d+\.jpg|asset\/[0-9a-f]{12}\.(?:jpg|png|webp|mp3))$/.exec(path))) return file(req, res, join(dirOf(m[1]), m[2]), !/^(take|map)/.test(m[2]) || u.searchParams.get('v') ? 'private, max-age=31536000, immutable' : 'no-store');
    if ((m = /^\/media\/music\/([a-z]{2,12})$/.exec(path))) return file(req, res, await piece(m[1]), 'private, max-age=31536000, immutable');
    if ((m = /^\/media\/([0-9a-f]{12})\/thumb$/.exec(path))) return file(req, res, thumbOf(Projects.get(m[1])) || '', 'no-cache');
    if ((m = /^\/media\/inbox\/([0-9a-f]{12}\.(?:jpg|png|webp))$/.exec(path))) return file(req, res, join(INBOX, m[1]), 'private, max-age=31536000, immutable');
    if ((m = /^\/media\/([0-9a-f]{12})\/cover$/.exec(path))) return file(req, res, studio.cover(Projects.get(m[1])) || '', 'no-cache');
    if ((m = /^\/film\/([0-9a-f]{12})$/.exec(path))) return file(req, res, Projects.get(m[1]).film?.file || '');
    for (const [method, re, h, raw] of routes) if (method === req.method && (m = re.exec(path))) { const out = await h({ p: m.groups || {}, b: /^(POST|PUT)$/.test(method) && !raw ? await read(req) : {}, u, req, res }); if (out !== false) send(res, 200, out); return; }
    if (path.startsWith('/api')) return send(res, 404, { error: 'missing' });
    const f = normalize(join(WEB, path === '/' ? 'index.html' : decodeURIComponent(path))); if (!f.startsWith(WEB + sep)) return send(res, 404, {}); file(req, res, existsSync(f) ? f : join(WEB, 'index.html'), path.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-cache');
  } catch (e) { if (!e.status && e.name !== 'AbortError') console.error(e); if (!res.headersSent) send(res, e.status >= 400 && e.status < 500 ? e.status : 500, { error: e.message, code: e.code }); else res.end(); }
});

library.adopt(); vm.sweep();
// A film that was being made when the app closed can be picked up again.
for (const p of Projects.list()) if (p.state === 'working' || p.state === 'ask') { if (p.state === 'working') { p.state = 'stopped'; Projects.save(p); } }
update.start(studio.busy);
// The window flashes in the taskbar when a video is done or waits for the person, unless it is in front already.
if (process.env.SHOWCASE_DESKTOP) watch((type) => { if (type === 'ring') console.log('SHOWCASE_RING'); });
server.requestTimeout = 0;
server.listen(PORT, '127.0.0.1', () => {
  const base = `http://127.0.0.1:${server.address().port}`; Object.assign(studio.env, { base, token: TOKEN }); console.log(`SHOWCASE_URL ${base}/?key=${TOKEN}`);
  if (!process.env.SHOWCASE_DESKTOP && !process.env.SHOWCASE_NO_OPEN) visit(`${base}/?key=${TOKEN}`);
});
let leaving = false;
async function leave() { if (leaving) return; leaving = true; setTimeout(() => process.exit(0), 6000).unref(); await Promise.allSettled([studio.closeAll(), voice.stop()]); process.exit(0); }
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, leave);
// The desktop window holds this pipe open, and answers on it. When it closes, so does everything else.
if (process.env.SHOWCASE_DESKTOP) { createInterface({ input: process.stdin }).on('line', update.answer); process.stdin.on('end', leave); process.stdin.on('error', leave); }
