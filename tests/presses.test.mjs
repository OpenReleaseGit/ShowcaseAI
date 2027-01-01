// Menus, tabs and pages that take their time: all of it ends up in the index, every button with it, and from there a film
// is planned press by press. By the AI, whose presses are checked before the camera runs, or by the person, to the letter.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { studio } from './help/film.mjs';

process.env.SHOWCASE_HOME = mkdtempSync(join(tmpdir(), 'showcase-h-')); process.env.SHOWCASE_STATE = mkdtempSync(join(tmpdir(), 'showcase-s-'));
export const hole = async () => {
  const web = createServer((q, r) => { if (q.url === '/slow') return setTimeout(() => { r.setHeader('content-type', 'application/json'); r.end('["Ubuntu","Debian","Fedora"]'); }, 2200); r.setHeader('content-type', 'text/html'); r.end(q.url === '/favicon.ico' ? '' : readFileSync(new URL('./hole/index.html', import.meta.url))); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); return web;
};
const line = (say) => ({ beats: [[0, say]] });
test('a film is planned and recorded press by press', { timeout: 280e3 }, async () => {
  const web = await hole(); let drafts = 0; const moves = (on) => on.map((x) => ({ do: 'click', on: `button "${x}"`, label: `Opens ${x}` }));
  const s = await studio({
    read: { name: 'Hole', tagline: 'Fetch files', what: 'Hole downloads files. It is for anyone.', ui: 'web', features: [] },
    plan: () => ({ name: 'Hole', tagline: 'Fetch files', story: { who: 'someone', want: 'safe downloads' }, scenes: [{ title: 'Safe', goal: 'Show the block list.', moves: drafts++ ? moves(['Block list']) : moves(['Warp drive']), covers: [1] }, { title: 'Numbers', goal: 'Show the statistics.', moves: moves(['Connection']), covers: [2] }] }),
    write: { open: { title: 'Hole', line: 'Files, fetched', say: 'Is it safe?' }, close: { line: 'Fetch on', say: 'It is.' }, scenes: { Safe: line('The block list keeps bad files out.'), Numbers: line('And here is what came in today.') } },
  });
  try {
    await s.call('/api/voice', 'PUT', { provider: 'openrouter', model: 'test/voice', voice: 'one' });
    let a = await s.call('/api/apps', 'POST', { source: `http://127.0.0.1:${web.address().port}/`, index: true }); a = await s.until(a.id); assert.equal(a.state, 'done', a.error?.text);
    const map = await s.call(`/api/projects/${a.id}/atlas`), by = (n) => map.screens.find((x) => x.name === n), has = (n, ...on) => { assert.ok(by(n), `${n} is missing: ${map.screens.map((x) => x.name).join(', ')}`); for (const x of on) assert.ok(by(n).uses.some((u) => u.name === x), `${x} on ${n}`); };
    // Every tab of the settings, though nothing in them says that they are tabs, and though each takes a moment to fill.
    has('Settings: Downloads', 'Folder', 'Ask every time', 'Close'); has('Settings: Speed', 'Limit', 'Schedule'); has('Settings: Search', 'Providers'); has('Settings: Security', 'Scan files', 'Block list', 'Import'); has('Settings: Connection', 'Port', 'Test port'); has('Settings: Assistant', 'Model'); has('Settings: App', 'Theme', 'Start with Windows', 'Reset all', 'About this app');
    // The menus, one of them behind a button without a word on it, and what their entries open. The list only once it is there.
    has('File', 'Add torrent file', 'Statistics', 'Duplicate', 'Quit'); has('Statistics'); has('Columns'); has('Themes'); has('Transfers', 'Pause Ubuntu', 'Pause Fedora', 'sliders horizontal icon', 'Connection'); assert.deepEqual(by('File').uses.length, 4, 'a menu is what stands in it');
    assert.equal(new Set(map.screens.map((x) => x.name)).size, map.screens.length, 'every screen has a name of its own'); assert.ok(!map.screens.some((x) => x.hazy)); assert.ok(!map.edges.concat(map.dead).some((e) => /Delete|Quit|Duplicate|Pause|Reset|Import/.test(e.on)));
    const { text } = await s.call(`/api/projects/${a.id}/sitemap`); assert.match(text, /Tabs: Downloads, Speed, Search, Security, Connection, Assistant, App\n/); assert.match(text, /Tab "Security"\n +Buttons: Scan files, Block list, Import, Close/);

    // The maker wrote one step down press by press. The other is the AI's, and its first try named a button that is nowhere.
    const home = map.home, file = by('File').id, exact = [{ do: 'click', on: 'button "File"', at: home }, { do: 'click', on: 'button "Statistics"', at: file }];
    let v = await s.call(`/api/apps/${a.id}/videos`, 'POST', {}); await s.call(`/api/projects/${v.id}/brief`, 'PUT', { length: 20, size: 720, ask: true, outline: [{ text: 'Show that it is safe' }, { text: 'Then the numbers', moves: exact }] }); await s.call(`/api/projects/${v.id}/go`, 'POST', {}); v = await s.until(v.id); assert.equal(v.ask?.what, 'plan', v.error?.text);
    const sent = JSON.stringify(s.brain.asked); assert.ok(/EXACT PRESSES, in this order: click button/.test(sent) && /Warp drive.{0,12}, which is on no screen of the map/.test(sent), 'the planner hears what is wrong');
    assert.deepEqual(v.scenes[0].moves.map((m) => m.on), ['button "Settings"', 'button "Security"', 'button "Block list"'], 'the way there is put in'); assert.equal(v.scenes[0].moves[2].at, by('Settings: Security').id);
    assert.deepEqual(v.scenes[1].moves.map((m) => [m.do, m.on, m.mine]), exact.map((m) => [m.do, m.on, true])); assert.ok(v.scenes[1].exact);
    await s.call(`/api/projects/${v.id}/go`, 'POST', {}); v = await s.until(v.id); assert.equal(v.error, null); assert.ok(v.script, 'filmed and written, waiting at the cut'); const did = (i) => v.scenes[i].take.steps.filter((k) => k.keep).map((k) => k.name);
    assert.deepEqual(did(0), ['Settings', 'Security', 'Block list']); assert.deepEqual(did(1), ['File', 'Statistics']); assert.equal(s.brain.asked.filter((x) => /^You operate an app/.test(x[1])).length, 0, 'nobody had to be asked for the way');
  } finally { await s.close(); web.closeAllConnections(); web.close(); }
});
test('presses are followed over the index', async () => {
  const { blank, link } = await import('../server/atlas.mjs'), { directions, obey, rehearse, wayTo } = await import('../server/rehearse.mjs'), { cleanOutline } = await import('../shared/options.js'), { cleanMoves } = await import('../server/director.mjs');
  const u = (name, x) => ({ on: `button "${name}"`, role: 'button', name, done: 1, ...x }), s = (id, name, kind, uses) => ({ id, name, kind, on: 'S1', url: '/', uses, words: [], rows: [] }), a = blank(), [home, menu, box] = a.screens = [s('S1', 'Home', 'page', [u('File'), u('Play')]), s('S2', 'File', 'menu', [u('New song'), u('Sort by name')]), s('S3', 'New song', 'dialog', [u('Title', { on: 'textbox "Title"', role: 'textbox' }), u('Create')])]; a.home = 'S1';
  link(a, home, menu, 'button "File"'); link(a, menu, home, 'Escape', 'escape'); link(a, menu, box, 'button "New song"'); link(a, box, home, 'Escape', 'escape'); const c = (on) => ({ do: 'click', on: `button "${on}"` }), ons = (r) => r.moves.map((m) => m.on || m.key);
  assert.deepEqual(ons(rehearse(a, { at: 'S1', moves: [c('New song'), { do: 'type', on: 'textbox "Title"', text: 'Rain' }, c('Create'), c('Rain'), c('Play')] })), ['button "File"', 'button "New song"', 'textbox "Title"', 'button "Create"', 'button "Rain"', 'button "Play"'], 'what was typed is there afterwards, and a confirmed dialog is gone');
  const r = rehearse(a, { at: 'S3', moves: [c('Play'), c('Rewind')] }); assert.deepEqual(ons(r), ['Escape', 'button "Play"', 'button "Rewind"']); assert.deepEqual(r.gaps.map((g) => [g.on, g.at.id]), [['button "Rewind"', 'S1']]); assert.ok(r.moves[2].lost); assert.equal(wayTo(a, home, 'button "Create"').way.length, 2);
  assert.equal(directions(a, home, ['button "Create"', 'button "Play"']), 'button "Create" is on S3 "New song". The way there: click button "File", then click button "New song".');
  const made = obey([{ title: 'A', moves: [c('Play')], covers: [1] }], [{ text: 'Play it' }, { text: 'Make a new song', moves: [{ ...c('File'), at: 'S1' }, { ...c('New song'), at: 'S2' }] }]); assert.deepEqual(made.map((x) => [x.title, x.exact, x.at, x.moves.length]), [['A', undefined, undefined, 1], ['Make a new song', true, 'S1', 2]], 'a step nobody covered still gets its scene');
  assert.ok(!cleanMoves([{ ...c('Delete'), mine: true }])[0].mine, 'an AI cannot say that the person wanted it'); assert.ok(cleanMoves([{ ...c('Delete'), mine: true }], true)[0].mine); assert.deepEqual(cleanOutline([{ moves: [{ do: 'click', on: ' button "File" ', at: 'S1', evil: 1 }, { do: 'explode', on: 'x' }] }]), [{ text: '', moves: [{ do: 'click', on: 'button "File"', at: 'S1', label: '' }] }]);
});
