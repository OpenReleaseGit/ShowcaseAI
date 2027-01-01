// The chat with the director. The person says what they want in their own words, the director changes the storyboard, or
// asks back when it could be meant in more than one way. Every press it plans is looked up in the index first, and each
// answer's changes can be taken back as one.
import { filmSecs, secsOf } from '../shared/options.js';
import { think } from './ai/llm.mjs';
import * as maps from './atlas.mjs';
import * as director from './director.mjs';
import * as edit from './edit.mjs';
import { ideaText } from './muse.mjs';
import { rehearseAll, same } from './rehearse.mjs';
import { Projects, uid } from './store.mjs';
import { atlasOf, board } from './studio.mjs';

const { str } = director, oops = (m, status = 400) => Object.assign(new Error(m), { status }), MOST = 80, ROOM = 30000, clock = (n) => `${Math.floor(n / 60)}:${String(Math.round(n) % 60).padStart(2, '0')}`;
const plain = (s) => s.replace(/\s*\(?\bS\d+\b\)?/g, ''); // the numbers of the map mean nothing to a person
const talks = new Map();
export const busy = (id) => talks.has(id);
export const stop = (id) => talks.get(id)?.abort(new Error('stopped'));

// Carries out what the director decided, on a copy. Scenes are meant by the numbers they had when it was asked, which order
// holds as ids, so that it still fits when the person moved something meanwhile.
export function carry(scenes, ops, { order = scenes.map((s) => s.id), style, length = 0 } = {}) {
  let out = scenes.map((s) => ({ ...s })); const did = [], touched = new Set(), put = {}, lines = [], last = {}, by = (n) => out.find((s) => s.id === order[n - 1]), named = (s) => `“${s.title}”`;
  const into = (s, o) => {
    if (o.title) s.title = str(o.title, 48); if (o.goal) { const d = director.deed(o.goal); s.goal = d.goal; if (d.say && o.say == null) s.say = d.say; } for (const k of ['why', 'because', 'open', 'say', 'end']) if (o[k] != null) s[k] = str(o[k], 300); if (/^S\d{1,5}$/.test(o.at || '')) s.at = o.at; else if (o.at === '') s.at = '';
    if (Array.isArray(o.moves)) { const was = s.moves || []; s.moves = director.cleanMoves(o.moves).map((m) => (was.some((x) => x.mine && same(x, m)) ? { ...m, mine: true } : m)); if (o.at == null && s.moves[0]?.at) s.at = s.moves[0].at; if (!o.seconds) delete s.secs; }
    if (+o.seconds > 0) s.secs = director.fitting(o.seconds, s, style); touched.add(s.id);
  };
  const place = (s, after) => { const key = after ?? 'end', from = last[key] || order[after - 1], i = after === 0 && !last[key] ? 0 : from ? out.findIndex((x) => x.id === from) + 1 : out.length; out.splice(i < 1 && after !== 0 ? out.length : i, 0, s); last[key] = s.id; };
  for (const o of ops) {
    const s = by(+o.scene), after = o.after == null || !Number.isInteger(+o.after) || +o.after > order.length ? undefined : Math.max(0, +o.after);
    if (o.do === 'change' && s) { into(s, o); did.push(`Changed ${named(s)}`); }
    else if (o.do === 'add') { const n = { id: uid(), title: '', goal: '', why: '', at: '', end: '', moves: [] }; into(n, o); if (!n.title || !(n.goal || n.moves.length)) continue; n.goal ||= n.title; place(n, after); did.push(`Added ${named(n)}`); }
    else if (o.do === 'remove' && s) { out = out.filter((x) => x !== s); did.push(`Removed ${named(s)}`); }
    else if (o.do === 'move' && s && after !== undefined && after !== +o.scene) { out = out.filter((x) => x !== s); place(s, after); did.push(`Moved ${named(s)}`); }
    else if (o.do === 'hide' && s) { s.off = true; did.push(`Took ${named(s)} out of the film`); }
    else if (o.do === 'show' && s) { s.off = false; did.push(`Put ${named(s)} back into the film`); }
    else if (o.do === 'avoid' && str(o.what, 200)) { put.skip = [put.skip, str(o.what, 200)].filter(Boolean).join('; '); did.push(`Will stay away from: ${str(o.what, 200)}`); }
    else if (o.do === 'length' && +o.seconds >= 10 && Math.round(+o.seconds) !== length) { put.length = Math.min(600, Math.round(+o.seconds)); did.push(`The video should now be about ${clock(put.length)} long`); }
    else if (o.do === 'line' && str(o.say) && /^(open|close|\d+\.\d+)$/.test(o.at || '')) { lines.push({ at: o.at, say: str(o.say, 600) }); did.push(o.at === 'open' ? 'Changed the first line' : o.at === 'close' ? 'Changed the last line' : `Changed a line in scene ${o.at.split('.')[0]}`); }
  }
  return { scenes: out, did: [...new Set(did)], touched, put, lines };
}
const sheet = (p) => p.scenes.map((s, i) => `SCENE ${i + 1} "${s.title}", about ${secsOf(s, p.brief.style)} seconds${s.off ? ', NOT IN THE FILM' : ''}${s.take ? (s.stale ? ', recorded but changed since' : ', recorded') : ''}${s.exact ? ', THE PERSON PICKED EVERY PRESS THEMSELVES' : ''}${s.stuck ? `, could not be recorded: ${s.stuck}` : ''}\n${JSON.stringify({ goal: s.goal, because: s.because || undefined, why: s.why || undefined, open: s.open || undefined, say: s.say || undefined, at: s.at || undefined, moves: (s.moves || []).map(({ mine, ...m }) => (mine ? { ...m, by: 'the person' } : m)), end: s.end || undefined })}`).join('\n');
const spoken = (p) => (p.script ? `\n\nTHE WORDS THAT ARE SPOKEN\n${[['open', p.script.open?.say], ...p.script.scenes.flatMap((s, i) => s.beats.map((b, k) => [`${i + 1}.${k + 1}`, b.say])), ['close', p.script.close?.say]].filter((x) => x[1]).map(([at, t]) => `${at}: ${t}`).join('\n')}` : '');
const CLAIM = /\bI(?:['’]ve| have)? (?:just )?(?:changed|added|removed|moved|cut|dropped|replaced|rewrote|rewritten|updated|shortened|swapped)\b(?! nothing| no\b)/i;

async function answer(p, text, scene, signal) {
  const atlas = atlasOf(p), known = new Set((atlas?.screens || []).map((x) => x.id)), order = p.scenes.map((s) => s.id), open = order.indexOf(scene) + 1, style = p.brief.style; let look = [];
  // Of a big app the AI sees one line for each screen and the scenes' own screens in full. It may ask for others, once.
  for (let round = 0; ; round++) {
    const ids = [...new Set([...look, ...p.scenes.flatMap((s) => [s.at, ...(s.moves || []).map((m) => m.at)])].filter((x) => known.has(x)))], map = atlas ? maps.view(atlas, ids, Math.max(ROOM, ids.length * 700)) : '';
    const r = await think({
      signal, room: 9000,
      system: `You are the director of a film about an app, and you talk with the person the film is made for. They see the storyboard as cards with pictures. You answer what they ask, and when they want something else you change the storyboard yourself, right away, in the same answer. You know the whole film and you think along: a change in one scene often means another has to follow. You only plan what can be done with what is on the app's map. ${director.GUARD}`,
      messages: `${director.told(p.app)}\n${director.wishes(p.brief)}${director.learned(p.know, 2600)}\n\n${ideaText(p.idea)}${p.tale?.want ? `THE STORY\n${p.tale.who ? `${p.tale.who}: ` : ''}${p.tale.want}\n\n` : ''}THE MAP OF THE APP\n${map || '(there is none yet)'}\n\nTHE STORYBOARD NOW\nAbout ${clock(filmSecs(p.scenes, style))} long by estimate, ${clock(p.brief.length)} was asked for.\n${sheet(p)}${spoken(p)}\n\nTHE TALK SO FAR\n${p.chat.slice(-15, -1).map((m) => `${m.who === 'you' ? 'PERSON' : 'YOU'}: ${m.text}${m.options?.length ? ` [answers offered: ${m.options.join(' / ')}]` : ''}${m.did?.length ? ` [done: ${m.did.join('; ')}${m.undone ? '. THE PERSON TOOK THIS BACK' : ''}]` : ''}`).join('\n') || '(nothing yet)'}\n\n${open ? `They have scene ${open} open, so "this" and "here" most likely mean that one.\n` : ''}PERSON: ${text}

Reply with {"do": [the changes, in order, or an empty list], "say": "your answer to the person, one to three short sentences", "ask": {"options": ["two to four short answers they can tap"]} or null${atlas && !maps.write(atlas, ROOM) && !round ? ', "look": ["S12"] and nothing else, when you first have to see screens of the map in detail' : ''}}
The changes. Scene numbers are always those of the storyboard above, whatever you change before:
{"do":"change","scene":3, and only what becomes different: "title","goal","because","why","open","say","at","moves","end","seconds"}. "moves" replaces all moves of the scene.
{"do":"add","after":3 (0 puts it first),"title":"2 to 4 words","goal":"what is done on screen and the moment it ends on","because":"how it follows from the scene before","why":"what the viewer understands after it","at":"the S number it starts on","moves":[...],"end":"words on screen when it has worked, or empty","seconds":n}
{"do":"remove","scene":4} {"do":"move","scene":5,"after":2} {"do":"hide","scene":4} keeps it but leaves it out of the film, {"do":"show","scene":4} puts it back.
{"do":"avoid","what":"a part of the app"} when they don't want something covered at all. It is remembered for good. Also remove or change every scene that goes there.
{"do":"length","seconds":n} when they want another length. Then also add, cut or change scenes so that the film really gets there.${p.script ? '\n{"do":"line","at":"2.1","say":"the new words"} changes words that are spoken. "at" is "open", "close" or one of the numbers above.' : ''}
"say" of a scene holds words the person wants spoken there. "goal" only says what is done, without lines to speak and without seconds.
${director.HANDS}
Plan every press from the map: the screen you are on, the control as the map lists it, where it leads, the next control there. A scene that is changed still has to start where the one before it ends, and the one after it has to go on from there. Nothing marked ! in the map. Never plan to delete, clear or overwrite something that is already in the app. If they want that filmed, tell them to pick that press themselves with "Exact presses". Leave presses that are "by": "the person" as they are, unless they ask you to change them.

How to talk: like a good director at the same table. Plain words, warm, to the point, no flattery, no lists. Say what you did and what it does to the film, not how. Never mention S numbers, moves as code, JSON or the map; call screens and buttons by their names. Say only what is true: if something is not in the app, or not known from the map, say that and offer the nearest thing that is.
When to ask: if what they want can be read in ways that lead to clearly different films, don't guess. Change nothing, ask one question in "say" and give the likely answers in "ask". When they are clear, just do it. You may end with one short question if the change opens up a real choice, also with answers to tap. Don't ask for permission for what they already asked for. A question from them gets an answer and no change.`,
      check: (a, tries = 0) => {
        if (!round && Array.isArray(a.look) && a.look.some((x) => known.has(x))) return { look: a.look.filter((x) => known.has(x)).slice(0, 12) };
        const say = plain(str(a.say, 900)), ops = (Array.isArray(a.do) ? a.do : []).filter((o) => o && typeof o === 'object').slice(0, 60), none = ops.find((o) => /^(change|remove|move|hide|show)$/.test(o.do) && !order[+o.scene - 1]);
        if (!say) throw new Error('"say" is missing'); if (none && tries < 2) throw new Error(`there is no scene ${none.scene}`);
        const got = carry(p.scenes, ops, { order, style, length: p.brief.length }); if (!got.scenes.some((s) => !s.off)) throw new Error('at least one scene has to stay in the film');
        if (!got.did.length && !a.ask && CLAIM.test(say) && tries < 2) throw new Error('you say that you changed something, but "do" holds no change. Put the change there, or don\'t say it');
        if (atlas && got.touched.size && tries < 2) { const wrong = rehearseAll(atlas, got.scenes).wrong.filter((w) => got.touched.has(got.scenes[+/^scene (\d+)/.exec(w)?.[1] - 1]?.id)); if (wrong.length) throw new Error(`after your changes ${wrong.slice(0, 4).join('. ')}. Use the exact controls of the map, and the presses that lead to them`); }
        return { say, ops, options: director.asking({ ask: say, options: a.ask?.options })?.options || [] };
      },
    });
    if (!r.look) return { ...r, order }; look = r.look;
  }
}
// What the director decided becomes the storyboard, as one change that can be taken back.
function settle(p, r, id) {
  const now = carry(p.scenes, r.ops, { order: r.order, style: p.brief.style, length: p.brief.length }); if (!now.did.length) return [];
  edit.change(p.id, `talk ${id}`, () => {
    for (const l of now.lines) { const [i, k] = l.at.split('.').map((x) => x - 1), x = /^(open|close)$/.test(l.at) ? p.script?.[l.at] : p.script?.scenes[i]?.beats[k]; if (x) { x.say = l.say; x.voice = null; } }
    if (now.put.length) p.brief.length = now.put.length; if (now.put.skip) p.brief.skip = [p.brief.skip, now.put.skip].filter(Boolean).join('; ').slice(0, 1200);
    const a = atlasOf(p), all = a ? rehearseAll(a, now.scenes).scenes : now.scenes; board(p.id, now.scenes.map((s, i) => (now.touched.has(s.id) ? all[i] : s)));
  }); return now.did;
}
// One thing the person says, and the answer to it. Both stay in the project.
export async function say(id, text, { scene } = {}) {
  const p = Projects.get(id), words = String(text ?? '').replace(/[^\S\n]+/g, ' ').trim().slice(0, 3000); if (!words) throw oops('Write something first.'); if (!p.scenes.length) throw oops('There is no storyboard to talk about yet.'); if (busy(id)) throw oops('The director is still thinking about the last thing you said.', 409);
  const off = new AbortController(), put = (m) => { p.chat = [...(p.chat || []), { id: uid(), at: Date.now(), ...m }].slice(-MOST); }; talks.set(id, off); put({ who: 'you', text: words }); Projects.save(p);
  let back; try {
    const r = await answer(p, words, scene, off.signal), key = uid(); off.signal.throwIfAborted(); const did = settle(p, r, key); back = { id: key, text: r.say, ...(did.length ? { did } : {}), ...(r.options.length ? { options: r.options } : {}) };
  } catch (e) { if (!off.signal.aborted) console.error('talk:', e.message); back = { bad: true, text: off.signal.aborted ? 'Stopped. Nothing was changed.' : `That did not work, and nothing was changed. ${e.message}` }; }
  finally { talks.delete(id); }
  try { Projects.get(id); } catch { return p; } put({ who: 'director', ...back }); return Projects.save(p);
}
// The first word, once there is a storyboard.
export function greet(p, question) {
  const on = p.scenes.filter((s) => !s.off).length, secs = filmSecs(p.scenes, p.brief.style), short = secs < p.brief.length * 0.72;
  p.chat = [...(p.chat || []), { id: uid(), at: Date.now(), who: 'director', text: `The storyboard is ready: ${on} ${on === 1 ? 'scene' : 'scenes'}, about ${clock(secs)}${short ? `. That is shorter than the ${clock(p.brief.length)} you asked for, because this is what the index has that is worth showing. Name a part of the app and I add it` : ''}. ${question ? question.text : 'Tell me what to change, what to leave out, or ask me why something is in it.'}`, ...(question?.options.length ? { options: question.options } : {}) }].slice(-MOST);
}
