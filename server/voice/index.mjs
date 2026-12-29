// The narrator. Each line is its own recording, kept under the words and the voice that made it, so changing one
// sentence costs one sentence.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { VOICES } from '../../shared/options.js';
import { fromPcm16, pauses, readWav, tidy, writeWav } from '../../shared/wave.js';
import * as openrouter from '../ai/openrouter.mjs';
import { decode } from '../ffmpeg.mjs';
import { STATE, Settings } from '../store.mjs';
import * as builtin from './builtin.mjs';
import * as voicebox from './voicebox.mjs';

// kokoro voices speak through the narrator that comes with the app. Voicebox is there for the person's own voices and the
// slower expressive ones, OpenRouter for its own.
export function current() {
  const v = { voice: VOICES[0].id, speed: 1, ...Settings.get('voice', {}) };
  if (v.provider !== 'openrouter') v.provider = /^kokoro:/.test(v.voice) ? 'builtin' : 'voicebox';
  return v;
}
export async function status() {
  const v = current(), box = await voicebox.status(), own = builtin.status();
  return { ...v, builtin: own, voicebox: box, ready: v.provider === 'openrouter' ? !!openrouter.keyOf() && !!v.model : v.provider === 'builtin' ? own.ready : box.ready || own.ready };
}
export const setup = (args) => builtin.setup(args);
export const stop = () => Promise.allSettled([builtin.stop(), voicebox.stop()]);

// How a word is said when it isn't how it is written. "InkFrame = ink frame", one per line.
export const spoken = (text, words = Settings.get('sayings', '')) => String(words).split('\n').map((l) => l.split('=').map((x) => x.trim())).filter(([a, b]) => a && b)
  .reduce((t, [a, b]) => t.replace(new RegExp(`(?<![\\w])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'gi'), b), text);

async function make(text, v, { signal, note }) {
  if (v.provider === 'builtin') return builtin.speak({ text, voice: v.voice.split(':')[1], speed: v.speed || 1, signal });
  if (v.provider === 'openrouter') {
    const voice = v.voice?.replace(/^or:/, ''), ask = (format) => openrouter.call('/audio/speech', { signal, raw: true, json: { model: v.model, input: text, ...(voice ? { voice } : {}), response_format: format } });
    // Some models only hand out one of the two formats.
    const r = await ask('mp3').catch((e) => (e.status === 400 ? ask('pcm') : Promise.reject(e)));
    if (/mpeg|mp3|wav|ogg/.test(r.type)) return decode(r.buf);
    return fromPcm16(r.buf, +(r.type.match(/rate=(\d+)/)?.[1] || 24000));
  }
  return readWav(await voicebox.speak({ text, voice: v.voice, model: VOICES.find((x) => x.id === v.voice)?.model, signal, note }));
}

const keyFor = (text, v) => createHash('sha256').update(JSON.stringify([v.provider, v.model || '', v.voice, v.speed || 1, text])).digest('hex').slice(0, 20);
// Resolves with { file, dur, gaps } for a line of a project.
// as: another narrator than the one that was picked, for when that one is out.
export async function say(dir, text, { signal, note, as } = {}) {
  const v = as || current(), words = spoken(text), key = keyFor(words, v), file = join(dir, `${key}.wav`);
  if (!existsSync(file)) { const s = tidy(await make(words, v, { signal, note })); if (s.data.length < s.rate * 0.15) throw new Error('The voice came back silent. Try again, or pick another voice.'); mkdirSync(dir, { recursive: true }); writeFileSync(file, writeWav({ rate: s.rate, channels: [s.data] })); }
  const s = readWav(readFileSync(file));
  return { file: `${key}.wav`, dur: Math.round((s.data.length / s.rate) * 1000), gaps: pauses(s).map(([a, b]) => [Math.round(a * 1000), Math.round(b * 1000)]) };
}
// Who reads when the picked narrator can't: the one that came with the app.
export const standIn = () => { const v = current(); return v.provider !== 'builtin' && builtin.status().ready ? { provider: 'builtin', voice: VOICES[0].id, speed: 1 } : null; };
export function prune(dir, keep) { if (existsSync(dir)) for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(join(dir, f), { force: true }); }

export async function sample({ signal } = {}) {
  const dir = join(STATE, 'samples'), r = await say(dir, 'Add a task, set a date, and it shows up on the calendar right away.', { signal });
  return readFileSync(join(dir, r.file));
}
export async function choices() {
  const or = openrouter.keyOf() ? (await openrouter.models('speech').catch(() => [])).filter((m) => !/seed-audio|sfx|music/.test(m.id)).map(({ id, name, voices }) => ({ id, name, voices })) : [];
  return { voicebox: [...VOICES, ...(await voicebox.profiles().catch(() => []))], openrouter: or };
}
