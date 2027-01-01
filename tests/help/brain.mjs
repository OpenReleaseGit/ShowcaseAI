// Stands in for OpenRouter when no account may be used: answers from a script, finds the buttons it was told to press on
// the real screen, and speaks in tones or with a local voice. script: { read, learn, plan, scenes: { title: [steps] }, write }.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { writeWav } from '../../shared/wave.js';

const tone = (text) => { const rate = 24000, n = Math.round(rate * Math.max(0.6, text.length * 0.058)), d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = 0.3 * Math.sin((i / rate) * 2 * Math.PI * 180) * (0.55 + 0.45 * Math.sin((i / rate) * 24)); return Buffer.from(writeWav({ rate, channels: [d] })); };
const speech = (text) => { try { return execFileSync('espeak-ng', ['-v', 'en-us', '-s', '165', '--stdout', text], { maxBuffer: 5e7 }); } catch { return tone(text); } };

export async function brain(script, { voice = tone, port = 0 } = {}) {
  const asked = [], at = {}; // asked: ['chat', how the system prompt starts, the answer, everything that was sent]
  const answer = ({ messages }) => {
    const system = messages[0].content, last = messages.at(-1).content;
    if (/From a repo you work out/.test(system)) return script.read;
    if (/^You study an app/.test(system)) return script.learn || { summary: 'It is used from its first page.', flows: [], terms: [], avoid: [] };
    if (/^You label the screens/.test(system)) return { screens: Object.fromEntries(last.match(/for each of: (.+?)\. Say/)[1].split(', ').map((id) => [id, `where ${id} is used`])) };
    if (/^You keep the written site map/.test(system)) return script.jot ? script.jot(last) : { screens: Object.fromEntries((last.match(/for each of (S[^,]*(?:, S\d+)*)/)?.[1] || '').split(', ').filter(Boolean).map((id) => [id, `where ${id} is used`])), notes: ['A new task lands on top of the board.'], old: [] };
    if (/^You pick the screens/.test(system)) return { screens: script.choose ? script.choose(last) : ['S1'] };
    if (/^You direct short product films. Some/.test(system)) return script.replan ? script.replan(last) : { scenes: [] };
    if (/^You explore a program/.test(system)) return script.scout ? script.scout(last) : { refs: [], keys: [] };
    if (/^You direct short product films/.test(system)) { const first = messages.find((m) => m.role === 'user').content; return typeof script.plan === 'function' ? script.plan(first === last ? last : `${first}\n${last}`) : script.plan; }
    if (/^You are the director of a film/.test(system)) { const first = messages.find((m) => m.role === 'user').content; return script.talk ? script.talk(first === last ? last : `${first}\n${last}`) : { do: [], say: 'It stays as it is.', ask: null }; }
    if (/^You operate an app/.test(system)) {
      const title = system.match(/Scene "(.+?)":/)[1], todo = script.scenes?.[title], i = (at[title] ??= 0); if (!todo || i >= todo.length) { at[title] = 0; return { steps: [], done: true }; }
      if (typeof todo[i] === 'function') { at[title]++; return todo[i](last); }
      const s = { ...todo[i] }, find = (re) => { const m = last.split('\n').filter((l) => l.startsWith('[') && new RegExp(re).test(l)).at(0); return m ? +m.match(/\[(\d+)\]/)[1] : 0; };
      if (s.on) { s.ref = find(s.on); if (!s.ref) { if (s.maybe) { at[title]++; return answer({ messages }); } return { steps: [{ do: 'wait', seconds: 1, keep: false }] }; } } if (s.onto) s.to = find(s.onto); at[title]++; return { steps: [s], done: at[title] >= todo.length };
    }
    if (/^You write the narration/.test(system)) { const w = structuredClone(script.write), n = [...messages.find((m) => m.role === 'user').content.matchAll(/^SCENE \d+ "(.+?)".*\n([\s\S]*?)(?=\n\nSCENE|\n\nAim for about)/gm)]; w.scenes = n.map((m) => { const steps = [...m[2].matchAll(/^ {2}step (\d+):/gm)].map((x) => +x[1]), lines = script.write.scenes[m[1]]; return { title: lines.title || m[1], beats: lines.beats.map(([from, say, look]) => ({ steps: steps.slice(from, from + 1), say, ...(look ? { look } : {}) })) }; }); return w; }
    if (/^You edit narration for length/.test(system)) return { lines: script.refit || [] };
    if (/^You prepare product demo films. From an app/.test(system)) return script.pages || script.read;
    if (/^You review the recorded/.test(system)) return script.review ? script.review(last) : { good: true };
    if (/^You edit one line/.test(system)) return { say: script.reword || 'Said another way.' };
    if (/^You prepare a finished video/.test(system)) return script.publish || { titles: ['A short list, start to finish', 'Two', 'Three'], about: 'What it does.\n\nHow it does it.', tags: ['to-do', 'list'], thumb: 'Shorter lists', scene: 1 };
    if (/^You are the head writer/.test(system)) return script.pitch ? script.pitch(last) : { notice: { nuisance: 'Lists that never end.', doubt: 'One more list?', odd: ['Tasks fall off by themselves'], moves: ['The list fills up'] }, ideas: ['bet', 'riddle', 'doubt', 'build'].map((shape, i) => ({ shape, title: `Idea ${i + 1} about a list`, hook: `One list and no second chance, round ${i + 1}.`, question: 'Does the list hold?', stake: 'An evening', turns: ['A task goes on the list'], twist: 'It is still there', ending: 'The list, full', tune: 'focus' })) };
    if (/^You have seen ten thousand/.test(system)) return script.judge || { marks: [1, 2, 3, 4].map((idea) => ({ idea, click: 5, stay: 4 + idea, fresh: 5, pays: 5, true: 9, doable: 9, leaves: 'Never' })), pick: 4 };
    if (/^You punch up narration/.test(system)) return script.table || { open: 0, lines: [] };
    if (/^You watch a finished video/.test(system)) return script.watch ? script.watch(last) : { marks: { hook: 7, clear: 8, curious: 6, pace: 7, fun: 6, ending: 7 }, curve: [{ at: 0, feel: 7, why: 'It starts at once' }], verdict: 'Short and clear.', fixes: [] };
    if (/^You check narration/.test(system)) return { fixes: [] };
    if (/^You get apps running/.test(system)) return typeof script.fix === 'function' ? script.fix(last) : script.fix;
    throw new Error(`nothing to say to: ${system.slice(0, 80)}`);
  };
  const server = createServer(async (req, res) => {
    const parts = []; for await (const c of req) parts.push(c); const b = parts.length ? JSON.parse(Buffer.concat(parts)) : {}, json = (x, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)); };
    if (req.url.startsWith('/key')) return json({ data: {} });
    if (req.url.includes('output_modalities=speech')) return json({ data: [{ id: 'test/voice', name: 'Test voice', supported_voices: ['one'] }] });
    if (req.url.startsWith('/models')) return json({ data: [{ id: 'openai/gpt-6-sol', name: 'Test', created: 1 }] });
    if (req.url.startsWith('/audio/speech')) { asked.push(['speech', b.input]); res.writeHead(200, { 'content-type': 'audio/wav' }); return res.end(voice(b.input)); }
    try { const a = typeof script === 'function' ? await script(b) : answer(b); if (typeof script === 'function' && !a) throw new Error('no answer'); asked.push(['chat', b.messages[0].content.slice(0, 40), a, b.messages]); json({ choices: [{ message: { content: JSON.stringify(a) } }] }); } catch (e) { json({ error: { message: e.message } }, 400); }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r)); return { url: `http://127.0.0.1:${server.address().port}`, asked, speech, close: () => server.close() };
}
brain.speech = speech; brain.tone = tone;
