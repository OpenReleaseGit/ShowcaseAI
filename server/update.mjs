// New versions, from the project's GitHub releases. This program looks for them, downloads the installer and checks it
// against the release's checksum. The window (desktop/update_windows.go) checks it again and runs it.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { STATE, tell } from './store.mjs';

const FROM = process.env.SHOWCASE_UPDATE_FEED || 'https://github.com/OpenReleaseGit/ShowcaseAI/releases'; // the setting is for tests
const EVERY = 10 * 60e3, RETRY = 3 * 60e3, AGAIN = 60e3, STALL = 60e3, DIR = join(STATE, 'update');
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
// Only a copy that was installed can be updated: the installer knows where it is.
const can = !!process.env.SHOWCASE_INSTALLED;

const parts = (v) => /^(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
export function newer(a, b) { const x = parts(a), y = parts(b), i = x && y ? x.findIndex((n, k) => n !== y[k]) : -1; return i >= 0 && x[i] > y[i]; }
// What a release says about its installer. Where to get it follows from the version, never from the file.
export function clean(r) { return parts(r?.version) && Number.isSafeInteger(r.size) && r.size > 0 && /^[0-9a-f]{64}$/.test(r.sha256) ? { version: r.version, size: r.size, sha: r.sha256 } : null; }

const s = { state: 'idle', latest: null, part: 0, error: '', checked: 0, problem: '', updated: process.env.SHOWCASE_UPDATED || '', failed: process.env.SHOWCASE_UPDATE_FAILED || '' };
let tried = 0, looking = null, file = '', busy = () => false;
export const status = () => ({ can, version: VERSION, state: s.state, latest: s.latest?.version || '', part: s.part, error: s.error, checked: s.checked, problem: s.problem, updated: s.updated, failed: s.failed });
const put = (x) => { Object.assign(s, x); tell('update', status()); return status(); };
const get = (url, signal) => fetch(url, { headers: { 'user-agent': 'ShowcaseAI' }, signal });

export function check() {
  return (looking ||= (async () => {
    tried = Date.now();
    try {
      const r = await get(`${FROM}/latest/download/update.json`, AbortSignal.timeout(15e3)).catch(() => { throw new Error('GitHub could not be reached.'); });
      // Releases from before the installer say nothing about themselves.
      if (!r.ok && r.status !== 404) throw new Error(`GitHub answered with an error (${r.status}).`);
      const found = r.ok ? clean(await r.json().catch(() => null)) : null;
      put({ latest: found && newer(found.version, VERSION) ? found : null, checked: Date.now(), problem: '' });
    } catch (e) { put({ problem: e.message }); } finally { looking = null; }
    return status();
  })());
}
// Someone is looking at the app: look too, unless that was just done.
export const look = () => (can && s.state === 'idle' && Date.now() - tried > AGAIN ? check() : status());
export const seen = () => put({ updated: '', failed: '' });

// Only a file of the right size and checksum gets its final name.
export async function download(from, dir, progress = () => {}) {
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const to = join(dir, `ShowcaseAI-Setup-${from.version}.exe`), h = createHash('sha256'), ac = new AbortController();
  let n = 0, timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(), STALL); }, wrong = () => Object.assign(new Error('The download did not match the release.'), { known: true });
  const fd = openSync(`${to}.part`, 'w');
  try {
    alive();
    const r = await get(`${FROM}/download/v${from.version}/ShowcaseAI-Setup.exe`, ac.signal);
    if (!r.ok) throw Object.assign(new Error(`The download failed (${r.status}).`), { known: true });
    for await (const c of r.body) {
      alive(); if (n + c.length > from.size) throw wrong();
      for (let at = 0; at < c.length;) at += writeSync(fd, c, at, c.length - at);
      h.update(c); n += c.length; progress(n / from.size);
    }
    if (n !== from.size || h.digest('hex') !== from.sha) throw wrong();
  } catch (e) {
    throw e.known ? e : new Error(e.code === 'ENOSPC' ? 'There is not enough free disk space.' : 'The download was interrupted. Try again.');
  } finally { clearTimeout(timer); closeSync(fd); }
  renameSync(`${to}.part`, to);
  return to;
}

// One click does it all. Only a video that is being made is waited for: then the update stays ready, and going on
// takes a second click, with force.
export function update(force) {
  if (!can) throw Object.assign(new Error('Updates come with the installed Windows app.'), { status: 400 });
  if (s.state === 'ready') { if (force || !busy()) install(); return status(); }
  if (s.state !== 'idle') return status();
  put({ state: 'downloading', part: 0, error: '' });
  (async () => {
    // A newer version may be out since the last look.
    await check(); if (s.problem) throw new Error(s.problem); if (!s.latest) return put({ state: 'idle' });
    let told = 0; const want = s.latest;
    file = await download(want, DIR, (part) => { if (part - told >= 0.01) { told = part; put({ part }); } });
    put({ state: 'ready', latest: want }); if (!busy()) await install();
  })().catch((e) => put({ state: 'idle', error: e.message }));
  return status();
}

const WHY = {
  declined: 'Windows needs your permission to update. Nothing was changed.',
  changed: 'The downloaded installer was changed or removed. Update again.',
  failed: 'The installer could not be started. Try again in a moment.',
};
const waiting = new Map();
// Asks the window to run the installer. It answers "<id> <result>", and closes the app itself once Windows agreed.
async function install() {
  put({ state: 'asking', error: '' });
  await new Promise((ok) => setTimeout(ok, 700)); // the page saves what is being typed
  const id = randomUUID(), said = await new Promise((ok) => { waiting.set(id, ok); console.log(`SHOWCASE_UPDATE ${id} ${s.latest.sha} ${s.latest.version} ${Buffer.from(file).toString('base64')}`); });
  if (said === 'ok') put({ state: 'restarting' }); else put({ state: said === 'changed' ? 'idle' : 'ready', error: WHY[said] || WHY.failed });
}
export function answer(line) { const [id, said] = line.trim().split(' '), ok = waiting.get(id); if (ok) { waiting.delete(id); ok(said); } }

export function start(isBusy) {
  busy = isBusy; if (!can) return;
  try { rmSync(DIR, { recursive: true, force: true }); } catch {} // the last update, used or not
  look(); setInterval(() => { if (Date.now() - tried >= (s.problem ? RETRY : EVERY)) look(); }, 15e3).unref();
}
