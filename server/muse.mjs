// The part that decides whether a video is worth watching. Before anything is planned it looks for what is odd, surprising
// or in doubt about an app and thinks of several ways to tell it, and a hard-nosed viewer picks one. Afterwards the same
// viewer watches the finished cut and says where they would have left. Every function takes facts and returns checked data.
import { SHORT, STYLES, isShort } from '../shared/options.js';
import { think } from './ai/llm.mjs';
import { FILLER, GUARD, count, facts, learned, list, need, outlined, str, told, unfair, wishes } from './director.mjs';

// Ways to tell a thing that people keep watching. Each one opens a question that only the end answers.
export const SHAPES = {
  bet: ['The bet', 'Set one task and one hard limit in the first line (one window, one search, no mouse, before the bar fills up). Keep score out loud. Settle it at the end, win or lose.'],
  riddle: ['The riddle', 'Begin on the strangest thing the app can show, before anybody knows what it is. Then go back and earn it, one clue a scene.'],
  doubt: ['The sceptic', 'Name the claim you do not believe. Try exactly that, on camera, without help. Let the screen change your mind, or only half of it.'],
  rescue: ['The rescue', 'Somebody needs one thing done, tonight, and everything is in the way. Each scene takes one thing out of the way.'],
  build: ['From nothing', 'Start on an empty screen and end on something you would show a friend. Each scene adds one piece, and each piece makes the last one better.'],
  secret: ['The hidden half', 'It looks like an ordinary one of its kind. It is not. Go one layer deeper with every scene.'],
  swap: ['The old way', 'Say the old way in one breath, with its real annoyances. Then do the new way in real time and let the difference speak.'],
};
const TASTE = `What makes people stay:
- A question they need answered. It is asked in the first ten seconds and not answered until the end. Every scene answers a small one and opens the next.
- Something at stake that anybody understands: an evening, a mess, a bet, being wrong. Not "productivity".
- A turn. About two thirds in, something is not as expected: a catch, a choice, a detail that changes what came before. It has to be really there in the app.
- One exact, odd detail beats three general ones. "It counts who is still sharing the file" beats "it has many features".
- A person with a taste, who notices things, gets impatient, is dry or delighted, and says so in few words. Humour comes from what is on screen, never from a joke that was brought along.
- The strongest picture is promised early and paid off late.
What makes them leave: a tour of features, a greeting, a slogan, being told that something is great, a line that fits any app, seeing the same thing twice.`;
const HONEST = 'It must be true. Nothing is claimed that the app, its map or the maker\'s words do not show: no invented numbers, times, users, prices, tests, rivals by name or stories about the past of whoever is speaking. "I" may only do and think what happens in front of the viewer. When the maker says they built it, that may be told, in their facts.';
export const MOODS = ['calm', 'curious', 'quick', 'tense', 'win'], TUNES = ['calm', 'focus', 'bright', 'drive'];

const ideaOf = (x, ids = new Set()) => ({
  shape: Object.hasOwn(SHAPES, x?.shape) ? x.shape : 'build', title: str(x?.title, 70), hook: str(x?.hook, 260), question: str(x?.question, 160), stake: str(x?.stake, 200), turns: (Array.isArray(x?.turns) ? x.turns : []).slice(0, 6).map((t) => str(t, 220)).filter(Boolean),
  twist: str(x?.twist, 240), ending: str(x?.ending, 240), tune: TUNES.includes(x?.tune) ? x.tune : 'focus', needs: (Array.isArray(x?.needs) ? x.needs : []).map(String).filter((i) => ids.has(i)).slice(0, 8),
});
const shown = (x, i) => `${i + 1}. [${SHAPES[x.shape][0]}] ${x.title}\n   First words: ${x.hook}\n   The question: ${x.question}\n   At stake: ${x.stake}\n   How it goes: ${x.turns.join(' / ')}\n   The turn: ${x.twist}\n   The end: ${x.ending}`;

// Several different films that could be made of this app. past: ideas the person has seen already and wants others than.
export const pitch = ({ app, brief, map, know, given = [], past = [], ids = [], signal }) => {
  const all = new Set(ids), steps = brief.outline?.length, lesson = brief.style === 'tutorial';
  return think({
    job: 'muse', signal, room: 6000,
    system: `You are the head writer of a channel whose software videos are watched by people who don't care about software. You never start from the features. You start from what is strange, satisfying or hard to believe, and find the film in it. ${GUARD}`,
    messages: `${told(app)}\n${wishes(brief)}${learned(know)}\n\nTHE MAP OF THE APP\n${map}${outlined(brief, false, given)}\n\n${TASTE}\n\n${HONEST}\n\nWays to tell it:\n${Object.entries(SHAPES).map(([k, [, how]]) => `- ${k}: ${how}`).join('\n')}
${past.length ? `\nThese were thought of already. Come up with others:\n${past.map((x) => `- ${x.title}: ${x.hook}`).join('\n')}\n` : ''}
First look, then write. ${isShort(brief) ? `\n${SHORT}\n` : ''}The film lasts about ${brief.length} seconds and records the real app being used${lesson ? ', and it has to teach: the viewer can do it alone afterwards' : ''}. ${steps ? 'The maker\'s steps are what happens in it, whatever the idea. The idea is why anybody would watch them.' : ''} Reply with:
{"notice": {"nuisance": "what people put up with today without this, as they would grumble about it themselves", "doubt": "what a sceptic would say on hearing about this app", "odd": ["three to five exact things on its screens that you would not expect, each with its S number"], "moves": ["what visibly moves, fills, opens or changes, with its S number"]},
"ideas": [{"shape": "one of ${Object.keys(SHAPES).join(', ')}", "title": "the film's own title, 3 to 8 words, that makes you want to know, without the app's name unless it helps", "hook": "the first words that are spoken, one or two short sentences, under ${isShort(brief) ? 12 : 26} words, that could only be about this", "question": "what the viewer has to know until the end, ending in ?", "stake": "why it matters, to anybody", "turns": ["what happens, scene by scene, each done with something the map shows"], "twist": "the moment that is not as expected, and where on screen it is", "ending": "the last picture, and how it answers the question", "tune": "the music: ${TUNES.join(', ')}", "needs": ["the S numbers it is filmed on"]}]}
Five ideas, of at least four different shapes, as different as five people would have them. At least one should make you smile and at least one should feel a little risky. Every turn must be possible with what is on the map: nothing that needs an outside account, a payment, a second person or a long wait.`,
    check: (a, tries = 0) => {
      const ideas = list(a.ideas, 'ideas').slice(0, 7).map((x) => ideaOf(x, all)).filter((x) => x.title && x.hook && x.question && x.turns.length); if (ideas.length < 2) throw new Error('"ideas" needs at least four whole ideas, each with title, hook, question and turns');
      const flat = ideas.filter((x) => FILLER.test(`${x.title} ${x.hook}`) || /^(meet|introducing|welcome|imagine|ever (wonder|want)|have you ever|what if|tired of|in this video|let me show)\b/i.test(x.hook)); if (flat.length && tries < 2) throw new Error(`these begin like an advert: ${flat.map((x) => `"${x.hook.slice(0, 60)}"`).join(', ')}. Begin in the middle of something that happens`);
      if (tries < 1 && (ideas.length < 4 || new Set(ideas.map((x) => x.shape)).size < 3)) throw new Error('there have to be five ideas of at least four different shapes'); const long = ideas.find((x) => count(x.hook) > 34); if (long && tries < 2) throw new Error(`"${long.hook.slice(0, 50)}…" is too long to be first words. Under 26 words`);
      const n = a.notice || {}, some = (v) => (Array.isArray(v) ? v : []).slice(0, 6).map((x) => str(x, 200)).filter(Boolean); return { notice: { nuisance: str(n.nuisance, 300), doubt: str(n.doubt, 300), odd: some(n.odd), moves: some(n.moves) }, ideas };
    },
  });
};

// How much each mark counts. Being clicked is nothing without being watched.
const WEIGHT = { stay: 1.5, fresh: 1.2, pays: 1.3, click: 1 }, mark = (v) => Math.max(1, Math.min(10, Math.round(+v) || 5));
// Somebody who did not write the ideas and has no reason to be kind. What can't be filmed or isn't true is out, however good.
export const judge = ({ app, brief, map, ideas, signal }) => think({
  job: 'muse', signal, room: 3500,
  system: `You have seen ten thousand videos about software and closed most of them within eight seconds. You are asked which of these you would watch to the end. You are not polite, and you are fair. ${GUARD}`,
  messages: `${told(app)}\n${wishes(brief)}\n\nTHE MAP OF THE APP\n${map}\n\nTHE IDEAS\n${ideas.map(shown).join('\n\n')}\n\n${isShort(brief) ? `${SHORT}\n\n` : ''}Give every idea marks from 1 to 10. 5 is an ordinary software video and most deserve less than 7. Reply with:
{"marks": [{"idea": 1, "click": "would you click on it", "stay": "would you still be there ${isShort(brief) ? 'at the last second, and see it again' : 'after a minute'}", "fresh": "have you not seen this film a hundred times", "pays": "does the end answer the question in a way worth waiting for", "true": "is every claim borne out by the app", "doable": "can each turn be filmed with what the map shows", "leaves": "the moment you would leave, and why, under 16 words"}], "pick": number of the one you would watch,
"sharper": {the picked idea with the same fields as it has: title, hook, question, stake, turns, twist, ending. Fix what would make you leave. Make the hook shorter and more exact. Change nothing that already works}}`,
  check: (a) => {
    const marks = new Map(list(a.marks, 'marks').map((m) => [+m?.idea - 1, m])), rows = ideas.map((x, i) => { const m = marks.get(i) || {}, s = Object.fromEntries([...Object.keys(WEIGHT), 'true', 'doable'].map((k) => [k, mark(m[k])])), out = s.true < 5 || s.doable < 5; return { ...x, marks: s, leaves: str(m.leaves, 160), score: Math.round((Object.entries(WEIGHT).reduce((n, [k, w]) => n + s[k] * w, 0) / 5) * 10) / 10 - (out ? 5 : 0) }; });
    const said = +a.pick - 1, best = rows.reduce((b, x, i) => (x.score > rows[b].score ? i : b), 0), pick = rows[said] && rows[said].score >= rows[best].score - 0.6 ? said : best;
    if (pick === said && a.sharper) { const s = ideaOf({ ...ideas[pick], ...Object.fromEntries(Object.entries(a.sharper).filter(([, v]) => (Array.isArray(v) ? v.length : v))) }), was = ideas[pick]; if (s.title && s.hook && s.question && s.turns.length && !FILLER.test(`${s.title} ${s.hook}`) && count(s.hook) <= 34) Object.assign(rows[pick], s, { shape: was.shape, tune: was.tune, needs: was.needs }); }
    return { ideas: rows, pick };
  },
});

// What the planner and the writers are told about the idea.
export const ideaText = (x) => (x ? `THE IDEA OF THE FILM, AND THE REASON ANYBODY WATCHES IT\n[${SHAPES[x.shape]?.[0] || 'Story'}] ${x.title}\nFirst words: ${x.hook}\nThe question that stays open until the end: ${x.question}\nAt stake: ${x.stake}\nHow it goes: ${x.turns.join(' / ')}\nThe turn: ${x.twist}\nThe end: ${x.ending}\n\n` : '');

// The words, read aloud to somebody who has never heard of the app. Every line has to make them want the next one.
export const table = ({ app, brief, tale, idea, scenes, script, known, signal }) => {
  const rows = [['open', script.open?.say], ...script.scenes.flatMap((s, i) => s.beats.map((b, k) => [`${i + 1}.${k + 1}`, b.say])), ['close', script.close?.say]].filter((x) => x[1]), ids = new Set(rows.map((x) => x[0])), others = script.open?.others || [];
  return think({
    job: 'muse', signal, room: 4000,
    system: `You punch up narration. You read it line by line as somebody who has never heard of this app and has their thumb on the next video. A line earns its place when it makes you want the one after it. Voice: ${STYLES[brief.style].voice} ${GUARD}`,
    messages: `${told(app)}\n\n${ideaText(idea)}${tale?.want ? `What the person in the film wants: ${tale.want}\n\n` : ''}THE RECORDING\n${scenes.map(facts).join('\n\n')}\n\nTHE WORDS\n${rows.map(([id, t]) => `${id} (${count(t)} words): ${t}`).join('\n')}${others.length ? `\n\nOTHER OPENINGS\n${others.map((t, i) => `${i + 1}. ${t}`).join('\n')}` : ''}\n\n${isShort(brief) ? `${SHORT}\n\n` : ''}${HONEST}\n\nReply with {"open": number of the other opening that holds you better than the one in the words, or 0, "lines": [{"line": "1.2", "pull": how much you want to hear the next line, 1 to 10, "why": "what is dull about it, under 10 words", "say": "the better line, not longer than it was"}]}. Mark every line. Write "say" only for those under 7: the ones that describe what can be seen anyway, explain too much, sound like a manual or an advert, or start the way the line before did. Make them exact, dry, surprised, impatient or amused, whatever that moment really is. Keep names, numbers and what is on or off as they are. Keep what a newcomer needs to follow it, and make the lines run on from each other. Leave good lines alone.`,
    check: (a) => {
      const lines = (Array.isArray(a.lines) ? a.lines : []).map((l) => ({ line: String(l?.line || ''), pull: mark(l?.pull), why: str(l?.why, 120), say: str(l?.say, 600) })).filter((l) => ids.has(l.line));
      return { open: others[+a.open - 1] ? +a.open : 0, pull: lines.length ? lines.reduce((n, l) => n + l.pull, 0) / lines.length : 0, lines: lines.filter((l) => l.say && l.pull < 7 && !unfair(l.say, spot(l.line, script, scenes), known)) };
    },
  });
};
// The scene and the steps a line belongs to, to hold it against what was really on screen.
export const spot = (id, script, scenes) => { const [i, k] = String(id).split('.').map((x) => x - 1), b = script.scenes[i]?.beats[k]; return b ? { scene: scenes[i], steps: b.steps } : null; };
export const lineAt = (script, id) => (id === 'open' || id === 'close' ? script[id] : script.scenes[String(id).split('.')[0] - 1]?.beats[String(id).split('.')[1] - 1]);

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
// The cut in words, second by second, for an AI that can't see and as a guide for one that can.
export function cutText(p, tl) {
  const out = []; for (const g of tl.segs) {
    if (g.short) { out.push(`${clock(g.at)} ${g.kind === 'open' ? `OPENING. Picture: ${g.reel.length} quick moments from the film${g.line ? `, and over them, large, "${g.line}"` : ''}` : `END. Picture: ${g.reel.length} quick moments, the last one runs into the opening. The name "${p.script.open?.title || p.name}" stands small at the top`}\n  ${g.kind}: ${g.voice[0]?.text || '(nothing is said)'}`); continue; }
    if (g.kind === 'open') { out.push(`${clock(g.at)} OPENING. ${g.cold ? `Picture: quick moments from the film, then the title "${g.title}"${g.line ? ` and "${g.line}"` : ''}` : `Picture: the title "${g.title}", the app beside it`}\n  open: ${g.voice[0]?.text || '(nothing is said)'}`); continue; }
    if (g.kind === 'close') { out.push(`${clock(g.at)} END CARD "${g.line}"\n  close: ${g.voice[0]?.text || '(nothing is said)'}`); continue; }
    const i = p.scenes.findIndex((s) => s.id === g.id), s = p.scenes[i], sc = p.script.scenes[i]; out.push(`${clock(g.at)} SCENE ${i + 1} "${g.title}"`);
    g.beats.forEach((b, k) => { const still = Math.round(g.clips.filter((c) => c.a === c.b && c.at >= b.at - 1 && c.at < b.at + b.dur).reduce((n, c) => n + c.dur, 0) / 100) / 10, say = sc.beats[k]; out.push(`  ${clock(g.at + b.at)} for ${(b.dur / 1000).toFixed(1)} s. Picture: ${(s.steps || []).filter((x) => say?.steps.includes(x.n)).map((x) => x.label || `${x.do} ${x.name || ''}`).join(', then ') || 'the same picture as before'}${still > (tl.short ? 2.5 : 1.2) ? ` (stands still for ${still} s)` : ''}${say?.pop ? `. Big on screen: "${say.pop}"` : ''}\n    ${i + 1}.${k + 1}: ${say?.say || '(nothing is said)'}`); });
  } return out.join('\n');
}
// Moments that show most of the film: the start of every line, thinned out.
export function glimpses(tl, most = 8) { const all = tl.segs.flatMap((g) => (g.kind === 'scene' ? g.beats.map((b) => g.at + b.at + Math.min(b.dur * 0.6, 2600)) : [g.at + (g.cold ? g.cold * 0.5 : Math.min(g.dur * 0.6, 2200))])), n = Math.min(most, all.length); return Array.from({ length: n }, (_, i) => Math.round(all[Math.floor(((i + 0.5) * all.length) / n)])); }

export const ASPECT = { hook: 'Opening', clear: 'Easy to follow', curious: 'Curiosity', pace: 'Pace', fun: 'Fun', ending: 'Ending' };
// The finished cut, watched by somebody who can leave at any second. What they say is acted on, not only shown.
export const watch = ({ app, brief, idea, script, scenes, known, text, secs, pictures = [], times = [], signal }) => think({
  job: 'muse', signal, room: 4500, images: pictures,
  system: `You watch a finished video about an app the way people really do: thumb ready, sound on, no goodwill. Then you say honestly where you would have left and what would have kept you. You did not make it and nobody's feelings are at stake. ${GUARD}`,
  messages: (sees) => `${told(app)}\n${brief.audience ? `It is for: ${brief.audience}\n` : ''}Style: ${STYLES[brief.style].name}. ${secs} seconds long.\n\n${ideaText(idea)}THE CUT\n${text}\n${sees ? `\nThe pictures are moments from it, in order, at ${times.map(clock).join(', ')}. Look at them: is what is talked about in the picture and large enough to read?\n` : ''}\n${TASTE}\n\n${isShort(brief) ? `${SHORT}\n\n` : ''}${HONEST}\n\nMarks go from 1 to 10. 5 is an ordinary software video, 8 is one you would send to a friend. Don't be generous. Reply with:
{"marks": {${Object.entries({ hook: isShort(brief) ? 'would you still be there after two seconds' : 'would you still be there at ten seconds', clear: 'did you always know what was being done and why', curious: 'did you want to know what comes next', pace: 'was there never too much or too little going on', fun: 'did you smile, or were you surprised', ending: isShort(brief) ? 'did it land, and did you slide back into the beginning' : 'was it worth staying for' }).map(([k, v]) => `"${k}": "${v}"`).join(', ')}},
"curve": [{"at": second, "feel": 1 to 10 how much you want to go on, "why": "under 12 words"}] (6 to 12 of them, from the first second to the last),
"verdict": "one honest sentence",
"fixes": [{"line": "open, close or a number such as 1.2", "why": "under 12 words", "say": "the new words, not longer than the old ones"} or {"line": "2.3", "why": "...", "cut": true} to say nothing there and let the picture speak]}
At most 5 fixes, only where the curve drops, and only what new words or silence can mend. Leave the list empty when you would not touch it.`,
  check: (a) => {
    const marks = Object.fromEntries(Object.keys(ASPECT).map((k) => [k, mark(a.marks?.[k])])), ids = new Set(['open', 'close', ...script.scenes.flatMap((s, i) => s.beats.map((_, k) => `${i + 1}.${k + 1}`))]);
    return { marks, score: Math.round((Object.values(marks).reduce((n, v) => n + v, 0) / 6) * 10) / 10, curve: (Array.isArray(a.curve) ? a.curve : []).map((c) => ({ at: Math.max(0, Math.min(secs, Math.round(+c?.at) || 0)), feel: mark(c?.feel), why: str(c?.why, 100) })).sort((x, y) => x.at - y.at).slice(0, 14), verdict: str(need(a.verdict, 'verdict'), 260),
      fixes: (Array.isArray(a.fixes) ? a.fixes : []).slice(0, 5).map((f) => ({ line: String(f?.line || ''), why: str(f?.why, 120), say: str(f?.say, 600), cut: f?.cut === true })).filter((f) => ids.has(f.line) && (f.cut ? /\./.test(f.line) : f.say && !unfair(f.say, spot(f.line, script, scenes), known) && count(f.say) <= Math.max(14, count(lineAt(script, f.line)?.say || '') * 1.25))) };
  },
});
