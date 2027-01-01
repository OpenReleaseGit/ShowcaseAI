// The few sounds a film makes by itself: the window moving, a title landing, large words, a number running up, and the
// moment it worked. Each is worked out from scratch, so nobody holds rights to them, and is the same on every computer.
const TAU = 2 * Math.PI, dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed / 1073741823.5) - 1; };
// secs, and how loud its peak is next to a voice.
export const SOUNDS = { air: [0.62, 0.13], cut: [0.16, 0.12], thud: [0.5, 0.26], pop: [0.34, 0.24], count: [0.86, 0.16], rise: [1.3, 0.12], chime: [1.5, 0.15] };
// Noise that is let through around one pitch; the pitch may move.
function wind(n, rate, seed, pitch, q) { const rnd = dice(seed), out = new Float32Array(n); let low = 0, band = 0; for (let i = 0; i < n; i++) { const f = 2 * Math.sin((Math.PI * Math.min(pitch(i / n), rate / 7)) / rate), high = rnd() - low - q * band; band += f * high; low += f * band; out[i] = band; } return out; }
const MAKE = {
  air: (n, r) => wind(n, r, 11, (p) => 320 + 2100 * Math.sin(Math.PI * p) ** 2, 0.7).map((x, i) => x * Math.sin((Math.PI * i) / n) ** 2.4),
  cut: (n, r) => wind(n, r, 23, (p) => 2600 - 1900 * p, 0.8).map((x, i) => x * Math.exp((-i / n) * 5) * Math.min(1, i / (r * 0.004))),
  thud: (n, r) => { const a = wind(n, r, 5, () => 900, 1.1); return Float32Array.from({ length: n }, (_, i) => { const t = i / r; return Math.exp(-t * 9) * Math.sin(TAU * (52 * t + 2.6 * (1 - Math.exp(-t * 26)))) + a[i] * 0.25 * Math.exp(-t * 60); }); },
  pop: (n, r) => { const a = wind(n, r, 7, () => 1700, 0.9); return Float32Array.from({ length: n }, (_, i) => { const t = i / r; return Math.exp(-t * 13) * Math.sin(TAU * (78 * t + 3.2 * (1 - Math.exp(-t * 34)))) + a[i] * 0.4 * Math.exp(-t * 70); }); },
  // Ticks that come slower and slower, like a counter that arrives.
  count: (n, r) => { const out = new Float32Array(n); for (let k = 0; k < 13; k++) { const o = Math.round((1 - (1 - k / 12) ** 0.5) * 0.72 * r); for (let i = 0; i < r * 0.03 && o + i < n; i++) { const t = i / r; out[o + i] += (0.5 + (k / 12) * 0.5) * Math.exp(-t * 190) * Math.sin(TAU * (1250 + k * 55) * t); } } return out; },
  rise: (n, r) => { const a = wind(n, r, 31, (p) => 260 + 3400 * p * p, 0.45); let ph = 0; return a.map((x, i) => { const p = i / n; ph += (TAU * (110 + 220 * p * p)) / r; return (x * 0.9 + Math.sin(ph) * 0.3) * p ** 2.6 * Math.min(1, (n - i) / (r * 0.03)); }); },
  chime: (n, r) => Float32Array.from({ length: n }, (_, i) => { let s = 0; for (const [at, f, a] of [[0, 659.26, 1], [0.085, 830.61, 0.9], [0.17, 987.77, 1]]) { const t = i / r - at; if (t > 0) s += a * Math.min(1, t / 0.004) * Math.exp(-t * 3.6) * (Math.sin(TAU * f * t) + 0.22 * Math.exp(-t * 7) * Math.sin(TAU * f * 2.01 * t)); } return s * Math.min(1, (n - i) / (r * 0.1)); }),
};
const made = new Map();
export function sound(name, rate = 48000) {
  const key = `${name}:${rate}`; if (made.has(key)) return made.get(key); const [secs, loud] = SOUNDS[name], x = MAKE[name](Math.round(secs * rate), rate); let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); const g = loud / (top || 1); for (let i = 0; i < x.length; i++) x[i] *= g; made.set(key, x); return x;
}
