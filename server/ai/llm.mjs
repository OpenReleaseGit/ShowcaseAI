// One way to ask for structured thinking, whichever account is connected. ChatGPT sign-in takes text only, so nothing
// here may depend on pictures, tools or a reply format: every answer is JSON read out of plain text, checked, and asked
// for again when it does not fit.
import * as chatgpt from './chatgpt.mjs';
import * as openrouter from './openrouter.mjs';
import { JOBS } from '../../shared/options.js';
import { Settings } from '../store.mjs';

// Newest of a family, so a new release is used the day it is listed. "deep" is for the jobs that take thought, "quick" for
// those that are asked again and again while the app is on screen.
const FAMILIES = {
  deep: [/^(openai\/)?gpt-[\d.]+-sol$/, /^(openai\/)?gpt-[\d.]+-terra$/, /^(openai\/)?gpt-[\d.]+$/, /^anthropic\/claude-sonnet-[\d.-]+$/, /^google\/gemini-[\d.]+-pro/],
  quick: [/^(openai\/)?gpt-[\d.]+-terra$/, /^(openai\/)?gpt-[\d.]+-luna$/, /^(openai\/)?gpt-[\d.]+-mini$/, /^(openai\/)?gpt-[\d.]+$/, /^google\/gemini-[\d.]+-flash$/],
};
const num = (id) => id.match(/[\d.]+/)?.[0].split('.').map(Number) || [0];
const newer = (a, b) => (b.created || 0) - (a.created || 0) || num(b.id)[0] - num(a.id)[0] || (num(b.id)[1] || 0) - (num(a.id)[1] || 0);
export const choose = (list, kind) => { for (const re of FAMILIES[kind]) { const m = list.filter((x) => re.test(x.id)).sort(newer)[0]; if (m) return m; } return list[0]; };

export async function connections() {
  const s = await chatgpt.session();
  return { chatgpt: { on: s.status === 'connected' && s.sharing !== false, status: s.status, who: s.identity?.email || s.identity?.name || '' }, openrouter: { on: !!openrouter.keyOf() } };
}
const SPEED = { map: 'quick', drive: 'quick' }, LOOKS = /^(map|drive)$/;
// job: one of JOBS. A choice for that job counts most, then the choice for all of them. Without either it is ChatGPT, except
// that looking at the screen goes to OpenRouter when that is connected too, because ChatGPT's sign-in can't look at pictures.
// eyes: the job goes better with pictures, so without a choice it goes to an account that can look at them.
async function route(job, eyes = false) {
  const kind = SPEED[job] || 'deep', c = await connections(), all = Settings.get('brain', {}) || {}, own = all.jobs?.[job], want = own?.provider && c[own.provider]?.on ? own : all, order = want.provider ? [want.provider] : (eyes || LOOKS.test(job)) && c.openrouter.on ? ['openrouter', 'chatgpt'] : ['chatgpt', 'openrouter'];
  for (const id of [...order, 'chatgpt', 'openrouter']) {
    if (!c[id]?.on) continue;
    const list = id === 'chatgpt' ? (await chatgpt.models()).map((m) => ({ id: m.slug, name: m.displayName })) : await openrouter.models();
    const m = (want.provider === id && list.find((x) => x.id === want.model)) || choose(list, kind);
    if (m) return { id, model: m.id, thinks: m.thinks, sees: id === 'openrouter' && !!m.sees, name: m.name || m.id };
  }
  throw Object.assign(new Error('Connect ChatGPT or OpenRouter first.'), { status: 412, code: 'no_brain' });
}

// Who does each job right now, for the person to see.
export const crew = async () => Object.fromEntries(await Promise.all(JOBS.map(async ([id]) => [id, await route(id).then((r) => ({ provider: r.id, model: r.model, name: r.name, sees: r.sees }), () => null)])));
// Whether the AI that plans can look at pictures. ChatGPT sign-in cannot; an OpenRouter model says so itself.
export const sees = async (job = 'direct', eyes = false) => (await route(job, eyes).catch(() => ({}))).sees === true;
// Pictures go with the last thing said, for a model that can look at them.
const shown = (messages, images) => (!images.length ? messages : messages.map((m, i) => (i < messages.length - 1 ? m : { ...m, content: [{ type: 'text', text: m.content }, ...images.map((x) => ({ type: 'image_url', image_url: { url: `data:${x.type};base64,${x.data}` } }))] })));
async function ask1({ id, model, thinks, sees: eyes }, { effort = 'low', system, messages, signal, room, images = [] }) {
  if (id === 'chatgpt') return (await chatgpt.respond({ model, instructions: system, input: messages, signal })).text;
  if (eyes) messages = shown(messages, images);
  const r = await openrouter.call('/chat/completions', { signal, json: { model, max_tokens: room + (thinks ? (effort === 'low' ? 8000 : 16000) : 0), ...(thinks ? { reasoning: { effort } } : {}), messages: [{ role: 'system', content: system }, ...messages] } });
  return r.choices?.[0]?.message?.content || '';
}

export function readJson(text) {
  const s = String(text).replace(/^[\s\S]*?```(?:json)?\s*(?=[[{])/, '').trim();
  for (const from of [s.indexOf('{')]) {
    if (from < 0) break;
    // The first whole object, whatever is written around it.
    for (let i = from, deep = 0, str = false; i < s.length; i++) {
      const c = s[i];
      if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
      if (c === '"') str = true; else if (c === '{') deep++; else if (c === '}' && !--deep) return JSON.parse(s.slice(from, i + 1));
    }
  }
  throw new Error('no JSON');
}

const pause = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true }); });

// check(answer, tries) returns the cleaned answer, or throws with words the model can act on. Something that is only a
// matter of taste is worth asking for once more, never worth failing over, so check hears how often it was asked.
// messages may be a function of whether the model can see the pictures that go with it.
export async function think({ job = 'direct', system, messages, check = (x) => x, signal, room = 6000, images = [] }) {
  let rt = await route(job, images.length > 0), last; const kind = SPEED[job] || 'deep';
  if (typeof messages === 'function') messages = messages(!!rt.sees && images.length > 0);
  if (typeof messages === 'string') messages = [{ role: 'user', content: messages }];
  const talk = [...messages], rules = `${system}\n\nReply with one JSON object and nothing else.`;
  for (let i = 0; i < 4; i++) {
    signal?.throwIfAborted();
    let text;
    try { text = await ask1(rt, { effort: SPEED[job] || job === 'setup' ? 'low' : 'medium', system: rules, messages: talk, signal, room, images }); }
    catch (e) {
      signal?.throwIfAborted(); last = e;
      // The plan is used up for now: the other account carries on when there is one.
      if (rt.id === 'chatgpt' && (e.status === 429 || /usage_limit/.test(e.code || '')) && openrouter.keyOf()) { const m = choose(await openrouter.models(), kind); rt = { id: 'openrouter', model: m.id, thinks: m.thinks, sees: !!m.sees }; continue; }
      if (e.status && e.status < 500 && e.status !== 429 && e.status !== 408) throw e;
      await pause(1500 * 2 ** i, signal); continue;
    }
    try { return check(readJson(text), i); }
    catch (e) { last = new Error(`The AI's answer could not be used: ${e.message}`); talk.push({ role: 'assistant', content: text.slice(0, 6000) || '(empty)' }, { role: 'user', content: `That can't be used: ${e.message}. Send the whole corrected JSON object.` }); }
  }
  throw last;
}
