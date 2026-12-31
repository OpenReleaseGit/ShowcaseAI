// Plain sound maths. A sound is { rate, data: Float32Array }, one channel unless said otherwise.
export function readWav(buf) {
  const b = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), tag = (o) => String.fromCharCode(b.getUint8(o), b.getUint8(o + 1), b.getUint8(o + 2), b.getUint8(o + 3));
  if (buf.byteLength < 44 || tag(0) !== 'RIFF') throw new Error('Not a WAV file');
  let rate = 24000, ch = 1, bits = 16, float = false;
  for (let o = 12; o + 8 <= buf.byteLength;) {
    const id = tag(o), len = b.getUint32(o + 4, true), at = o + 8;
    if (id === 'fmt ') { const f = b.getUint16(at, true); float = f === 3 || (f === 0xfffe && b.getUint16(at + 24, true) === 3); ch = b.getUint16(at + 2, true); rate = b.getUint32(at + 4, true); bits = b.getUint16(at + 14, true); }
    if (id === 'data') {
      const step = (bits / 8) * ch, n = Math.floor(Math.min(len, buf.byteLength - at) / step), out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let c = 0; c < ch; c++) { const p = at + i * step + (c * bits) / 8; s += float ? b.getFloat32(p, true) : bits === 16 ? b.getInt16(p, true) / 32768 : bits === 24 ? (b.getUint8(p) | (b.getUint8(p + 1) << 8) | (b.getInt8(p + 2) << 16)) / 8388608 : b.getInt32(p, true) / 2147483648; }
        out[i] = s / ch;
      }
      return { rate, data: out };
    }
    o = at + len + (len & 1);
  }
  throw new Error('Not a WAV file');
}

// data: one Float32Array per channel.
export function writeWav({ rate, channels }) {
  const n = channels[0].length, ch = channels.length, out = new Uint8Array(44 + n * 2 * ch), b = new DataView(out.buffer), put = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); b.setUint32(4, 36 + n * 2 * ch, true); put(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, ch, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2 * ch, true); b.setUint16(32, 2 * ch, true); b.setUint16(34, 16, true); put(36, 'data'); b.setUint32(40, n * 2 * ch, true);
  const pcm = new Int16Array(out.buffer, 44);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) pcm[i * ch + c] = Math.max(-1, Math.min(1, channels[c][i])) * 32767;
  return out;
}

export const fromPcm16 = (buf, rate) => { const n = buf.byteLength >> 1, v = new DataView(buf.buffer, buf.byteOffset, n * 2), data = new Float32Array(n); for (let i = 0; i < n; i++) data[i] = v.getInt16(i * 2, true) / 32768; return { rate, data }; };

// Cuts the silence before the first and after the last word, and brings every line to the same loudness.
export function tidy({ rate, data }, loud = 0.1) {
  const win = Math.round(rate * 0.01), level = [];
  for (let i = 0; i < data.length; i += win) { let s = 0; const end = Math.min(data.length, i + win); for (let j = i; j < end; j++) s += data[j] ** 2; level.push(Math.sqrt(s / (end - i))); }
  const top = Math.max(...level, 1e-6), floor = top * 0.03;
  let a = level.findIndex((x) => x > floor), z = level.findLastIndex((x) => x > floor);
  if (a < 0) return { rate, data };
  a = Math.max(0, a - 3) * win; z = Math.min(data.length, (z + 9) * win);
  const out = data.slice(a, z), said = level.filter((x) => x > top * 0.12), rms = Math.sqrt(said.reduce((s, x) => s + x * x, 0) / said.length);
  let gain = loud / rms, peak = 0; for (const x of out) peak = Math.max(peak, Math.abs(x));
  gain = Math.min(gain, 0.95 / peak);
  const fade = Math.min(win, out.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] *= gain * Math.min(1, i / fade, (out.length - 1 - i) / fade);
  return { rate, data: out };
}

// Brings a sound to another rate. Between the old samples it goes by the curve that belongs to them (a windowed sinc), so
// nothing is added above the voice. A simpler curve leaves a mirror of the voice up there, which sounds thin and hissy.
export function resample({ rate, data }, to) {
  if (rate === to) return data;
  const n = Math.floor((data.length * to) / rate), out = new Float32Array(n), k = rate / to, cut = Math.min(1, to / rate) * 0.96, N = Math.ceil(16 / cut), FINE = 256, table = new Float32Array((2 * N + 1) * FINE + 2);
  for (let i = 0; i < table.length; i++) { const x = i / FINE - N, s = Math.PI * x * cut, w = Math.abs(x) >= N ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * x) / N) + 0.08 * Math.cos((2 * Math.PI * x) / N); table[i] = (Math.abs(x) < 1e-9 ? 1 : Math.sin(s) / s) * w * cut; }
  for (let i = 0; i < n; i++) {
    const p = i * k, j = Math.floor(p); let sum = 0;
    for (let m = Math.max(0, j - N + 1), end = Math.min(data.length - 1, j + N); m <= end; m++) { const q = (m - p + N) * FINE, f = q | 0; sum += data[m] * (table[f] + (table[f + 1] - table[f]) * (q - f)); }
    out[i] = sum;
  }
  return out;
}

// ---------- One voice from start to end ----------
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const a = (-2 * Math.PI) / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), x = i + k, y = x + len / 2, r = re[y] * c - im[y] * s, q = re[y] * s + im[y] * c; re[y] = re[x] - r; im[y] = im[x] - q; re[x] += r; im[x] += q; } } }
// What a voice sounds like, in a few numbers: how high it is, and how its sound is spread from low to high.
export function voiceprint({ rate, data }) {
  const d = resample({ rate, data }, 16000), W = 512, pitch = [], bands = new Float64Array(18), edge = Array.from({ length: 19 }, (_, i) => Math.round((90 * (7000 / 90) ** (i / 18) * W) / 16000)); let n = 0, top = 0; for (const x of d) top = Math.max(top, Math.abs(x));
  for (let o = 0; o + 800 < d.length; o += 400) {
    let e = 0; for (let i = 0; i < 640; i += 2) e += d[o + i] ** 2; if (Math.sqrt(e / 320) < top * 0.12) continue;
    let best = 0, lag = 0; for (let l = 40; l <= 228; l++) { let s = 0; for (let i = 0; i < 560; i += 2) s += d[o + i] * d[o + i + l]; if (s > best * 1.02) { best = s; lag = l; } } if (best > (e * 560) / 640 * 0.5 && lag > 40) pitch.push(16000 / lag);
    const re = new Float64Array(W), im = new Float64Array(W); for (let i = 0; i < W; i++) re[i] = d[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W)); fft(re, im); for (let b = 0; b < 18; b++) { let s = 1e-9; for (let i = edge[b]; i <= edge[b + 1]; i++) s += re[i] ** 2 + im[i] ** 2; bands[b] += Math.log10(s) * 10; } n++;
  }
  if (!n || pitch.length < 5) return null; const mean = bands.reduce((a, b) => a + b, 0) / 18; pitch.sort((a, b) => a - b); return { pitch: pitch[pitch.length >> 1], tone: Array.from(bands, (b) => (b - mean) / n), n };
}
// How far two readings are from being the same voice in the same mood. Above 1 a listener notices.
export const apart = (a, b) => (!a || !b ? 0 : Math.max(Math.abs(12 * Math.log2(a.pitch / b.pitch)) / 2.6, Math.sqrt(a.tone.reduce((s, x, i) => s + (x - b.tone[i]) ** 2, 0) / 18) / 5));
// The middle of several readings.
export const typical = (all) => { const l = all.filter(Boolean); if (!l.length) return null; const mid = (v) => v.sort((a, b) => a - b)[v.length >> 1]; return { pitch: mid(l.map((x) => x.pitch)), tone: l[0].tone.map((_, i) => mid(l.map((x) => x.tone[i]))) }; };

// How long a text takes to say, measured in letters: a word costs a little by itself, and a full stop costs a breath.
export const effort = (t) => t.split(/\s+/).filter(Boolean).reduce((s, w) => s + 1.6 + w.replace(/[^\p{L}\p{N}]/gu, '').length + (/\d/.test(w) ? 3 : 0) + (/[.!?…]["”’)]?$/.test(w) ? 5 : /[,;:]$/.test(w) ? 2 : 0), 0);
// Several lines that were read in one go, cut apart again in the pauses between them. Of all ways to cut, the one in which
// every line gets about the time its words need. Null when no way is good enough to be sure.
export function apportion(sound, lines) {
  const total = sound.data.length / sound.rate, stops = pauses(sound, 0.14), P = [0, ...stops.map(([a, b]) => (a + b) / 2), total], wide = [0, ...stops.map(([a, b]) => b - a), 0], K = lines.length; if (K < 2) return [sound]; if (stops.length < K - 1) return null;
  const cost = lines.map(effort), sum = cost.reduce((a, b) => a + b, 0), want = cost.map((c) => (c / sum) * total), M = P.length, best = Array.from({ length: K + 1 }, () => new Array(M).fill(Infinity)), from = best.map(() => new Array(M).fill(-1)); best[0][0] = 0;
  for (let k = 1; k <= K; k++) for (let j = k; j < M; j++) { if (k === K && j !== M - 1) continue; for (let i = k - 1; i < j; i++) { if (best[k - 1][i] === Infinity) continue; const r = Math.log((P[j] - P[i]) / want[k - 1]), c = best[k - 1][i] + r * r * 4 - (j < M - 1 ? Math.min(0.6, wide[j]) * 0.25 : 0); if (c < best[k][j]) { best[k][j] = c; from[k][j] = i; } } }
  if (best[K][M - 1] === Infinity) return null; const cut = [M - 1]; for (let k = K, j = M - 1; k > 0; k--) { j = from[k][j]; cut.unshift(j); }
  const out = lines.map((_, k) => [P[cut[k]], P[cut[k + 1]]]); if (out.some(([a, b], k) => (b - a) / want[k] < 0.66 || (b - a) / want[k] > 1.5)) return null;
  return out.map(([a, b]) => ({ rate: sound.rate, data: sound.data.slice(Math.round(a * sound.rate), Math.round(b * sound.rate)) }));
}

// Where the speaker pauses, as [start, end] in seconds. Captions change there.
export function pauses({ rate, data }, least = 0.12) {
  const win = Math.round(rate * 0.01), out = []; let top = 0; const level = [];
  for (let i = 0; i < data.length; i += win) { let s = 0; const end = Math.min(data.length, i + win); for (let j = i; j < end; j++) s += data[j] ** 2; const r = Math.sqrt(s / (end - i)); level.push(r); top = Math.max(top, r); }
  let from = -1;
  level.forEach((r, i) => { if (r < top * 0.05) { if (from < 0) from = i; } else { if (from > 0 && (i - from) * 0.01 >= least) out.push([from * 0.01, i * 0.01]); from = -1; } });
  return out;
}
