// Updates against a pretend GitHub and a pretend window.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'showcase-up-')), exe = randomBytes(300000), sha256 = createHash('sha256').update(exe).digest('hex');
let news = null, send = exe, cut = false;
const web = createServer((q, r) => {
  if (q.url === '/latest/download/update.json') { r.statusCode = news ? 200 : 404; return r.end(JSON.stringify(news)); }
  if (q.url !== '/download/v9.0.0/ShowcaseAI-Setup.exe') { r.statusCode = 404; return r.end(); }
  if (cut) { r.writeHead(200, { 'content-length': exe.length }); r.write(exe.subarray(0, 1000)); return setTimeout(() => r.destroy(), 20); }
  r.end(send);
});
await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
Object.assign(process.env, { SHOWCASE_HOME: join(home, 'docs'), SHOWCASE_STATE: join(home, 'state'), SHOWCASE_INSTALLED: '1', SHOWCASE_UPDATE_FEED: `http://127.0.0.1:${web.address().port}` });
const up = await import('../server/update.mjs'), { number } = await import('../desktop/number.mjs');
after(() => { web.close(); rmSync(home, { recursive: true, force: true }); });
const until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((ok) => setTimeout(ok, 10)); assert.ok(f(), JSON.stringify(up.status())); };
// The window: hears what the service prints and answers.
const asked = []; const log = console.log; let says = 'declined';
console.log = (x, ...more) => { if (!String(x).startsWith('SHOWCASE_UPDATE ')) return log(x, ...more); const f = x.split(' '); asked.push(f); setImmediate(() => up.answer(`${f[1]} ${says}`)); };

test('versions compare as numbers, and every release gets a higher one than the last', () => {
  assert.ok(up.newer('0.10.0', '0.9.9')); assert.ok(!up.newer('0.9.0', '0.9.0')); assert.ok(!up.newer('0.9.0', '0.10.0')); assert.ok(!up.newer('nightly', '0.1.0'));
  assert.equal(number('0.2.0', ['v0.1.1', 'v0.1.0', '']), '0.2.0'); assert.equal(number('0.2.0', ['v0.2.0', 'v0.2.9']), '0.2.10');
});

test('a release that says something odd about itself is no update', () => {
  const ok = { version: '9.0.0', size: 5, sha256 };
  assert.ok(up.clean(ok));
  for (const x of [null, [], { ...ok, version: '../9.0.0' }, { ...ok, size: 0 }, { ...ok, sha256: 'x' }]) assert.equal(up.clean(x), null);
});

test('a wrong, long, short or cut-off download is refused and never gets its final name', async () => {
  const from = { version: '9.0.0', size: exe.length, sha: sha256 }, dir = join(home, 'dl'), left = () => readdirSync(dir).filter((f) => f.endsWith('.exe'));
  send = Buffer.from(exe); send[5] ^= 1; await assert.rejects(up.download(from, dir), /did not match/);
  send = exe.subarray(0, 100); await assert.rejects(up.download(from, dir), /did not match/);
  send = Buffer.concat([exe, exe]); await assert.rejects(up.download(from, dir), /did not match/);
  cut = true; await assert.rejects(up.download(from, dir), /interrupted/); cut = false; send = exe;
  assert.deepEqual(left(), []);
  assert.deepEqual(readFileSync(await up.download(from, dir)), exe);
});

test('one click downloads and asks Windows; a video that is being made is waited for', async () => {
  let busy = true; up.start(() => busy);
  assert.equal((await up.check()).latest, ''); assert.equal(up.status().problem, '');
  news = { version: '9.0.0', size: exe.length, sha256 };
  assert.equal((await up.check()).latest, '9.0.0');
  up.update(); await until(() => up.status().state === 'ready');
  up.update(); assert.equal(up.status().state, 'ready'); assert.equal(asked.length, 0);
  // The person says no to Windows: nothing is lost, and it can be tried again.
  up.update(true); await until(() => up.status().state === 'ready' && up.status().error); assert.match(up.status().error, /permission/);
  assert.deepEqual(readFileSync(Buffer.from(asked[0][4], 'base64').toString()), exe); assert.equal(asked[0][2], sha256); assert.equal(asked[0][3], '9.0.0');
  busy = false; says = 'ok'; up.update(); await until(() => up.status().state === 'restarting');
});
