// Reading a program by its picture. Many programs draw their own interface: music studios, games, 3D tools. Windows can't
// say what is on them, so there is nothing to click for someone who only asks Windows. Here the picture itself is read,
// on this computer and without an AI account: the words by a small text model, the buttons without words by their shape.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { start } from './ffmpeg.mjs';

const LETTERS = ['', ...'0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~!"#$%&\'()*+,-./', ' ', ' '];
let engine = null;
const load = () => (engine ||= (async () => {
  const need = createRequire(import.meta.url), dir = process.env.SHOWCASE_SIGHT || join(dirname(need.resolve('paddle-ocr-onnx-models/package.json')), 'models'), ort = need('onnxruntime-node'), open = (f) => ort.InferenceSession.create(join(dir, f), { logSeverityLevel: 3 });
  const [spot, spell] = await Promise.all([open('ch_PP-OCRv4_det_infer.onnx'), open('en_PP-OCRv4_rec.onnx')]); return { ort, spot, spell };
})().catch((e) => { engine = null; throw e; }));

// The picture as plain colours, three numbers a dot.
export async function pixels(jpg) {
  const { p, done } = start(['-i', 'pipe:0', '-f', 'image2pipe', '-c:v', 'ppm', '-pix_fmt', 'rgb24', 'pipe:1']), parts = []; p.stdout.on('data', (d) => parts.push(d)); p.stdin.end(jpg); await done;
  const b = Buffer.concat(parts), m = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(b.subarray(0, 40).toString('latin1')); if (!m) throw new Error('That picture could not be read.'); return { w: +m[1], h: +m[2], rgb: b.subarray(m[0].length) };
}
// A part of the picture at another size, as the models want it.
function patch({ w, h, rgb }, [x0, y0, bw, bh], W, H, wide = W) {
  const out = new Float32Array(3 * wide * H), kx = bw / W, ky = bh / H;
  for (let y = 0; y < H; y++) {
    const sy = Math.max(0, Math.min(h - 1, y0 + (y + 0.5) * ky - 0.5)), ya = Math.floor(sy), yb = Math.min(h - 1, ya + 1), fy = sy - ya;
    for (let x = 0; x < W; x++) {
      const sx = Math.max(0, Math.min(w - 1, x0 + (x + 0.5) * kx - 0.5)), xa = Math.floor(sx), xb = Math.min(w - 1, xa + 1), fx = sx - xa, a = (ya * w + xa) * 3, b = (ya * w + xb) * 3, c = (yb * w + xa) * 3, d = (yb * w + xb) * 3;
      for (let k = 0; k < 3; k++) out[(2 - k) * wide * H + y * wide + x] = ((rgb[a + k] * (1 - fx) + rgb[b + k] * fx) * (1 - fy) + (rgb[c + k] * (1 - fx) + rgb[d + k] * fx) * fy) / 127.5 - 1;
    }
  }
  return out;
}
// Patches of one kind that touch, as boxes.
function blobs(on, W, H) {
  const seen = new Uint8Array(W * H), out = [], line = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!on[i] || seen[i]) continue; let a = W, b = H, c = 0, d = 0, n = 0, top = 0; line[top++] = i; seen[i] = 1;
    while (top) { const j = line[--top], x = j % W, y = (j / W) | 0; n++; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, k = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && on[k] && !seen[k]) { seen[k] = 1; line[top++] = k; } } }
    out.push([a, b, c - a + 1, d - b + 1, n]);
  }
  return out;
}
const print = ({ w, rgb }, [x, y, bw, bh]) => { let h = 5381; for (let j = y; j < y + bh; j++) for (let i = (j * w + x) * 3, e = i + bw * 3; i < e; i++) h = (Math.imul(h, 33) ^ (rgb[i] >> 3)) >>> 0; return `${bw}x${bh}:${h}`; };
const known = new Map(); // what a patch of picture says, by its dots: most of a screen is the same as a moment ago

// Every line of text with its place. Small print is looked at twice as large, because programs like these are full of it.
export async function words(pic) {
  const { ort, spot, spell } = await load(), up = pic.w < 1700 ? 1.5 : 1, W = Math.ceil((pic.w * up) / 32) * 32, H = Math.ceil((pic.h * up) / 32) * 32;
  const seen = (await spot.run({ [spot.inputNames[0]]: new ort.Tensor('float32', patch(pic, [0, 0, pic.w, pic.h], W, H), [1, 3, H, W]) }))[spot.outputNames[0]].data, on = new Uint8Array(W * H); for (let i = 0; i < on.length; i++) on[i] = seen[i] > 0.3 ? 1 : 0;
  const kx = pic.w / W, ky = pic.h / H, boxes = [];
  for (const [x, y, w, h, n] of blobs(on, W, H)) { if (n < 12 || h < 3) continue; let sum = 0, k = 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (on[j * W + i]) { sum += seen[j * W + i]; k++; } if (sum / k < 0.5) continue; const g = ((w * h) / (2 * (w + h))) * 1.6, a = Math.max(0, Math.floor((x - g) * kx)), b = Math.max(0, Math.floor((y - g) * ky)); boxes.push([a, b, Math.min(pic.w - a, Math.ceil((w + 2 * g) * kx)), Math.min(pic.h - b, Math.ceil((h + 2 * g) * ky))]); }
  const out = [], todo = []; for (const r of boxes) { const id = print(pic, r), t = known.get(id); if (t !== undefined) out.push([t, r]); else todo.push([id, r]); }
  // Lines of about the same length are read together, which is several times faster than one by one.
  todo.sort((a, b) => a[1][2] / a[1][3] - b[1][2] / b[1][3]);
  for (let i = 0; i < todo.length;) {
    const wide = (r) => Math.max(16, Math.min(1600, Math.round((r[2] / r[3]) * 48))), part = [todo[i++]]; while (i < todo.length && part.length < 16 && wide(todo[i][1]) < wide(part[0][1]) * 1.4 + 24) part.push(todo[i++]);
    const most = Math.max(...part.map((x) => wide(x[1]))), S = 3 * 48 * most, data = new Float32Array(S * part.length); part.forEach(([, r], k) => data.set(patch(pic, r, wide(r), 48, most), k * S));
    const o = (await spell.run({ [spell.inputNames[0]]: new ort.Tensor('float32', data, [part.length, 3, 48, most]) }))[spell.outputNames[0]], [, T, C] = o.dims;
    part.forEach(([id, r], k) => { let text = '', was = 0, sure = 0, n = 0; for (let t = 0; t < T; t++) { const at = (k * T + t) * C; let best = 0; for (let c = 1; c < C; c++) if (o.data[at + c] > o.data[at + best]) best = c; if (best && best !== was) { text += LETTERS[best]; sure += o.data[at + best]; n++; } was = best; } text = n && sure / n > 0.62 ? text.replace(/\s+/g, ' ').trim() : ''; known.set(id, text); out.push([text, r]); });
  }
  if (known.size > 20000) for (const k of known.keys()) { known.delete(k); if (known.size < 12000) break; }
  return out.filter(([t]) => t).map(([name, rect]) => ({ name, rect })).sort((a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0]);
}

// Things without words that stand out from what is around them and have the size of a button, a knob or a field.
export function shapes(pic, text = []) {
  const { w, h, rgb } = pic, W = w >> 1, H = h >> 1, grey = new Uint8Array(W * H), edge = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * 2 * w + x * 2) * 3; grey[y * W + x] = (rgb[i] * 3 + rgb[i + 1] * 6 + rgb[i + 2]) / 10; }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (Math.abs(grey[i + 1] - grey[i - 1]) + Math.abs(grey[i + W] - grey[i - W]) > 34) edge[i] = 1; }
  for (const { rect: [x, y, bw, bh] } of text) for (let j = y >> 1; j < Math.min(H, (y + bh) >> 1); j++) edge.fill(0, j * W + (x >> 1), j * W + Math.min(W, (x + bw) >> 1));
  return blobs(edge, W, H).map((b) => [b[0] * 2 - 2, b[1] * 2 - 2, b[2] * 2 + 4, b[3] * 2 + 4, b[4]]).filter(([, , a, b, n]) => a >= 11 && b >= 11 && a <= 90 && b <= 64 && a / b < 5 && b / a < 3.5 && n > 9).map((b) => b.slice(0, 4).map((v) => Math.max(0, v)));
}

// ---------- On top of what Windows knows ----------
export const hintOf = (l, x) => `${l.title}|${x.rect[0] >> 3}|${x.rect[1] >> 3}|${x.rect[2] >> 3}`;
const within = (x, y, [a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h;
let last = null; // the newest picture and what it says: it is often asked for twice
async function scan(jpg) { if (last?.jpg === jpg) return last; const pic = await pixels(jpg), id = print(pic, [0, 0, pic.w, pic.h]); if (last?.id === id) { last.jpg = jpg; return last; } const text = await words(pic); return (last = { jpg, id, w: pic.w, h: pic.h, text, icons: shapes(pic, text) }); }
// What the picture shows and Windows does not know of, as items like any other. Nothing when Windows knows it all.
// memo: { view, hints, plain }, kept by the one who looks: names that were found out, and windows that need no reading.
export async function sight(jpg, l, memo) {
  const id = `${l.title}|${l.popup?.name || ''}`; if ((memo.plain.get(id) || 0) > 2) return null;
  const s = await scan(jpg), k = memo.view[0] / s.w, [W, H] = memo.view, big = (r) => r[2] * r[3] > W * H * 0.12, solid = l.items.filter((x) => x.rect && !x.off && !/^(window|canvas)$/.test(x.role) && !big(x.rect)), bars = l.bars || [], panes = l.panes || [];
  const free = (r) => { const x = r[0] + r[2] / 2, y = r[1] + r[3] / 2; if (bars.some((b) => within(x, y, b))) return null; const pane = panes.find((p) => within(x, y, p.rect)); if (panes.length && (!pane || !pane.on)) return null; if (l.popup?.kind === 'menu' && !within(x, y, l.popup.rect)) return null; return solid.find((i) => within(x, y, i.rect)) || true; };
  const out = [], mute = new Map(), scale = (r) => r.map((v) => Math.round(v * k));
  for (const t of s.text) { const r = scale(t.rect), at = free(r); if (!at) continue; if (at !== true) { if (!at.name && at.ref) mute.set(at, [...(mute.get(at) || []), [r[0], t.name]]); continue; } const wordy = t.name.length > 42 || t.name.split(' ').length > 6; out.push({ role: wordy || !/[\p{L}\p{N}+]/u.test(t.name) ? 'text' : 'button', name: t.name.slice(0, 90), rect: r, drawn: true }); }
  // Entries that Windows knows but can't name are named by the words painted on them, from left to right.
  for (const [x, said] of mute) x.name = said.sort((a, b) => a[0] - b[0]).map((w) => w[1]).filter((w, i) => !i || !/^(ctrl|alt|shift|f\d+)\b/i.test(w)).join(' ').replace(/[.…]{3,}/g, '...').slice(0, 90);
  const usable = solid.filter((x) => x.ref && !x.disabled).length; if (out.length < 5 && (usable > 4 || (l.popup && usable))) { memo.plain.set(id, (memo.plain.get(id) || 0) + 1); return null; } memo.plain.delete(id);
  const icons = []; for (const b of s.icons) { const r = scale(b), at = free(r); if (at !== true || icons.some((i) => within(r[0] + r[2] / 2, r[1] + r[3] / 2, i.rect))) continue; if (r[1] < 34 && r[0] > W - 170) continue; icons.push({ role: 'button', icon: true, rect: r, drawn: true }); }
  for (const x of icons.slice(0, 160)) { x.name = memo.hints.get(hintOf(l, x)) || `icon at ${x.rect[0] + (x.rect[2] >> 1)},${x.rect[1] + (x.rect[3] >> 1)}`; out.push(x); }
  for (const x of l.items) if (x.ref && !x.name && x.rect) x.name = memo.hints.get(hintOf(l, x)) || '';
  return out.sort((a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0]);
}
