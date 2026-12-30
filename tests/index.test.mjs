// The index of an app: complete on an app with many screens, kept in the library, and brought up to date where the app
// has changed and nowhere else.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { studio } from './help/film.mjs';

process.env.SHOWCASE_HOME = mkdtempSync(join(tmpdir(), 'showcase-h-')); process.env.SHOWCASE_STATE = mkdtempSync(join(tmpdir(), 'showcase-s-'));
const maps = await import('../server/atlas.mjs'), { Camera } = await import('../server/camera.mjs');

// An office suite with more to it than any count would allow for: 36 pages, a pop-up on each, and 40 articles alike.
const NAMES = 'Invoices Orders Customers Products Stock Suppliers Payroll Holidays Meetings Rooms Projects Budgets Contracts Assets Tickets Surveys Goals Reviews Courses Badges Visitors Parcels Vehicles Trips Expenses Taxes Audits Risks Policies Recipes Menus Events Venues Speakers Sponsors Tours'.split(' ');
function office(state) {
  const page = (title, body, script = '') => `<!doctype html><title>${title} - Office</title><style>body{font:16px system-ui;margin:0}nav{padding:10px;background:#234}nav a{color:#fff;margin:8px}main{padding:20px}.tall{height:900px}dialog{padding:30px}</style><nav><a href="/">Home</a><a href="/help">Help</a><a href="/news/">News</a></nav><main><h1>${title}</h1>${body}</main><script>for(const b of document.querySelectorAll('[data-d]'))b.onclick=()=>document.getElementById('d').showModal();${script}</script>`;
  const one = (n) => page(n, `<p>All ${n.toLowerCase()} in one place</p><button data-d>New ${n} entry</button><button>Delete ${n}</button>${state.extra?.[n] || ''}<div class="tall"></div><button onclick="document.getElementById('o').textContent='${n} totals'">Show ${n} totals</button><p id="o"></p><dialog id="d" aria-label="New ${n} entry"><h2>New ${n} entry</h2><label>${n} name <input></label><button onclick="this.closest('dialog').close()">Cancel</button><button>Save</button></dialog>`);
  return createServer((q, r) => {
    const path = q.url.split('?')[0], n = NAMES.concat(state.more || []).filter((x) => x !== state.gone).find((x) => path === `/${x.toLowerCase()}`); state.hits = (state.hits || 0) + 1; r.setHeader('content-type', 'text/html');
    if (path === '/') return r.end(page('Home', NAMES.concat(state.more || []).filter((x) => x !== state.gone).map((x, i) => `<p class="c${i % 12}x">${x}: <a href="/${x.toLowerCase()}">Open ${x}</a></p>`).join('')));
    if (path === '/help') return r.end(page('Help', '<p>Ask the desk on the second floor.</p>')); if (path === '/news/') return r.end(page('News', Array.from({ length: 40 }, (_, i) => `<div><a class="n${i}" href="/news/${'abcdefghij'[i % 10]}${'klmn'[i >> 4 & 3]}-story-${'pqrs'[i & 3]}${i}">Story ${i}</a></div>`).join('')));
    if (path.startsWith('/news/')) return r.end(page(path.slice(6), '<article class="post"><h2 class="lead">Read on</h2><p class="by">By the desk</p><button class="like">Like it</button><p class="end">The end</p></article>')); if (n) return r.end(one(n)); r.statusCode = 404; r.end('<title>Not found</title><p>There is nothing here.</p>');
  });
}
test('everything is indexed, and later only what changed', { timeout: 280e3 }, async () => {
  const state = {}, web = office(state); await new Promise((r) => web.listen(0, '127.0.0.1', r)); const cam = await Camera.open(`http://127.0.0.1:${web.address().port}/`); try {
    const a = maps.blank(), saved = []; let t = Date.now(); const first = await maps.explore(cam, { atlas: a, onSave: () => saved.push(a.screens.length) }), took = Date.now() - t, by = (n) => a.screens.find((s) => s.kind === 'page' && s.name === n);
    for (const n of NAMES) assert.ok(by(n), n); assert.equal(a.screens.filter((s) => s.kind === 'dialog').length, NAMES.length, 'the pop-up of every page'); assert.ok(a.full && a.left === 0); assert.ok(saved.length > 10, 'saved as it goes');
    assert.ok(a.screens.filter((s) => /^\/news\/./.test(s.url)).length <= 4, 'pages of one kind are not all visited'); assert.ok(!a.edges.concat(a.dead).some((e) => /Delete|Save/.test(e.on))); assert.ok(by('Trips').uses.find((u) => u.on === 'button "Show Trips totals"')?.done, 'below the fold too');
    // Two levels: a line for each screen, and the detail of those that are asked for.
    by('Trips').what = 'plan and approve travel'; const top = maps.index(a), all = maps.write(a), two = maps.view(a, [by('Trips').id], 9000); assert.match(top, /\/trips "Trips" = plan and approve travel >S\d+ \+\d/); assert.ok(top.length < all.length * 0.62, `${top.length} of ${all.length}`); assert.ok(two.length < 9600 && /IN DETAIL\nS\d+ \/trips/.test(two.replace(/IN DETAIL\n[\s\S]*?(S\d+ \/trips)/, 'IN DETAIL\n$1')) && /i"Trips name"/.test(two) && !/i"Taxes name"/.test(two));
    assert.match(all, /b"Delete Trips"~/); assert.ok(maps.holds(a, ['click "New Trips entry"', 'type into "Trips name"'])); assert.ok(!maps.holds(a, ['click "New Rockets entry"']));
    // The app changes: one page has a new button, one is new, one is gone.
    const ids = Object.fromEntries(a.screens.map((s) => [s.name + s.kind, s.id])); state.extra = { Orders: '<button onclick="this.after(\'Sorted by date\')">Sort by date</button>' }; state.more = ['Rockets']; state.gone = 'Taxes'; await cam.go('/'); t = Date.now(); const next = await maps.explore(cam, { atlas: a, check: true }), again = Date.now() - t;
    assert.deepEqual(next.changed.map((id) => a.screens.find((s) => s.id === id).name).sort(), ['Home', 'Orders']); assert.deepEqual(next.added.map((id) => a.screens.find((s) => s.id === id).name), ['Rockets', 'New Rockets entry']); assert.deepEqual(next.gone.map((g) => g.name).sort(), ['New Taxes entry', 'Taxes']);
    assert.ok(next.tried < 10, `tried ${next.tried}`); assert.ok(first.tried > 100); for (const s of a.screens) if (ids[s.name + s.kind]) assert.equal(s.id, ids[s.name + s.kind], 'a screen keeps its number'); assert.equal(by('Trips').what, 'plan and approve travel');
    console.log(`indexed in ${Math.round(took / 1000)} s with ${first.tried} tries, checked in ${Math.round(again / 1000)} s with ${next.tried}. ${a.screens.length} screens: ${all.length} letters whole, ${top.length} as an index`);
    // Nothing is what it was: it could be the wrong app, a closed door, so what is known stays.
    state.gone = ''; const away = office({}); web.closeAllConnections(); web.removeAllListeners('request'); web.on('request', (q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Sign in</title><h1>Sign in</h1><input type="password" aria-label="Password"><button>Go on</button>'); }); away.close(); const n = a.screens.length, shut = await maps.explore(cam, { atlas: a, check: true }); assert.ok(shut.away && a.screens.length >= n);
  } finally { await cam.close(); web.close(); }
});

const board = fileURLToPath(new URL('./board', import.meta.url)), asks = (s, how) => s.brain.asked.filter((x) => x[0] === 'chat' && x[1].startsWith(how)).length;
test('a first look is quick, opens every page once and leaves the rest to the videos', { timeout: 120e3 }, async () => {
  const web = office({}); await new Promise((r) => web.listen(0, '127.0.0.1', r)); const cam = await Camera.open(`http://127.0.0.1:${web.address().port}/`); try {
    const a = maps.blank(), t = Date.now(), r = await maps.explore(cam, { atlas: a, quick: true }), took = Date.now() - t, pages = a.screens.filter((s) => s.kind === 'page');
    for (const n of NAMES) assert.equal(pages.filter((s) => s.name === n).length, 1, n); assert.ok(r.tried < 20 && took < 45e3, `${r.tried} tries in ${took} ms`); assert.ok(pages.filter((s) => /^\/news\/./.test(s.url)).length <= 2, 'one of each kind'); assert.ok(a.full); assert.ok(!a.edges.concat(a.dead).some((e) => /Delete|Save/.test(e.on)));
    assert.match(maps.write(a), /b"New Trips entry" /, 'what was not tried is on the map all the same'); assert.match(maps.sitemap(a, { name: 'Office' }), /- \*\*Trips\*\*\. Opened with "Open Trips"\n +Buttons: New Trips entry/);
    // A video comes across something the first look left out.
    await cam.go('/trips'); const was = await cam.look(), x = was.items.find((i) => i.name === 'New Trips entry'); await cam.step({ do: 'click', ref: x.ref, name: x.name, role: x.role }); const n = a.screens.length, [s, fresh] = maps.meet(a, was, 'button "New Trips entry"', await cam.look()); assert.ok(fresh && s.kind === 'dialog' && a.screens.length === n + 1); assert.ok(a.edges.some((e) => e.to === s.id && e.on === 'button "New Trips entry"'));
  } finally { await cam.close(); web.close(); }
});
test('an app is added once and videos are made from it', { timeout: 280e3 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'showcase-app-')); cpSync(board, dir, { recursive: true });
  const s = await studio({ read: { name: 'Slate', tagline: 'Plan the week', what: 'Slate is a task board. It is for small teams.', ui: 'web', run: { start: 'static' }, features: [] }, learn: { summary: 'Tasks go on a board.', flows: [{ name: 'Create a task', at: 'S1', steps: ['click "New task"', 'type into "Task name"', 'click "Create"'], result: 'The task is on the board' }, { name: 'Fly', steps: ['click "Launch the rocket"'] }], terms: [], avoid: [] }, plan: { name: 'Slate', tagline: 'Plan', scenes: [{ title: 'Add', goal: 'Add a task.', at: 'S1', moves: [{ do: 'click', on: 'button "New task"' }] }] } });
  try {
    let a = await s.call('/api/apps', 'POST', { source: dir, index: true }); assert.ok(!a.known); a = await s.until(a.id); assert.equal(a.ask?.what, 'run', a.error?.text); await s.call(`/api/projects/${a.id}/go`, 'POST', { run: a.app.run }); a = await s.until(a.id); assert.equal(a.state, 'done', a.error?.text);
    assert.equal(a.stage, 'explore'); assert.ok(a.atlas.full && a.atlas.screens >= 6 && a.atlas.controls > 10); assert.deepEqual(a.know.flows.map((f) => f.name), ['Create a task'], 'a recipe that names what is not there is not kept');
    const again = await s.call('/api/apps', 'POST', { source: dir, index: true }); assert.ok(again.known); assert.equal(again.id, a.id); let st = await s.call('/api/state'); assert.deepEqual([st.apps.length, st.projects.length, st.apps[0].name, st.apps[0].videos], [1, 0, 'Slate', 0]);
    // A video knows the app from the start.
    let v = await s.call(`/api/apps/${a.id}/videos`, 'POST', {}); assert.deepEqual([v.state, v.library, v.name], ['draft', a.id, 'Slate']); await s.call(`/api/projects/${v.id}/go`, 'POST', {}); v = await s.until(v.id); assert.equal(v.ask?.what, 'plan', v.error?.text); assert.ok(v.log.some((l) => /Starting from the index/.test(l.text))); assert.equal(asks(s, 'You study an app'), 1); assert.equal(asks(s, 'You prepare product demo films'), 1); const known = asks(s, 'You label the screens');
    assert.equal((await fetch(`${s.base}/media/${v.id}/map/${a.atlas.home}.jpg`, { headers: { 'x-showcase': 'test' } })).status, 200);
    // The code changes: a video still starts from the index at once. The app's own page is where it is checked again.
    const f = join(dir, 'index.html'), html = readFileSync(f, 'utf8'); writeFileSync(f, html.replace(/(<button[^>]*>\+? ?New task<\/button>)/, '$1<button onclick="this.after(1)">Sort by date</button>')); assert.notEqual(readFileSync(f, 'utf8'), html);
    let w = await s.call(`/api/apps/${a.id}/videos`, 'POST', {}); await s.call(`/api/projects/${w.id}/go`, 'POST', {}); w = await s.until(w.id); assert.equal(w.ask?.what, 'plan', w.error?.text); assert.ok(w.log.some((l) => /The code has changed/.test(l.text)) && w.log.some((l) => /Starting from what is known/.test(l.text)), JSON.stringify(w.log.map((l) => l.text))); assert.equal(asks(s, 'You label the screens'), known, 'known screens are not labelled again');
    await s.call(`/api/projects/${a.id}/go`, 'POST', { from: 'read' }); a = await s.until(a.id); assert.equal(a.state, 'done', a.error?.text); assert.ok(a.log.some((l) => /changed, 0 new, 0 gone/.test(l.text)), JSON.stringify(a.log.map((l) => l.text))); const map = await s.call(`/api/projects/${a.id}/atlas`); assert.ok(map.screens[0].uses.some((u) => /Sort by date/.test(u.on) && u.done), 'the library has it too');
    st = await s.call('/api/state'); assert.equal(st.apps[0].videos, 2); await s.call(`/api/projects/${a.id}`, 'DELETE'); assert.equal((await s.call(`/api/projects/${v.id}`)).state, 'ask', 'videos outlive their app');
  } finally { await s.close(); }
});
