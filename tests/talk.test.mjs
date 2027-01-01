// The storyboard of a long film has enough scenes to fill it, and the director changes it when the person says so.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import { studio } from './help/film.mjs';

const page = new URL('./hole/index.html', import.meta.url), set = { do: 'click', on: 'button "Settings"', label: 'Open the settings' }, tab = (n, ...on) => [set, { do: 'click', on: `button "${n}"`, label: n }, ...on.map((x) => ({ do: 'show', on: `button "${x}"`, label: x }))];
export const script = (thin = []) => { let drafts = 0; return {
  read: { name: 'Hole', tagline: 'Fetch files', what: 'Hole downloads files.', ui: 'web', features: [] },
  plan: (told) => { thin.push(told); const all = [['The list', 'See what is coming in (20 seconds). Say "Everything lands here."', [{ do: 'show', on: 'button "Pause Ubuntu"', label: 'The downloads' }, { do: 'show', on: 'button "Pause Fedora"', label: 'The other one' }]], ['Where files go', 'Choose the folder.', tab('Downloads', 'Folder', 'Ask every time')], ['Speed', 'Set a limit.', tab('Speed', 'Limit', 'Schedule')], ['Search places', 'See who is asked.', tab('Search', 'Providers')], ['Safety', 'Show the block list.', tab('Security', 'Scan files', 'Block list')], ['The way out', 'Test the port.', tab('Connection', 'Port', 'Test port')], ['The helper', 'Show the model.', tab('Assistant', 'Model')], ['Its look', 'Show the theme.', tab('App', 'Theme', 'Start with Windows')]].map(([title, goal, moves], i) => ({ title, goal, seconds: i ? 25 : 12, moves }));
    return { name: 'Hole', tagline: 'Fetch files', story: { who: 'Mira', want: 'every download safe and in its place', hook: 'One folder, and nothing nasty in it.' }, question: { ask: 'Should the film end on the theme or on safety?', options: ['End on safety', 'Keep the theme'] }, scenes: drafts++ ? all : all.slice(0, 3) }; },
  talk: (told) => { const now = told.match(/PERSON: (.+)\n\nReply with/)[1], again = /That can't be used/.test(told);
    if (now === 'make it better') return { do: [], say: 'Better how?', ask: { options: ['Quicker', 'More detail'] } };
    if (/not cover the search/.test(now)) return { do: [{ do: 'remove', scene: 4 }, { do: 'avoid', what: 'the search settings' }, { do: 'change', scene: 5, moves: again ? tab('Security', 'Block list') : [{ do: 'click', on: 'button "Warp drive"' }] }], say: 'The search is out (S4), and safety is shorter now.', ask: null };
    return { do: [], say: again ? 'Hello. I changed nothing.' : 'I removed the settings.', ask: null };
  },
}; };
export const serve = async () => { const web = createServer((q, r) => { if (q.url === '/slow') return setTimeout(() => r.end('["Ubuntu","Debian","Fedora"]'), 500); r.setHeader('content-type', 'text/html'); r.end(readFileSync(page)); }); await new Promise((r) => web.listen(0, '127.0.0.1', r)); return { url: `http://127.0.0.1:${web.address().port}/`, close: () => { web.closeAllConnections(); web.close(); } }; };

test('a long film gets enough scenes, and the director changes them when asked', { timeout: 240e3 }, async () => {
  const thin = [], web = await serve(), s = await studio(script(thin)); try {
    let p = await s.call('/api/projects', 'POST', { source: web.url, brief: { length: 240, ask: true } }); p = await s.until(p.id); assert.equal(p.ask?.what, 'plan', p.error?.text); const at = `/api/projects/${p.id}`, say = (text, more) => s.call(`${at}/talk`, 'POST', { text, ...more });
    assert.match(thin[1], /these 3 scenes fill about \d+ of the 240 seconds/, 'too little for four minutes goes back'); assert.equal(p.scenes.length, 8);
    // No lines and no seconds in what a scene shows, a time of its own for each, and a screen of its own.
    assert.equal(p.scenes[0].goal, 'See what is coming in.'); assert.equal(p.scenes[0].say, 'Everything lands here.'); assert.ok(p.scenes[0].secs < p.scenes[1].secs); const ends = p.scenes.slice(1).map((x) => x.moves.at(-1).at); assert.equal(new Set(ends).size, 7, 'every scene ends somewhere else');
    assert.match(p.chat[0].text, /8 scenes, about \d:\d\d.*theme or on safety\?/); assert.deepEqual(p.chat[0].options, ['End on safety', 'Keep the theme']);
    // What is not clear is asked, and nothing changes.
    p = await say('make it better'); assert.deepEqual(p.chat.slice(1).map((m) => [m.who, m.text, m.options]), [['you', 'make it better', undefined], ['director', 'Better how?', ['Quicker', 'More detail']]]); assert.equal(p.scenes.length, 8);
    // What is clear is done, with presses that are in the index, and remembered.
    p = await say('lets not cover the search'); const m = p.chat.at(-1); assert.equal(m.text, 'The search is out, and safety is shorter now.'); assert.equal(m.did.length, 3); assert.deepEqual(p.scenes.map((x) => x.title), ['The list', 'Where files go', 'Speed', 'Safety', 'The way out', 'The helper', 'Its look']); assert.deepEqual(p.scenes[3].moves.filter((x) => x.on).map((x) => x.on), ['button "Settings"', 'button "Security"', 'button "Block list"']); assert.ok(p.scenes[3].moves.every((x) => x.at)); assert.equal(p.brief.skip, 'the search settings'); assert.equal(p.history.last, `talk ${m.id}`);
    // One step back takes all of it back, and one forward brings it again.
    p = await s.call(`${at}/undo`, 'POST', {}); assert.equal(p.scenes.length, 8); assert.equal(p.brief.skip, ''); assert.equal(p.chat.at(-1).undone, true); p = await s.call(`${at}/undo`, 'POST', { redo: true }); assert.equal(p.scenes.length, 7); assert.equal(p.chat.at(-1).undone, false);
    // Saying that something changed when nothing did is sent back.
    p = await say('hello'); assert.equal(s.brain.asked.filter((x) => x[1].startsWith('You are the director')).length, 5); assert.equal(p.chat.at(-1).text, 'Hello. I changed nothing.'); assert.equal(p.scenes.length, 7); assert.equal(p.talking, false);
    await assert.rejects(say('  '));
  } finally { await s.close(); web.close(); }
});
