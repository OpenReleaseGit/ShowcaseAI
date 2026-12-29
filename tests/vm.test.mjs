// The virtual machine, as far as it can be proved without one: what goes in, the settings Windows gets, and a whole film
// made through the same two halves, with the far half running as an ordinary program on this computer.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { studio } from './help/film.mjs';

const home = mkdtempSync(join(tmpdir(), 'showcase-vm-')); Object.assign(process.env, { SHOWCASE_HOME: join(home, 'docs'), SHOWCASE_STATE: join(home, 'state') });
const { packOf, stateOf, wsb } = await import('../server/vm.mjs'), board = fileURLToPath(new URL('./board', import.meta.url)), fake = fileURLToPath(new URL('./help/stage.mjs', import.meta.url)), idOf = (map, re) => map.split('\n').find((l) => re.test(l))?.match(/^(S\d+)/)?.[1] || '';
const narrator = { provider: 'openrouter', model: 'test/voice', voice: 'one' }, left = (s) => { try { return readdirSync(join(s.home, 'state', 'vm')); } catch { return []; } };

test('only the program itself goes in', () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\Ann\\AppData\\Local', APPDATA: 'C:\\Users\\Ann\\AppData\\Roaming', SystemRoot: 'C:\\Windows', TEMP: 'C:\\Users\\Ann\\AppData\\Local\\Temp', PUBLIC: 'C:\\Users\\Public' }, of = (f) => { const r = packOf(f, env, 'C:\\Users\\Ann', win32); return [r.dir, r.file]; };
  assert.deepEqual(of('C:\\Program Files\\Acme\\Suite\\bin\\acme.exe'), ['C:\\Program Files\\Acme', 'Suite\\bin\\acme.exe']); assert.deepEqual(of('C:\\Users\\Ann\\AppData\\Local\\Programs\\Notes\\Notes.exe'), ['C:\\Users\\Ann\\AppData\\Local\\Programs\\Notes', 'Notes.exe']);
  assert.deepEqual(of('D:\\Work\\Ledger\\bin\\Ledger.exe'), ['D:\\Work\\Ledger', 'bin\\Ledger.exe']); assert.deepEqual(of('C:\\Users\\Ann\\Downloads\\tool\\tool.exe'), ['C:\\Users\\Ann\\Downloads\\tool', 'tool.exe']);
  // Loose in a folder that holds other things: the rest of that folder stays out of reach.
  for (const d of ['C:\\Users\\Ann\\Downloads', 'C:\\Users\\Ann\\Desktop', 'C:\\Users\\Ann', 'C:\\Users\\Ann\\OneDrive\\Desktop', 'C:\\Users\\Ann\\OneDrive\\Files', 'D:\\', 'D:\\Downloads', 'C:\\Users\\Public\\Desktop', 'C:\\Windows\\System32', 'C:\\Program Files', 'C:\\Users\\Ann\\AppData\\Local\\Temp', 'C:\\Users\\Ann\\Downloads\\']) assert.deepEqual(of(win32.join(d, 'tool.exe')), ['', 'tool.exe'], d);
});
test('what Windows is told', () => {
  const x = wsb([{ host: 'C:\\A & B', guest: 'C:\\In' }, { host: 'C:\\Out', guest: 'C:\\Out', write: true }], 'cmd.exe /c C:\\In\\start.cmd', 4096);
  assert.match(x, /<HostFolder>C:\\A &amp; B<\/HostFolder><SandboxFolder>C:\\In<\/SandboxFolder><ReadOnly>true</); assert.match(x, /C:\\Out<\/SandboxFolder><ReadOnly>false</); for (const k of ['ClipboardRedirection', 'AudioInput', 'VideoInput', 'PrinterRedirection']) assert.match(x, new RegExp(`<${k}>Disable<`));
  assert.equal(stateOf('Core', true, 0, 5), 'home'); assert.equal(stateOf('CoreSingleLanguage', false, 0, 5), 'home'); assert.equal(stateOf('Professional', false, 0, 5), 'off'); assert.equal(stateOf('Professional', true, 9, 5), 'restart'); assert.equal(stateOf('Professional', true, 4, 5), 'ready'); assert.equal(stateOf('ServerDatacenter', false, 0, 5), 'none');
});
test('a web app through the virtual machine', { timeout: 280e3 }, async () => {
  const s = await studio({ read: { name: 'Slate', tagline: 'Plan the week', what: 'Slate is a task board. It is for small teams.', ui: 'web', run: { start: 'static' }, features: [] },
    plan: (map) => ({ name: 'Slate', tagline: 'Plan the week', scenes: [{ title: 'Add a task', goal: 'Make a new task.', at: idOf(map, / "Board"[ :]/), moves: [{ do: 'click', on: 'button "New task"', label: 'Open the form' }, { do: 'type', on: 'textbox "Task name"', text: 'Call the printer', label: 'Name it' }, { do: 'click', on: 'button "Create"', label: 'Add it' }], end: 'Call the printer' }] }),
    write: { open: { title: 'Slate', line: 'Plan the week', say: 'This is Slate.' }, close: { line: 'Plan it', say: 'It is free.' }, scenes: { 'Add a task': { beats: [[0, 'Open the form.'], [1, 'Give it a name.'], [2, 'It lands on top.']] } } } }, { env: { SHOWCASE_VM: 'local' } });
  try {
    await s.call('/api/voice', 'PUT', narrator); assert.equal((await s.call('/api/state')).vm.state, 'ready'); let p = await s.call('/api/projects', 'POST', { source: board, brief: { length: 10, fps: 30, ask: false, vm: true } }); p = await s.until(p.id); assert.equal(p.state, 'done', `${p.error?.text} ${p.error?.tail || ''}`);
    assert.ok(p.log.some((l) => /Starting the virtual machine/.test(l.text)) && p.log.some((l) => /Opening it in the virtual machine/.test(l.text))); assert.ok(existsSync(p.film.file)); assert.equal(p.scenes[0].stuck, ''); assert.ok(p.scenes[0].take.frames.length > 10 && p.scenes[0].take.steps[0].popup);
    // The choice belongs to the app: the next video of it runs in there too.
    const a = await s.call(`/api/projects/${p.library}`); assert.equal(a.brief.vm, true); assert.equal((await s.call(`/api/apps/${a.id}/videos`, 'POST', {})).brief.vm, true);
    for (let i = 0; i < 40 && left(s).length; i++) await new Promise((r) => setTimeout(r, 250)); assert.deepEqual(left(s), [], 'the machine is gone afterwards');
  } finally { await s.close(); }
});
test('a program through the virtual machine', { timeout: 280e3 }, async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'showcase-p-')), 'Tidy'), exe = join(dir, 'tidy.exe'); mkdirSync(dir); writeFileSync(exe, 'MZ');
  const s = await studio({ pages: { name: 'Tidy Desktop', tagline: 'A short list', what: 'Tidy Desktop is a to-do list. It is for busy people.', features: [] }, plan: () => ({}), write: {} }, { env: { SHOWCASE_VM: 'local', SHOWCASE_STAGE: fake } });
  try { let a = await s.call('/api/apps', 'POST', { source: exe, index: true, brief: { vm: true } }); a = await s.until(a.id); assert.equal(a.state, 'done', a.error?.text); assert.ok(a.atlas.screens >= 2); assert.ok(a.log.some((l) => /virtual machine/.test(l.text))); } finally { await s.close(); }
});
test('without a virtual machine the reason is said', { timeout: 60e3, skip: process.platform === 'win32' }, async () => {
  const s = await studio({ read: { name: 'Slate', tagline: '', what: 'Slate is a board. It is for teams.', ui: 'web', run: { start: 'static' }, features: [] } });
  try { let p = await s.call('/api/projects', 'POST', { source: board, brief: { ask: false, vm: true } }); p = await s.until(p.id); assert.equal(p.state, 'failed'); assert.equal(p.error.code, 'no_vm'); assert.match(p.error.text, /Pro, Enterprise or Education/); } finally { await s.close(); }
});
