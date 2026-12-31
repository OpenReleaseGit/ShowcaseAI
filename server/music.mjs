// The music under the narrator. Four pieces, played by the app itself from a few written-down bars, so nobody holds rights
// to them and nothing has to be downloaded. Each one loops without a seam.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tuneOf } from '../shared/options.js';
import { writeWav } from '../shared/wave.js';
import { start } from './ffmpeg.mjs';
import { assetsOf } from './files.mjs';
import { STATE } from './store.mjs';

const RATE = 48000, VERSION = 1, DIR = join(STATE, 'music'), TAU = 2 * Math.PI;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
// Always the same "chance", so a piece sounds the same on every computer.
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const breath = () => new Promise((r) => setImmediate(r));

// Chords as notes, the bass first. A piece goes through them twice, the second time with a little more in it.
const PIECES = {
  calm: { bpm: 72, bars: 16, chords: [[48, 60, 64, 67, 71, 74], [45, 57, 60, 64, 67, 71], [41, 57, 60, 64, 67, 72], [43, 59, 62, 64, 67, 74]], pad: 0.5, keys: 0.36, wet: 0.5 },
  focus: { bpm: 84, bars: 16, chords: [[41, 57, 60, 64, 67], [40, 55, 59, 62, 67], [38, 53, 57, 60, 64], [43, 53, 57, 59, 64]], pad: 0.2, comp: 0.5, bass: 0.42, kick: 0.5, snare: 0.16, hat: 0.09, swing: 0.14, wet: 0.26 },
  bright: { bpm: 104, bars: 16, chords: [[48, 60, 64, 67, 72, 76], [43, 59, 62, 67, 71, 74], [45, 60, 64, 69, 72, 76], [41, 57, 60, 65, 69, 72]], pad: 0.24, arp: 0.34, bass: 0.36, kick: 0.42, hat: 0.08, wet: 0.32 },
  drive: { bpm: 118, bars: 16, chords: [[45, 57, 60, 64, 69], [41, 57, 60, 65, 69], [48, 55, 60, 64, 67], [43, 55, 59, 62, 67]], pad: 0.26, arp: 0.2, pulse: 0.36, kick: 0.6, snare: 0.18, hat: 0.11, wet: 0.24 },
};

async function play(p) {
  const beat = 60 / p.bpm, N = Math.round(p.bars * 4 * beat * RATE), L = new Float32Array(N), R = new Float32Array(N), wL = new Float32Array(N), wR = new Float32Array(N), rnd = dice(7 + p.bpm);
  // Every sound is added around the loop, so what still rings at the end is heard at the beginning.
  const voice = (at, secs, pan, wet, fn) => { const o = Math.round(at * RATE), n = Math.round(secs * RATE), l = Math.cos((pan + 1) * Math.PI / 4) * 1.41, r = Math.sin((pan + 1) * Math.PI / 4) * 1.41; for (let i = 0; i < n; i++) { const s = fn(i / RATE, i), k = (((o + i) % N) + N) % N; L[k] += s * l; R[k] += s * r; wL[k] += s * l * wet; wR[k] += s * r * wet; } };
  const pad = (at, secs, note, amp) => { for (const [cents, pan] of [[-5, -0.7], [5, 0.7]]) { const f = hz(note) * 2 ** (cents / 1200), ph = rnd() * TAU, h = [1, 0.42, 0.2, 0.1, 0.05].map((a, i) => (f * (i + 1) < 5000 ? a : 0)), up = Math.min(1.4, secs * 0.35), down = 1.8; voice(at, secs + down, pan, p.wet, (t) => { const e = Math.min(1, t / up) * Math.min(1, Math.max(0, (secs + down - t) / down)), w = TAU * f * t + ph; let s = 0; for (let i = 0; i < h.length; i++) if (h[i]) s += h[i] * Math.sin(w * (i + 1)); return amp * e * e * (3 - 2 * e) * s * (1 + 0.12 * Math.sin(TAU * 0.13 * t + ph)); }); } };
  // An electric piano: a sine shaken by another one, brighter at the start of a note.
  const keys = (at, note, amp, pan, long = 2.6) => { const f = hz(note), b = Math.min(1.5, 300 / f); voice(at, long, pan, p.wet, (t) => amp * Math.min(1, t / 0.004) * Math.exp((-t * 3.2) / long) * Math.min(1, (long - t) / 0.08) * Math.sin(TAU * f * t + b * Math.exp(-t * 6) * Math.sin(TAU * f * t) + 0.18 * Math.exp(-t * 22) * Math.sin(TAU * f * 7 * t))); };
  const pluck = (at, note, amp, pan) => { const f = hz(note); voice(at, 0.9, pan, p.wet, (t) => { const e = Math.min(1, t / 0.003) * Math.exp(-t * 6.5) * Math.min(1, (0.9 - t) / 0.05), w = TAU * f * t; return amp * e * (Math.sin(w) + 0.4 * Math.exp(-t * 9) * Math.sin(2 * w) + 0.22 * Math.exp(-t * 16) * Math.sin(3 * w)); }); };
  const bass = (at, note, amp, long) => { const f = hz(note); voice(at, long, 0, 0.03, (t) => amp * Math.min(1, t / 0.008) * Math.exp(-t * 1.6) * Math.min(1, (long - t) / 0.05) * (Math.sin(TAU * f * t) + 0.28 * Math.sin(2 * TAU * f * t) + 0.08 * Math.sin(3 * TAU * f * t))); };
  const kick = (at, amp) => voice(at, 0.34, 0, 0.02, (t) => amp * Math.min(1, t / 0.002) * Math.exp(-t * 13) * Math.min(1, (0.34 - t) / 0.03) * Math.sin(TAU * (47 * t + (78 / 28) * (1 - Math.exp(-t * 28)))));
  const noise = (at, amp, long, high, pan, wet) => { const r = dice(1 + Math.round(at * 997)); let was = 0, low = 0; voice(at, long, pan, wet, (t) => { const x = r() * 2 - 1, d = x - was; was = x; low += (x - low) * 0.22; return amp * Math.min(1, t / 0.001) * Math.exp((-t * 6) / long) * Math.min(1, (long - t) / 0.01) * (high ? d * 0.8 : low * 1.5 + 0.3 * Math.sin(TAU * 185 * t)); }); };
  const late = (k) => (k % 2 ? (p.swing || 0) * beat * 0.5 : 0); // the second of two eighths comes a little late
  for (let bar = 0; bar < p.bars; bar++) {
    await breath(); const full = bar >= p.bars / 2, span = p.bars / 2 / p.chords.length, c = p.chords[Math.floor(bar / span) % p.chords.length], fresh = bar % span === 0, [root, ...up] = c, T = bar * 4 * beat;
    if (p.pad && fresh) for (const [i, n] of up.slice(0, 4).entries()) pad(T, span * 4 * beat, n, p.pad * (i ? 0.1 : 0.13));
    if (p.keys) { const when = full ? [0, 1.5, 2, 3, 3.5] : [0, 2, 3]; for (const w of when) if (w === 0 || rnd() < 0.8) keys(T + w * beat + rnd() * 0.012, up[Math.floor(rnd() * up.length)] + (rnd() < 0.35 ? 12 : 0), p.keys * (0.3 + rnd() * 0.16), rnd() * 0.9 - 0.45, 3.4); }
    if (p.comp) for (const [w, a] of full ? [[0, 1], [1.5, 0.62], [2.5, 0.74]] : [[0, 1], [2.5, 0.7]]) for (const [i, n] of up.entries()) keys(T + w * beat + late(w * 2) + i * 0.009, n, p.comp * a * 0.17, (i / (up.length - 1)) * 0.7 - 0.35, 2.2);
    if (p.arp) for (let k = 0; k < 8; k++) { const n = up[[0, 2, 1, 3, 2, 4, 3, 1][(k + (bar % 2) * 3) % 8] % up.length]; if (full || k % 2 === 0 || rnd() < 0.55) pluck(T + (k * beat) / 2, n + 12, p.arp * (k % 4 === 0 ? 0.42 : 0.3), k % 2 ? 0.45 : -0.45); }
    if (p.bass) for (const [w, d, a] of full ? [[0, 1.4, 1], [1.5, 0.45, 0.7], [2.5, 1.3, 0.85]] : [[0, 1.8, 1], [2.5, 1.2, 0.8]]) bass(T + w * beat + late(w * 2), root - (root > 45 ? 12 : 0), p.bass * a * 0.62, d * beat);
    if (p.pulse) for (let k = 0; k < 8; k++) bass(T + (k * beat) / 2, root - 12 + (k === 7 && bar % 2 ? 12 : 0), p.pulse * (k % 2 ? 0.5 : 0.36), beat * 0.42);
    if (p.kick) for (const w of p.bpm > 100 ? [0, 1, 2, 3] : [0, 2.5]) if (full || w === 0 || w >= 2) kick(T + w * beat + late(w * 2), p.kick * (w ? 0.5 : 0.62));
    if (p.snare && (full || bar % 2)) for (const w of [1, 3]) noise(T + w * beat, p.snare, 0.16, false, 0.05, 0.3);
    if (p.hat && bar > 1) for (let k = 0; k < 8; k++) noise(T + (k * beat) / 2 + late(k), p.hat * (k % 2 ? 1 : 0.55), k % 4 === 3 ? 0.09 : 0.045, true, 0.3, 0.05);
  }
  // A room around it: echoes that feed themselves, run around the loop twice so that the seam can't be heard.
  for (const [src, dst, off] of [[wL, L, 0], [wR, R, 23]]) {
    await breath(); const sum = new Float32Array(N);
    for (const d of [1557, 1617, 1491, 1422, 1277, 1356]) { const n = Math.round((d + off) * RATE / 44100 * 1.6), buf = new Float32Array(n); let at = 0, soft = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) { const y = buf[at]; soft += (y - soft) * 0.55; buf[at] = src[i] + soft * 0.82; at = (at + 1) % n; if (pass) sum[i] += y; } }
    for (const d of [556, 441, 341]) { const n = Math.round((d + off) * RATE / 44100), buf = new Float32Array(n); let at = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) { const x = sum[i], y = buf[at], o = y - 0.5 * x; buf[at] = x + 0.5 * o; at = (at + 1) % n; if (pass) sum[i] = o; } }
    for (let i = 0; i < N; i++) dst[i] += sum[i] * 0.16;
  }
  // Everything ends up at the same loudness, with the loudest moments rounded off instead of cut.
  let s = 0; for (let i = 0; i < N; i++) s += L[i] ** 2 + R[i] ** 2; const g = 0.1 / Math.sqrt(s / (2 * N)); for (const x of [L, R]) for (let i = 0; i < N; i++) x[i] = Math.tanh(x[i] * g * 1.1) / 1.1;
  return [L, R];
}

const making = new Map();
// The file of a built-in piece. It is played once and kept.
export async function piece(name) {
  if (!Object.hasOwn(PIECES, name)) throw Object.assign(new Error('There is no such music.'), { status: 404 }); const file = join(DIR, `${name}-${VERSION}.wav`); if (existsSync(file)) return file;
  if (!making.has(name)) making.set(name, play(PIECES[name]).then((channels) => { mkdirSync(DIR, { recursive: true }); writeFileSync(file, writeWav({ rate: RATE, channels })); return file; }).finally(() => making.delete(name)));
  return making.get(name);
}
// What plays under a film, as two channels at 48 kHz, or nothing.
export async function bed(p, seconds) {
  const b = p.brief, tune = tuneOf(b, p.idea); if (!tune || tune === 'none' || !b.musicVol) return null; const file = tune === 'own' ? b.musicFile && join(assetsOf(p.id), b.musicFile) : await piece(tune); if (!file || !existsSync(file)) return null;
  const { p: run, done } = start(['-i', file, '-t', String(Math.ceil(seconds) + 1), '-ac', '2', '-ar', String(RATE), '-f', 'f32le', 'pipe:1']), parts = []; run.stdout.on('data', (d) => parts.push(d)); run.stdin.end(); await done;
  const buf = Buffer.concat(parts), n = buf.length >> 3, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = buf.readFloatLE(i * 8); R[i] = buf.readFloatLE(i * 8 + 4); } return n ? [L, R] : null;
}
