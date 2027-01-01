// The narrator. Each line is its own recording, kept under the words and the voice that made it, so changing one
// sentence costs one sentence.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { VOICES } from '../../shared/options.js';
import { apart, apportion, fromPcm16, pauses, readWav, tidy, typical, voiceprint, writeWav } from '../../shared/wave.js';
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

// What is written the way a screen writes it, and said the way a person does. The subtitles keep the written form.
const UNITS = { KB: 'kilobytes', MB: 'megabytes', GB: 'gigabytes', TB: 'terabytes', Kbps: 'kilobits', Mbps: 'megabits', Gbps: 'gigabits' };
export const aloud = (t) => t.replace(/(\d)\s?(KB|MB|GB|TB)\/s\b/g, (m, n, u) => `${n} ${UNITS[u]} per second`).replace(/(\d)\s?(Kbps|Mbps|Gbps)\b/g, (m, n, u) => `${n} ${UNITS[u]} per second`).replace(/(\d)\s?(KB|MB|GB|TB)\b/g, (m, n, u) => `${n} ${UNITS[u]}`).replace(/\b(1080|720|1440|2160|480|360)p\b/g, (m, n) => `${{ 1080: 'ten eighty', 720: 'seven twenty', 1440: 'fourteen forty', 2160: 'twenty-one sixty', 480: 'four eighty', 360: 'three sixty' }[n]} p`).replace(/\b(\d+)\s?fps\b/gi, '$1 frames per second').replace(/\b(\d+)\s?ms\b/g, '$1 milliseconds').replace(/ > /g, ', then ');

async function make(text, v, { signal, note, act }) {
  if (v.provider === 'builtin') return builtin.speak({ text, voice: v.voice.split(':')[1], speed: v.speed || 1, signal });
  if (v.provider === 'openrouter') {
    const voice = v.voice?.replace(/^or:/, ''), ask = (format) => openrouter.call('/audio/speech', { signal, raw: true, json: { model: v.model, input: text, ...(voice ? { voice } : {}), ...(act && !plain ? { instructions: act } : {}), response_format: format } }); let plain = false;
    // Some models only hand out one of the two formats.
    const r = await ask('mp3').catch((e) => (e.status === 400 ? ask('pcm') : Promise.reject(e))).catch((e) => { if (e.status !== 400 || !act) throw e; plain = true; return ask('mp3').catch(() => ask('pcm')); });
    if (/mpeg|mp3|wav|ogg/.test(r.type)) return decode(r.buf);
    return fromPcm16(r.buf, +(r.type.match(/rate=(\d+)/)?.[1] || 24000));
  }
  return readWav(await voicebox.speak({ text, voice: v.voice, model: VOICES.find((x) => x.id === v.voice)?.model, signal, note }));
}

const keyFor = (text, v, act) => createHash('sha256').update(JSON.stringify([v.provider, v.model || '', v.voice, v.speed || 1, text, ...(act && v.provider === 'openrouter' ? [act] : [])])).digest('hex').slice(0, 20);
const toFile = (file, s) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, writeWav({ rate: s.rate, channels: [s.data] })); };
// Most voice models read every request in a mood of its own, and some even change the voice a little. A film read line by
// line then sounds like several people. So lines that are to be read are read in one go and cut apart afterwards. The
// built-in narrator always sounds the same and needs none of this.
export async function together(dir, texts, { signal, note = () => {}, act } = {}) {
  const v = current(); if (v.provider === 'builtin') return; const todo = [...new Set(texts.map((t) => aloud(spoken(t))))].filter((w) => !existsSync(join(dir, `${keyFor(w, v, act)}.wav`))); if (todo.length < 2) return;
  const parts = [[]]; for (const w of todo) { if (parts.at(-1).length && parts.at(-1).reduce((n, x) => n + x.length, 0) + w.length > 1500) parts.push([]); parts.at(-1).push(w); }
  let ref = null; for (const [i, lines] of parts.entries()) {
    if (lines.length < 2) continue; note('Reading it in one go', i / parts.length); let best = null, off = Infinity;
    for (let go = 0; go < 2; go++) { const s = await make(lines.join('\n\n'), v, { signal, note, act }), cut = apportion(s, lines), print = cut && voiceprint(s), d = cut ? apart(print, ref) : Infinity; if (d < off) { off = d; best = { cut, print }; } if (off < 0.6 || (go && best)) break; }
    if (!best) continue; ref ||= best.print; lines.forEach((w, k) => toFile(join(dir, `${keyFor(w, v, act)}.wav`), tidy(best.cut[k])));
  }
}
// The voice the film has so far, from the lines that are there.
const soFar = (dir) => { if (!existsSync(dir)) return null; const all = readdirSync(dir).filter((f) => f.endsWith('.wav')).map((f) => { try { return voiceprint(readWav(readFileSync(join(dir, f)))); } catch { return null; } }).filter((x) => x?.n > 60).slice(0, 8); return all.length > 1 ? typical(all) : null; };
// Resolves with { file, dur, gaps } for a line of a project.
// as: another narrator than the one that was picked, for when that one is out. act: how it should be read.
export async function say(dir, text, { signal, note, as, act } = {}) {
  const v = as || current(), words = aloud(spoken(text)), file = join(dir, `${keyFor(words, v, act)}.wav`);
  if (!existsSync(file)) {
    // A line that is read by itself is compared with the rest of the film, and read again when it sounds like somebody else.
    const ref = v.provider === 'builtin' ? null : soFar(dir); let best = null, off = Infinity;
    for (let go = 0; go < (ref ? 3 : 1); go++) { const s = tidy(await make(words, v, { signal, note, act })); if (s.data.length < s.rate * 0.15) { if (best || go < 1) continue; break; } const d = ref ? apart(voiceprint(s), ref) : 0; if (d < off) { off = d; best = s; } if (off < 0.9) break; }
    if (!best) throw new Error('The voice came back silent. Try again, or pick another voice.'); toFile(file, best);
  }
  const s = readWav(readFileSync(file));
  return { file: basename(file), dur: Math.round((s.data.length / s.rate) * 1000), gaps: pauses(s).map(([a, b]) => [Math.round(a * 1000), Math.round(b * 1000)]) };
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
