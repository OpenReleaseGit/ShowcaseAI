// Draws one moment of the film on a canvas. The preview in the app and the final render both call this, so what is seen
// while editing is what is exported. Sizes are fractions of the frame, so 1080p and 4K look the same, and a tall frame
// gets type as big as a wide one of the same area.
import { BACKDROPS, SCALES } from './options.js';
import { GROW, SET, cursorAt, fitIn, frameAt, placeOn, seatOf, sourceAt, viewAt, winAt } from './timeline.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const out = (p) => 1 - (1 - clamp(p)) ** 4, inn = (p) => clamp(p) ** 3;
const back = (p) => { p = clamp(p); return 1 + 2.1 * (p - 1) ** 3 + 1.1 * (p - 1) ** 2; };
export const FONT = "'Archivo Variable', Archivo, 'Segoe UI', system-ui, sans-serif";
// The measure everything is sized by: 1080 for a 1920×1080 frame and for a 1080×1920 one.
export const unit = (W, H) => Math.sqrt(W * H) * 0.75;
const wide = (W, H) => W / H > 1.2, tall = (W, H) => H / W > 1.5;

// ---------- Colour ----------
const toHsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const a = Math.max(r, g, b), i = Math.min(r, g, b), d = a - i, l = (a + i) / 2; const h = !d ? 0 : a === r ? ((g - b) / d) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
const glow = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12, v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4); };
const hsl = (h, s, l) => `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}%)`;
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) || 0);
const lumOf = (hex) => { const [r, g, b] = rgbOf(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const alpha = (hex, a) => `rgba(${rgbOf(hex).join(',')},${a})`;
// The backdrop belongs to the app: its own strongest colour, deep enough that the window stands out and white reads on it.
export function paint(colors) {
  const c = colors?.accent || null, [h, s0, l0] = c ? toHsl(c) : [220, 0.08, 0.2], dull = !c || s0 < 0.18, warm = h > 38 && h < 75, s = dull ? 0.07 : clamp(s0, 0.35, 0.82);
  // Yellow gone dark is mud, so it stays bright and the type on it goes dark instead.
  if (warm && !dull) return { base: hsl(h, clamp(s0, 0.7, 0.95), 0.58), shape: hsl(h, clamp(s0, 0.7, 0.95), 0.64), deep: hsl(h - 4, 0.8, 0.5), ink: '#14161a', soft: 'rgba(20,22,26,.68)', mark: '#14161a' };
  // A dark app on a loud colour is hard to look at for minutes. It gets a deep, quiet tone of its own colour, light enough for
  // its edge to show.
  const night = colors?.ground && 0.2126 * colors.ground[0] + 0.7152 * colors.ground[1] + 0.0722 * colors.ground[2] < 70;
  if (night && !dull) { const q = clamp(s0 * 0.55, 0.28, 0.46); return { base: hsl(h, q, 0.2), shape: hsl(h, q, 0.25), deep: hsl(h, q, 0.15), ink: '#ffffff', soft: 'rgba(255,255,255,.74)', mark: hsl(h, clamp(s0, 0.5, 0.95), 0.78) }; }
  // Green and cyan look lighter than blue at the same lightness, so it goes down until white type reads on the lightest part.
  let l = dull ? 0.15 : clamp(l0 * 0.72, 0.24, 0.4); while (l > 0.12 && glow(h, s, l + 0.045) > 0.2) l -= 0.01;
  return { base: hsl(h, s, l), shape: hsl(h, s, l + 0.045), deep: hsl(h, s, l - 0.05), ink: '#ffffff', soft: 'rgba(255,255,255,.72)', mark: dull ? '#ffffff' : hsl(h, clamp(s0, 0.5, 0.95), 0.78) };
}
// The virtual desktop the window stands on: the app's own colour, a wallpaper, the person's colours or their picture.
export function lookOf(film) {
  const b = film.bg || {}, def = BACKDROPS[b.kind] || BACKDROPS.auto;
  if (def.kind === 'image' && b.image) return { image: true, base: '#101216', ink: '#ffffff', soft: 'rgba(255,255,255,.8)', mark: '#ffffff' };
  const stops = def.stops || (def.kind === 'solid' ? [b.color, b.color] : def.kind === 'gradient' ? [b.color, b.color2] : null);
  if (!stops || stops.some((x) => !/^#[0-9a-f]{6}$/i.test(x || ''))) return paint(film.colors);
  // Type is read against the lightest part it may stand on.
  const dark = Math.max(...stops.map(lumOf)) < 0.3;
  return { stops, base: stops[0], ink: dark ? '#ffffff' : '#14161a', soft: dark ? 'rgba(255,255,255,.74)' : 'rgba(20,22,26,.7)', mark: dark ? '#ffffff' : '#14161a', lit: dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.35)', dim: dark ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.06)' };
}

function backdrop(c, W, H, look, v = { x: 0.5, y: 0.5, z: 1 }, art) {
  // Everything behind the window lags behind the camera, for depth without decoration.
  const k = 1 + (v.z - 1) * 0.35, dx = (0.5 - v.x) * W * 0.5 * k, dy = (0.5 - v.y) * H * 0.5 * k;
  c.fillStyle = look.base; c.fillRect(0, 0, W, H);
  if (look.image) {
    if (art) { const s = Math.max(W / art.width, H / art.height) * 1.08 * (1 + (k - 1) * 0.5), w = art.width * s, h = art.height * s; c.drawImage(art, (W - w) / 2 + dx * 0.25, (H - h) / 2 + dy * 0.25, w, h); }
    c.fillStyle = 'rgba(8,9,12,.3)'; c.fillRect(0, 0, W, H); return;
  }
  if (look.stops) { const g = c.createLinearGradient(0, 0, W, H); look.stops.forEach((s, i) => g.addColorStop(i / Math.max(1, look.stops.length - 1), s)); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  const r = Math.max(H, W * 0.5625);
  c.save(); c.translate(W / 2 + dx, H / 2 + dy); c.scale(k, k); c.translate(-W / 2, -H / 2);
  c.fillStyle = look.stops ? look.lit : look.shape; c.beginPath(); c.arc(W * 0.86, H * 0.1, r * 0.62, 0, 7); c.fill(); c.fillStyle = look.stops ? look.dim : look.deep; c.beginPath(); c.arc(W * 0.06, H * 1.04, r * 0.5, 0, 7); c.fill(); c.restore();
}

const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
// A blurred shadow is slow, so each size is drawn once and stretched.
const shadows = new Map();
function shadow(c, x, y, w, h, r, U) {
  const key = `${Math.round(w / 8)}:${Math.round(h / 8)}:${Math.round(U)}`; let s = shadows.get(key);
  if (!s) {
    const q = 0.25, pad = U * 0.12, cv = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1); cv.width = Math.ceil((w + pad * 2) * q); cv.height = Math.ceil((h + pad * 2) * q);
    const g = cv.getContext('2d'); g.filter = `blur(${U * 0.026 * q}px)`; g.fillStyle = 'rgba(0,0,0,.42)'; rr(g, pad * q, (pad + U * 0.018) * q, w * q, h * q, r * q); g.fill(); g.filter = `blur(${U * 0.004 * q}px)`; g.fillStyle = 'rgba(0,0,0,.22)'; rr(g, pad * q, (pad + U * 0.003) * q, w * q, h * q, r * q); g.fill();
    s = { cv, pad }; if (shadows.size > 24) shadows.clear(); shadows.set(key, s);
  }
  c.drawImage(s.cv, x - s.pad, y - s.pad, w + s.pad * 2, h + s.pad * 2);
}

// ---------- The pointer and what it does ----------
function pointer(c, x, y, s, press, kind) {
  if (kind === 'none') return;
  c.save(); c.translate(x, y); c.scale(s * (1 - press * 0.14), s * (1 - press * 0.14)); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 5 * s; c.shadowOffsetY = 2 * s;
  if (kind === 'dot') { c.beginPath(); c.arc(0, 0, 10, 0, 7); c.fillStyle = 'rgba(255,255,255,.82)'; c.fill(); c.shadowColor = 'transparent'; c.lineWidth = 2; c.strokeStyle = 'rgba(12,13,15,.7)'; c.stroke(); c.restore(); return; }
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 17.2); c.lineTo(4.1, 13.5); c.lineTo(6.9, 19.8); c.lineTo(9.8, 18.5); c.lineTo(7.1, 12.4); c.lineTo(12.6, 12.1); c.closePath();
  c.fillStyle = kind === 'light' ? '#ffffff' : '#0c0d0f'; c.fill(); c.shadowColor = 'transparent'; c.lineWidth = 1.5; c.lineJoin = 'round'; c.strokeStyle = kind === 'light' ? '#0c0d0f' : '#ffffff'; c.stroke(); c.restore();
}
// What a click leaves behind. p runs from 0 to 1 over its life, r is the frame's measure.
function clickMark(c, x, y, p, r, kind, color) {
  c.save(); c.strokeStyle = color; c.fillStyle = color; const a = c.globalAlpha;
  if (kind === 'pulse') { c.globalAlpha = a * (1 - p) * 0.38; c.beginPath(); c.arc(x, y, r * (0.008 + 0.034 * p), 0, 7); c.fill(); c.globalAlpha = a * (1 - p) * 0.9; c.lineWidth = r * 0.0022; c.stroke(); }
  else if (kind === 'target') { c.globalAlpha = a * (1 - p ** 2) * 0.95; c.lineWidth = r * 0.003; c.beginPath(); c.arc(x, y, r * (0.04 - 0.028 * p), 0, 7); c.stroke(); c.globalAlpha = a * (1 - p) * 0.9; c.beginPath(); c.arc(x, y, r * 0.0045, 0, 7); c.fill(); }
  else { c.globalAlpha = a * (1 - p) * 0.9; c.lineWidth = r * 0.0032 * (1 - p * 0.5); c.beginPath(); c.arc(x, y, r * (0.006 + 0.03 * p), 0, 7); c.stroke(); }
  c.restore();
}

const font = (c, weight, px, stretch = 'normal') => { c.font = `${weight} ${px}px ${FONT}`; if ('fontStretch' in c) c.fontStretch = stretch; if ('letterSpacing' in c) c.letterSpacing = '0px'; };
// Breaks a line where it fits and evens the rows out, so the last one is never a single word.
function wrap(c, text, max) { const words = text.split(' '), all = (lim) => { const o = []; let l = ''; for (const w of words) { const t = l ? `${l} ${w}` : w; if (l && c.measureText(t).width > lim) { o.push(l); l = w; } else l = t; } o.push(l); return o; }; const n = all(max).length; let lo = max * 0.4, hi = max; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (all(m).length <= n && all(m).every((l) => c.measureText(l).width <= max)) hi = m; else lo = m; } return all(hi); }

// Words come up out of a line one after the other. t counts from when the first one starts.
function rise(c, text, x, y, px, t, { step = 70, dur = 620, leave = Infinity, align = 'left', style = 'rise' } = {}) {
  const words = text.split(' '), space = c.measureText(' ').width, full = c.measureText(text).width; let X = align === 'center' ? x - full / 2 : x;
  words.forEach((w, i) => {
    const ww = c.measureText(w).width, p = out((t - i * step) / dur), q = inn((t - leave - i * 22) / 300); if (p > 0 && q < 1) {
      c.save(); c.beginPath(); c.rect(X - px * 0.2, y - px * 1.02, ww + px * 0.4, px * 1.34); c.clip();
      if (style === 'punch') { const s = 0.6 + 0.4 * back((t - i * step) / (dur * 0.8)); c.globalAlpha *= clamp((t - i * step) / 120); c.translate(X + ww / 2, y - px * 0.35); c.scale(s, s); c.translate(-X - ww / 2, -y + px * 0.35); }
      c.fillText(w, X, y + (style === 'punch' ? 0 : (1 - p) * px * 1.25) - q * px * 1.25); c.restore();
    } X += ww + space;
  });
  return full;
}

const bar = (film, U) => (film.frame && film.frame !== 'none' ? U * 0.036 : 0);
const seat = (W, H, size, U, top, low) => seatOf(W, H, size, top, low), under = (film) => film.captions && (film.cap?.pos || 'bottom') === 'bottom';
const GROWN = GROW; // how long the window takes between its place in a scene and the one beside the title
const glide = (p) => { p = clamp(p); return p * p * p * (10 + p * (6 * p - 15)); };
// Where the app stands beside a title, or under it when the frame is not wide.
function beside(film, W, H, U, [a, b], t) {
  const side = wide(W, H); let h = side ? Math.min(H * 0.7, (W * 0.56 * b) / a) : Math.min(H * (tall(W, H) ? 0.44 : 0.5), (W * 0.84 * b) / a), w = (h * a) / b; if (!side && w > W * 0.84) { w = W * 0.84; h = (w * b) / a; }
  return { x: side ? W * 0.7 - w / 2 : (W - w) / 2, y: (side ? (H - h) / 2 - H * 0.02 : H * 0.4) - Math.min(t, 9000) * H * 0.0000022, w, h, rot: -0.022 * (side ? 1 : 0.5) };
}
// How a scene comes and goes.
function passage(kind, t, seg, W, H, s, film, U) {
  const e = out(t / seg.enter), l = kind === 'cut' || seg.stays ? 0 : inn((t - seg.dur + 260) / 260);
  if (kind === 'stay') return { a: 1, dx: 0, dy: 0, sc: 1, l };
  // The window comes forward from where the title card had it.
  if (kind === 'grow') { const q = 1 - glide(t / seg.enter), p = q > 0 && beside(film, W, H, U, seg.size, seg.was?.[0] ?? 1e4); return p ? { a: 1, dx: (p.x + p.w / 2 - s.x - s.w / 2) * q, dy: (p.y + p.h / 2 - s.y - s.h / 2) * q, sc: (p.w / s.w) ** q, rot: p.rot * q, piv: s, l } : { a: 1, dx: 0, dy: 0, sc: 1, l }; }
  if (kind === 'cut') return { a: 1, dx: 0, dy: 0, sc: 1, l };
  if (kind === 'fade') return { a: clamp(t / (seg.enter * 0.6)) * (1 - l), dx: 0, dy: 0, sc: 1, l };
  if (kind === 'slide') return { a: clamp(t / (seg.enter * 0.35)) * (1 - l), dx: (1 - e) * W * 0.42 - l * W * 0.1, dy: 0, sc: 1, l };
  if (kind === 'zoom') return { a: clamp(t / (seg.enter * 0.5)) * (1 - l), dx: 0, dy: 0, sc: 0.8 + 0.2 * e + 0.05 * l, l };
  return { a: clamp(t / (seg.enter * 0.45)) * (1 - l), dx: 0, dy: (1 - e) * H * 0.16 - l * H * 0.05, sc: 0.93 + 0.07 * e - 0.03 * l, l };
}
// The bar a window has on a desktop: three dots, and in a browser the address too.
function chrome(c, s, h, U, film, dark) {
  c.fillStyle = dark ? '#23262d' : '#e9ebee'; c.fillRect(s.x, s.y - h, s.w, h + 1);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((k, i) => { c.fillStyle = k; c.beginPath(); c.arc(s.x + h * (0.62 + i * 0.52), s.y - h / 2, h * 0.16, 0, 7); c.fill(); });
  const px = h * 0.42; font(c, 500, px); c.textAlign = 'center'; c.fillStyle = dark ? 'rgba(255,255,255,.72)' : 'rgba(20,22,26,.72)';
  const text = film.frame === 'browser' ? film.link || film.name : film.name, max = s.w * 0.5; let label = text || ''; while (label.length > 4 && c.measureText(label).width > max - px * 2) label = `${label.slice(0, -2)}…`;
  if (film.frame === 'browser') { const w = Math.max(s.w * 0.28, Math.min(max, c.measureText(label).width + px * 3)); c.save(); c.fillStyle = dark ? 'rgba(255,255,255,.09)' : 'rgba(20,22,26,.07)'; rr(c, s.x + s.w / 2 - w / 2, s.y - h * 0.82, w, h * 0.64, h * 0.32); c.fill(); c.restore(); }
  c.fillText(label, s.x + s.w / 2, s.y - h / 2 + px * 0.36); c.textAlign = 'left';
}

const groundOf = (film) => { const g = film.colors?.ground; return g ? `rgb(${g.map(Math.round).join(',')})` : '#16181d'; };
// The window the app really had at that moment. A program that makes itself small is shown small, never blown up or stretched.
function holder(take, t, pic, s, k) {
  const w = winAt(take, t), shape = pic ? pic.width / pic.height : 0, off = (r) => Math.abs(r / (s.w / s.h) - 1) > 0.03; let f = w ? fitIn(w, take.size) : null;
  if (pic && (!f || Math.abs(shape / (f.w / f.h) - 1) > 0.03)) f = off(shape) ? (shape > s.w / s.h ? { w: take.size[0], h: take.size[0] / shape } : { w: take.size[1] * shape, h: take.size[1] }) : null; if (!f) return s;
  const x = f.x ?? (take.size[0] - f.w) / 2, y = f.y ?? (take.size[1] - f.h) / 2; return { x: s.x + x * k, y: s.y + y * k, w: f.w * k, h: f.h * k };
}
function put(c, pic, o) { if (!pic) return; const a = pic.width / pic.height, b = o.w / o.h; if (Math.abs(a / b - 1) < 0.03) c.drawImage(pic, o.x, o.y, o.w, o.h); else { const w = a > b ? o.w : o.h * a, h = a > b ? o.w / a : o.h; c.drawImage(pic, o.x + (o.w - w) / 2, o.y + (o.h - h) / 2, w, h); } }
// What the voice is on right now: the rest of the window steps back a little and the thing gets a frame, which glides on to
// the next one when several are named in a row.
function spotlight(c, all, t, s, k, U, z, look) {
  const i = all?.findLastIndex((f) => t >= f.from) ?? -1; if (i < 0) return; const f = all[i], p = all[i - 1], n = all[i + 1], tied = p && f.from - p.to < 260, a = Math.min(tied ? 1 : out((t - f.from) / 340), n && n.from - f.to < 260 ? 1 : clamp((f.to - t) / 260)); if (a <= 0) return;
  const q = tied ? glide((t - f.from) / 420) : 1, pad = 7, at = (r) => [s.x + (r[0] - pad) * k, s.y + (r[1] - pad) * k, (r[2] + pad * 2) * k, (r[3] + pad * 2) * k], b = at(f.rect), from = tied ? at(p.rect) : b.map((v, j) => (j < 2 ? v - 10 * k * (1 - a) : v + 20 * k * (1 - a))), r = b.map((v, j) => (tied ? from[j] + (v - from[j]) * q : v + (from[j] - v))), R = Math.min(12 * k, r[3] / 2);
  const l = Math.max(r[0], s.x), y = Math.max(r[1], s.y), w = Math.min(r[0] + r[2], s.x + s.w) - l, h = Math.min(r[1] + r[3], s.y + s.h) - y; if (w < 4 || h < 4) return;
  c.save(); const g = c.globalAlpha; c.globalAlpha = g * a * 0.34; c.fillStyle = '#000'; c.beginPath(); c.rect(s.x, s.y, s.w, s.h); c.roundRect(l, y, w, h, R); c.fill('evenodd');
  c.globalAlpha = g * a; c.lineWidth = (U * 0.0032) / z ** 0.6; c.strokeStyle = look.mark; c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = U * 0.008; rr(c, l, y, w, h, R); c.stroke(); c.restore();
}

// ---------- A short ----------
// The app fills the frame. Every cut lands with a small push, and nothing around the window asks for attention.
function filled(c, W, H, x, take, at, im, v, t, { low, extra } = {}) {
  const { look, film, U } = x, kick = 1 + 0.05 * (1 - out(t / 260)), s = placeOn(W, H, take.size, { ...v, z: v.z * kick }, low), k = s.z, r = s.w < W * 1.02 ? U * 0.02 : U * 0.0125; backdrop(c, W, H, look, { x: 0.5, y: 0.5, z: 1 + (v.z - 1) * 0.3 }, film.art);
  const o = holder(take, at, im, s, k); shadow(c, o.x, o.y, o.w, o.h, r, U); c.save(); rr(c, o.x, o.y, o.w, o.h, r); c.clip(); c.fillStyle = groundOf(film); c.fillRect(o.x, o.y, o.w, o.h); put(c, im, o); extra?.(s, k, o); c.restore();
}
// The question of the film stands there from the very first frame, which is also what the video is picked by.
function shout(c, W, H, U, text, t, end, look) {
  if (!text) return; const max = W * 0.84, a = clamp((end - t) / 160); let px = U * 0.105, rows; for (; px > U * 0.05; px *= 0.94) { font(c, 840, px); rows = wrap(c, text, max); if (rows.length <= 3 && rows.every((r) => c.measureText(r).width <= max)) break; }
  const s = 1 + 0.06 * (1 - back(t / 320)), y0 = H * (tall(W, H) ? 0.165 : 0.08) + px, high = rows.length * px * 1.08; c.save(); c.globalAlpha = a; const g = c.createLinearGradient(0, 0, 0, y0 + high + px * 1.4); g.addColorStop(0, 'rgba(8,9,12,.9)'); g.addColorStop(0.78, 'rgba(8,9,12,.62)'); g.addColorStop(1, 'rgba(8,9,12,0)'); c.fillStyle = g; c.fillRect(0, 0, W, y0 + high + px * 1.4);
  c.translate(W / 2, y0 + high / 2); c.scale(s, s); c.translate(-W / 2, -y0 - high / 2); c.textAlign = 'center'; c.lineJoin = 'round'; rows.forEach((r, i) => { const y = y0 + i * px * 1.08; c.fillStyle = i === rows.length - 1 && look.mark !== '#14161a' ? look.mark : '#fff'; c.fillText(r, W / 2, y); }); c.restore();
}
// Who it was about, at the end, small enough not to stop the loop.
function tag(c, W, H, U, film, t) {
  const px = U * 0.046, small = px * 0.72, a = out(t / 240); font(c, 780, px); const w1 = c.measureText(film.name).width; font(c, 540, small); const w2 = film.link ? c.measureText(film.link).width : 0, w = Math.min(W * 0.86, Math.max(w1, w2) + px * 1.5), h = px * (film.link ? 2.75 : 1.8), x = W / 2 - w / 2, y = H * (tall(W, H) ? 0.165 : 0.08);
  c.save(); c.globalAlpha = a; c.translate(0, (1 - a) * -px); c.fillStyle = 'rgba(12,13,15,.9)'; rr(c, x, y, w, h, px * 0.5); c.fill(); c.textAlign = 'center'; font(c, 780, px); c.fillStyle = '#fff'; c.fillText(film.name, W / 2, y + px * 1.24); if (film.link) { font(c, 540, small); c.fillStyle = 'rgba(255,255,255,.74)'; c.fillText(film.link, W / 2, y + px * 2.2, W * 0.8); } c.restore();
}
function brief(c, W, H, seg, t, x) {
  const { look, picture, film, U } = x;
  if (seg.kind !== 'scene') {
    const now = reelAt(seg, null, t), shot = now && film.shots[now.r.shot]; if (shot) { const age = t - now.r.at, [vx, vy, vz] = now.r.v; filled(c, W, H, x, shot, now.t, picture(shot.id, frameAt(shot.frames, now.t)), { x: vx, y: vy, z: vz * (1 + age * 0.000028) }, seg.kind === 'open' && !now.i ? 1e4 : age, { low: true }); }
    if (seg.kind === 'open') shout(c, W, H, U, seg.line, t + 320, seg.dur + 320, look); else tag(c, W, H, U, film, t); return;
  }
  const { take } = x, fx = film.fx || {}, v = viewAt(seg, take, t), src = sourceAt(seg, t), hop = seg.cam.findLast((m) => m.from <= t && (m.jump || m.from === m.to)), pic = picture(take.id, frameAt(take.frames, src.t));
  filled(c, W, H, x, take, src.t, pic, v, Math.min(hop ? t - hop.from : 1e4, src.clip?.cut ? t - src.clip.at : 1e4), { extra: (s, k) => {
    spotlight(c, seg.focus, t, s, k, U * 1.5, 1, look); const cur = cursorAt(take, src.t); if (!cur) return; let press = 0; const size = (U / 1080) * 2.7 * (fx.size || 1), X = s.x + cur[0] * k, Y = s.y + cur[1] * k;
    for (const h of seg.clicks) { const age = t - h.at; if (age < -90 || age > 620) continue; press = Math.max(press, age < 0 ? 1 + age / 90 : clamp(1 - age / 160)); if (age >= 0 && fx.click !== false) { const at = cursorAt(take, h.t); clickMark(c, s.x + at[0] * k, s.y + at[1] * k, out(age / 620), U * 2, fx.clickStyle, fx.color || '#ff4d3d'); } }
    pointer(c, X, Y, size, press, fx.cursor || 'arrow');
  } });
}

function scene(c, W, H, seg, t, x) {
  // One scene melts into the next while the window stays where it is.
  if (seg.trans === 'stay' && t < seg.enter && !x.flat) {
    const { tl } = x.film, was = tl.segs[tl.segs.indexOf(seg) - 1]; if (was?.kind === 'scene') {
      scene(c, W, H, was, was.dur - 1, { ...x, take: x.film.shots[was.id], flat: true }); const top = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : new OffscreenCanvas(W, H), g = top.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.textBaseline = 'alphabetic'; scene(g, W, H, seg, t, { ...x, flat: true }); c.save(); c.globalAlpha = glide(t / seg.enter); c.drawImage(top, 0, 0); c.restore(); return;
    }
  }
  const { take, look, picture, film, U } = x, fx = film.fx || {}, top = bar(film, U), s = seat(W, H, seg.size, U, top, under(film)), v = viewAt(seg, take, t), k = s.w / seg.size[0], go = passage(seg.trans || 'rise', t, seg, W, H, s, film, U);
  // The camera works in the frame's own space: looking at a spot in the window moves everything around it.
  const ax = (s.x + v.x * k) / W, ay = (s.y + v.y * k) / H, near = clamp((v.z - 1) / 0.25), px = 0.5 + (ax - 0.5) * near,
    // A slight push-in keeps the title in view; only a real close-up may leave it behind.
    py = Math.min(0.5 + (ay - 0.5) * near, 0.5 / v.z + 0.03 + clamp((v.z - 1.06) / 0.2));
  backdrop(c, W, H, look, { x: px, y: py, z: v.z }, film.art);
  c.save(); c.translate(W / 2, H / 2); c.scale(v.z, v.z); c.translate(-px * W, -py * H);
  c.save(); c.globalAlpha = go.a; const [mx, my] = go.piv ? [s.x + s.w / 2, s.y + s.h / 2] : [W / 2, H / 2]; c.translate(mx + go.dx, my + go.dy); if (go.rot) c.rotate(go.rot); c.scale(go.sc, go.sc); c.translate(-mx, -my);
  const r = U * 0.0125, src = sourceAt(seg, t), n = frameAt(take.frames, src.t), pic = picture(take.id, n), o = holder(take, src.t, pic, s, k);
  shadow(c, o.x, o.y - top, o.w, o.h + top, r, U); c.save(); rr(c, o.x, o.y - top, o.w, o.h + top, r); c.clip(); c.fillStyle = groundOf(film); c.fillRect(o.x, o.y, o.w, o.h); put(c, pic, o);
  // Where housekeeping was cut out, the two sides melt into each other.
  if (src.clip?.cut && t - src.clip.at < 240 && src.i) { const was = picture(take.id, frameAt(take.frames, seg.clips[src.i - 1].b)); if (was) { const a = c.globalAlpha; c.globalAlpha = a * (1 - (t - src.clip.at) / 240); put(c, was, o); c.globalAlpha = a; } }
  if (top) chrome(c, o, top, U, film, film.colors?.ground ? 0.2126 * film.colors.ground[0] + 0.7152 * film.colors.ground[1] + 0.0722 * film.colors.ground[2] < 110 : false);
  spotlight(c, seg.focus, t, s, k, U, v.z, look);
  const cur = cursorAt(take, src.t), hits = seg.clicks.filter((h) => t >= h.at - 90 && t - h.at < 620); let press = 0;
  if (cur) {
    const cx = s.x + cur[0] * k, cy = s.y + cur[1] * k, size = ((U / 1080) * 1.75 * (fx.size || 1)) / v.z ** 0.45;
    if (fx.halo && fx.cursor !== 'none') { c.save(); c.fillStyle = alpha(fx.color || '#ff4d3d', 0.2); c.beginPath(); c.arc(cx, cy, size * 17, 0, 7); c.fill(); c.restore(); }
    for (const h of hits) { const age = t - h.at; press = Math.max(press, age < 0 ? 1 + age / 90 : clamp(1 - age / 160)); if (age >= 0 && fx.click !== false) { const at = cursorAt(take, h.t); clickMark(c, s.x + at[0] * k, s.y + at[1] * k, out(age / 620), U / v.z ** 0.3, fx.clickStyle, fx.color || '#ff4d3d'); } }
    // Close up, the pointer grows less than the picture does.
    pointer(c, cx, cy, size, press, fx.cursor || 'arrow');
  }
  c.restore(); c.restore();
  const back0 = 1 - clamp((v.z - 1.04) / 0.1); // close up there is no room for the title, and half of one is worse than none
  if (seg.title && back0 > 0) { const size = U * 0.036; font(c, 680, size); c.fillStyle = look.ink; c.textAlign = 'left'; c.globalAlpha = (1 - go.l) * back0; rise(c, seg.title, s.x + U * 0.004, s.y - top - U * 0.03, size, t - (seg.trans === 'grow' ? 380 : 120), { dur: 560, style: 'rise' }); c.globalAlpha = 1; }
  c.restore();
}

// Which picture the title card shows at a moment of its little reel.
const reelAt = (seg, take, t) => { const i = seg.reel ? seg.reel.findLastIndex((r) => t >= r.at) : -1; return i < 0 ? null : { i, r: seg.reel[i], t: Math.min(seg.reel[i].b, seg.reel[i].a + (t - seg.reel[i].at)) }; };
function card(c, W, H, seg, t, x) {
  const { look, picture, film, U } = x, open = seg.kind === 'open', hot = (open && seg.cold) || 0, leave = open ? inn((t - seg.dur + 300) / 300) : 0, side = wide(W, H); backdrop(c, W, H, look, undefined, film.art);
  const t0 = t; if (!open) t += 190; // the last scene has just left, so the end card is already on its way in
  const size = U * (seg.title.length > 16 ? 0.105 : 0.14), L = W * (side ? 0.05 : 0.08), max = W * (side ? 0.34 : 0.84), mid = side ? H / 2 : H * (tall(W, H) ? 0.25 : 0.2);
  // The app itself stands beside its name. Before the first scene it shows a moment of what is coming, one after the other.
  const now = open && reelAt(seg, null, t), shot = film.shots[now ? now.r.shot : seg.shot], pic = shot && picture(shot.id, now ? frameAt(shot.frames, now.t) : shot.frames.length - 1);
  if (shot) {
    const p = beside(film, W, H, U, shot.size, t0), q = open && !seg.stays ? leave : 0, whole = { x: 0, y: 0, w: p.w, h: p.h }, kk = p.w / shot.size[0], show = (take, im, at) => { const o = holder(take, at, im, whole, kk); if (o === whole) put(c, im, whole); else { c.fillStyle = groundOf(film); c.fillRect(0, 0, p.w, p.h); put(c, im, o); } }; let X = p.x, Y = p.y, k = 1, rot = p.rot, a = 1;
    if (!open && seg.trans === 'grow') { const top = bar(film, U), s = seat(W, H, shot.size, U, top, under(film)), e = 1 - glide(t0 / GROWN); k = (s.w / p.w) ** e; rot *= 1 - e; X += (s.x + s.w / 2 - p.x - p.w / 2) * e; Y += (s.y + s.h / 2 - p.y - p.h / 2) * e; }
    // A film that begins in the middle of it: the window fills the frame, close on what happens, one hard cut after the other.
    // Then it makes room for the title.
    else if (hot) {
      const s = seat(W, H, shot.size, U, bar(film, U), under(film)), e = glide((t - hot) / SET), r = t < hot ? now.r : seg.reel[now.i - 1] || now.r, age = Math.min(t, hot) - r.at, [vx, vy, vz] = r.v || [shot.size[0] / 2, shot.size[1] / 2, 1], z = vz * (1 + 0.035 * clamp(age / 2600)) * (1 + 0.045 * (1 - out(age / 280))), ks = s.w / shot.size[0], near = clamp((vz - 1) / 0.25);
      const px = 0.5 + ((s.x + vx * ks) / W - 0.5) * near, py = 0.5 + ((s.y + vy * ks) / H - 0.5) * near, cx = W / 2 + (s.x + s.w / 2 - px * W) * z, cy = H / 2 + (s.y + s.h / 2 - py * H) * z;
      k = ((s.w * z) / p.w) ** (1 - e); rot *= e; X = cx + (p.x + p.w / 2 - cx) * e - p.w / 2; Y = cy + (p.y + p.h / 2 - cy) * e - p.h / 2; a = clamp(t / 140) * (1 - q);
    }
    else { const e = 1 - out((t - 120) / 900); a = clamp((t - 120) / 260) * (1 - q); X += e * W * (side ? 0.3 : 0); Y += e * H * (side ? 0.06 : 0.12); }
    c.save(); c.globalAlpha = a; c.translate(X + p.w / 2, Y + p.h / 2); c.rotate(rot); c.scale(k, k); c.translate(-p.w / 2, -p.h / 2); shadow(c, 0, 0, p.w, p.h, U * 0.012, U); c.save(); rr(c, 0, 0, p.w, p.h, U * 0.012); c.clip(); c.fillStyle = groundOf(film); c.fillRect(0, 0, p.w, p.h);
    show(shot, pic, now ? now.t : shot.frames.at(-1));
    // The next moment wipes over the one before.
    if (now?.i && !hot) { const w = seg.reel[now.i - 1], e = glide((t - now.r.at) / 320), old = film.shots[w.shot], im = e < 1 && old && picture(old.id, frameAt(old.frames, w.b)); if (im) { c.save(); c.globalAlpha = a; c.beginPath(); c.rect(p.w * e, 0, p.w * (1 - e), p.h); c.clip(); show(old, im, w.b); c.restore(); } }
    c.restore(); c.restore();
  }
  c.textAlign = 'left'; c.fillStyle = look.ink;
  if (open) {
    const D = seg.dur - (hot && hot + 200); if (hot) t -= hot + 200; if (hot && t < 0) return;
    font(c, 780, size, 'normal'); let px = size; const fit = Math.min(1, max / Math.max(...seg.title.split(' ').map((w) => c.measureText(w).width))); px *= fit; font(c, 780, px); const rows = wrap(c, seg.title, max), small = U * 0.041; font(c, 480, small); const sub = seg.line ? wrap(c, seg.line, max) : [], high = rows.length * px * 1.02 + sub.length * small * 1.3 + U * 0.03; let y = mid - high / 2 + px * 0.82;
    rows.forEach((l, i) => { font(c, 780, px); c.fillStyle = look.ink; rise(c, l, L, y, px, t - 200 - i * 90, { leave: D - 480 - 200, style: film.title }); y += px * 1.02; }); y += U * 0.03 - px * 0.82 + small * 0.6; sub.forEach((l, i) => { font(c, 480, small); c.fillStyle = look.soft; rise(c, l, L, y, small, t - 620 - i * 80, { step: 36, leave: D - 420 - 620 }); y += small * 1.3; });
  } else {
    if (seg.trans === 'grow') t -= 520; // not while the window is still passing by
    const big = U * 0.074, small = U * 0.036; font(c, 740, big); const rows = wrap(c, seg.line || film.name, max); let y = mid - ((rows.length - 1) * big * 1.08) / 2 - U * 0.01; rows.forEach((l, i) => { font(c, 740, big); c.fillStyle = look.ink; rise(c, l, L, y, big, t - 240 - i * 90); y += big * 1.08; });
    font(c, 560, small); c.fillStyle = look.soft; if (seg.line) rise(c, film.name, L, y - big * 0.22 + small, small, t - 700); if (film.link) { font(c, 480, small * 0.86); rise(c, film.link, L, y - big * 0.22 + small * (seg.line ? 2.5 : 1), small, t - 820); }
  }
}

// ---------- Words on the picture ----------
const capEdge = (W, H, pos) => (pos === 'top' ? H * (tall(W, H) ? 0.11 : 0.05) : pos === 'middle' ? H * (tall(W, H) ? 0.63 : 0.5) : H * (tall(W, H) ? 0.8 : 0.955));
function caption(c, W, H, U, cues, T, o = {}) {
  const q = cues.find((x) => T >= x.at && T < x.end); if (!q) return; const style = o.style || 'box', px = U * 0.034 * (o.scale || 1) * (style === 'minimal' ? 0.9 : 1), text = q.words.map((w) => w.w).join(' '), weight = style === 'box' ? 600 : style === 'minimal' ? 500 : 780; font(c, weight, px); c.textAlign = 'left';
  const rows = wrap(c, text, W * (wide(W, H) ? 0.62 : 0.84)), most = Math.max(...rows.map((r) => c.measureText(r).width)), pad = px * 0.62, h = rows.length * px * 1.32 + pad * 1.1, edge = capEdge(W, H, o.pos), y = o.pos === 'top' ? edge : o.pos === 'middle' ? edge - h / 2 : edge - h, p = out((T - q.at) / 170), now = q.words.findLastIndex((w) => T >= w.at), accent = o.color || '#ff4d3d';
  c.save(); c.globalAlpha = p; c.lineJoin = 'round';
  if (style === 'box') { c.fillStyle = 'rgba(12,13,15,.86)'; rr(c, W / 2 - most / 2 - pad, y, most + pad * 2, h, px * 0.42); c.fill(); }
  let i = 0; const space = c.measureText(' ').width;
  rows.forEach((r, k) => {
    let X = W / 2 - c.measureText(r).width / 2; const Y = y + pad * 0.55 + px * (0.98 + k * 1.32);
    for (const w of r.split(' ')) {
      const ww = c.measureText(w).width, said = T >= q.words[i].at;
      if (style === 'box') { c.fillStyle = said ? '#fff' : 'rgba(255,255,255,.5)'; c.fillText(w, X, Y); }
      else if (style === 'minimal') { c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = px * 0.3; c.shadowOffsetY = px * 0.05; c.fillStyle = '#fff'; c.fillText(w, X, Y); }
      else {
        if (style === 'pop' && i === now) { c.fillStyle = accent; rr(c, X - px * 0.16, Y - px * 0.95, ww + px * 0.32, px * 1.26, px * 0.22); c.fill(); }
        c.lineWidth = px * 0.2; c.strokeStyle = 'rgba(12,13,15,.92)'; if (!(style === 'pop' && i === now)) c.strokeText(w, X, Y);
        c.fillStyle = style === 'outline' && i === now ? '#ffd84d' : '#fff'; c.fillText(w, X, Y);
      }
      X += ww + space; i++;
    }
  });
  c.restore();
}

// One to four large words that land on the picture for a moment. A number runs up to where it belongs.
function slam(c, W, H, U, seg, t, look) {
  const q = seg.pops?.find((x) => t >= x.at && t < x.to); if (!q) return false; const age = t - q.at, a = clamp(age / 110) * (1 - inn((t - q.to + 220) / 220)), num = q.text.match(/\d+(?:[.,]\d+)*/), part = num && (Number(num[0].replace(/,/g, '')) < 20 ? 1 : out(age / 520));
  const text = !num ? q.text : q.text.replace(num[0], () => { const s = num[0], point = s.match(/\.(\d+)$/)?.[1].length || 0, group = /,\d{3}/.test(s), v = Number(s.replace(/,/g, '')) * part; return !Number.isFinite(v) || part > 0.995 ? s : group ? Math.round(v).toLocaleString('en-US') : v.toFixed(point); });
  let px = U * (wide(W, H) ? 0.2 : 0.17), rows; const max = W * 0.84; for (; px > U * 0.06; px *= 0.94) { font(c, 820, px); rows = wrap(c, q.text, max); if (rows.length <= (wide(W, H) ? 1 : 3) && rows.every((r) => c.measureText(r).width <= max)) break; }
  c.save(); c.globalAlpha = a; c.fillStyle = 'rgba(8,9,12,.66)'; c.fillRect(0, 0, W, H); const s = 1 + 0.42 * (1 - back(age / 300)) + 0.02 * clamp(age / 1500), full = rows.map((r) => c.measureText(r).width), y0 = H * 0.5 - ((rows.length - 1) * px * 1.02) / 2 + px * 0.34;
  c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2); c.textAlign = 'center'; c.fillStyle = '#fff'; c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = px * 0.16; (rows.length === 1 ? [text] : rows).forEach((r, i) => c.fillText(r, W / 2, y0 + i * px * 1.02));
  c.shadowColor = 'transparent'; const w = Math.max(...full) * out((age - 90) / 420); c.fillStyle = look.mark === '#14161a' ? '#ffd84d' : look.mark; c.fillRect(W / 2 - Math.max(...full) / 2, y0 + (rows.length - 1) * px * 1.02 + px * 0.2, w, px * 0.055); c.restore(); return true;
}

// Keys as they are pressed: what is typed runs along in a strip, and a key with a name gets a cap of its own.
const KEYCAPS = { Enter: '⏎ Enter', Escape: 'Esc', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Backspace: '⌫', Delete: 'Del', ' ': 'Space', Control: 'Ctrl', Meta: '⌘', Alt: 'Alt', Shift: '⇧ Shift', Tab: '⇥ Tab' };
const KEY_HOLD = 900, KEY_FADE = 260;
const keysNow = (seg, t) => { const all = seg.keys; if (!all?.length) return null; let i = -1; for (let k = 0; k < all.length && all[k].at <= t; k++) i = k; if (i < 0 || t - all[i].at > KEY_HOLD + KEY_FADE) return null; let j = i; while (j > 0 && all[j - 1].n === all[i].n && !all[j - 1].named === !all[i].named && all[j].at - all[j - 1].at < 1600) j--; return all.slice(j, i + 1); };
function keycast(c, W, H, U, seg, t, o) {
  const group = keysNow(seg, t); if (!group) return; const last = group.at(-1), age = t - last.at, px = U * 0.027, pad = px * 0.55, h = px * 1.9, side = wide(W, H);
  const y = (side ? H * 0.955 : capEdge(W, H, 'bottom') - (o.captions && o.pos === 'bottom' ? U * 0.034 * (o.scale || 1) * 3.3 : 0) - U * 0.012) - h, pop = 1 + 0.07 * (1 - clamp(age / 130));
  c.save(); c.globalAlpha = clamp(1 - (age - KEY_HOLD) / KEY_FADE) * clamp((t - group[0].at) / 90 + 0.35); font(c, 600, px); c.textAlign = 'left';
  const caps = last.named ? String(last.k).split('+').map((k) => KEYCAPS[k] || k) : null; let text = caps ? '' : group.map((k) => k.k).join('');
  const max = W * (side ? 0.15 : 0.6); if (!caps) while (text.length > 3 && c.measureText(`…${text}`).width > max) text = text.slice(1); if (!caps && text.length < group.length) text = `…${text}`;
  const widths = caps ? caps.map((k) => c.measureText(k).width + pad * 2) : [c.measureText(text).width + pad * 2 + px * 0.5], gap = px * 0.35, total = widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1); let X = side ? U * 0.045 : W / 2 - total / 2;
  c.translate(X + total / 2, y + h / 2); c.scale(pop, pop); c.translate(-X - total / 2, -y - h / 2);
  widths.forEach((w, i) => {
    c.fillStyle = 'rgba(12,13,15,.88)'; rr(c, X, y, w, h, px * 0.4); c.fill(); c.lineWidth = Math.max(1, U * 0.0014); c.strokeStyle = 'rgba(255,255,255,.28)'; c.stroke();
    c.fillStyle = '#fff'; c.fillText(caps ? caps[i] : text, X + pad, y + h / 2 + px * 0.35);
    if (!caps && age < KEY_HOLD) { c.fillStyle = o.color || '#ff4d3d'; c.fillRect(X + w - pad - px * 0.12, y + h * 0.26, px * 0.12, h * 0.48); }
    X += w + gap;
  });
  c.restore();
}

// film: { tl, shots: {id: take}, colors, name, link, title, captions, cap, bg, frame, fx, art }. picture(id, n) hands over a
// loaded frame, or nothing yet.
export function draw(c, W, H, film, T, picture) {
  const seg = film.tl.segs.findLast((g) => g.at <= T) || film.tl.segs[0]; if (!seg) return; const t = T - seg.at, look = (film.look ||= lookOf(film)), U = unit(W, H), fx = film.fx || {}, cap = film.cap || {};
  c.save(); c.globalAlpha = 1; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.textBaseline = 'alphabetic';
  if (film.tl.short) brief(c, W, H, seg, t, { take: film.shots[seg.id], look, picture, film, U });
  else if (seg.kind === 'scene') scene(c, W, H, seg, t, { take: film.shots[seg.id], look, picture, film, U }); else card(c, W, H, seg, t, { look, picture, film, U });
  const big = seg.kind === 'scene' && slam(c, W, H, U, seg, t, look);
  if (!big && !film.tl.short && seg.kind === 'scene' && fx.keys !== false) keycast(c, W, H, U, seg, t, { captions: film.captions, pos: cap.pos || 'bottom', scale: cap.scale, color: fx.color });
  if (film.captions && !(big && film.tl.short)) caption(c, W, H, U, film.tl.cues, T, { ...cap, scale: (cap.scale || 1) * (film.tl.short ? 1.45 : 1), color: fx.color }); c.restore();
}
// One still that says what the film is about: a few large words, and the app beside or under them, close enough to read.
export function poster(c, W, H, film, { text, shot, size }) {
  const look = (film.look ||= lookOf(film)), U = unit(W, H), side = wide(W, H), big = tall(W, H); c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; backdrop(c, W, H, look, undefined, film.art);
  const L = W * (side ? 0.055 : 0.07), max = W * (side ? 0.43 : 0.86), words = String(text || film.name || '').trim();
  if (shot && size) {
    const [a, b] = size, h = side ? H * 0.98 : Math.max(H * 0.5, (W * 0.95 * b) / a), w = (h * a) / b, X = side ? W * 0.53 : W * 0.09, Y = side ? H * 0.12 : H * (big ? 0.42 : 0.44);
    c.save(); c.translate(X, Y); c.rotate(-0.035); shadow(c, 0, 0, w, h, U * 0.02, U); rr(c, 0, 0, w, h, U * 0.02); c.clip(); c.drawImage(shot, 0, 0, w, h); c.restore();
  }
  let px = U * (side ? 0.15 : 0.145), rows = []; const room = side ? H * 0.72 : H * (big ? 0.28 : 0.32);
  for (; px > U * 0.05; px *= 0.94) { font(c, 800, px); rows = wrap(c, words, max); if (rows.length * px * 1.04 <= room && rows.every((r) => c.measureText(r).width <= max)) break; }
  const small = U * 0.04, high = rows.length * px * 1.04; let y = (side ? H * 0.5 - high / 2 + small * 0.9 : H * (big ? 0.24 : 0.23) - high / 2 + small * 0.9) + px * 0.8;
  font(c, 640, small); c.fillStyle = look.soft; if (film.name && film.name.toLowerCase() !== words.toLowerCase()) c.fillText(film.name, L, y - px * 0.8 - small * 0.75);
  font(c, 800, px); c.fillStyle = look.ink; for (const r of rows) { c.fillText(r, L, y); y += px * 1.04; }
  c.restore();
}
// The frames a moment needs, so a renderer can have them ready.
export function needs(film, T) {
  const seg = film.tl.segs.findLast((g) => g.at <= T); if (!seg) return []; const t = T - seg.at;
  if (seg.kind !== 'scene') { const s = film.shots[seg.shot], now = reelAt(seg, null, t); if (!now) return s ? [[s.id, s.frames.length - 1]] : []; const of = (r, at) => { const k = film.shots[r.shot]; return k ? [[k.id, frameAt(k.frames, at)]] : []; }; return [...of(now.r, now.t), ...(now.i && t - now.r.at < 330 ? of(seg.reel[now.i - 1], seg.reel[now.i - 1].b) : [])]; }
  const at = (g, x) => { const take = film.shots[g.id], src = sourceAt(g, x), list = [[take.id, frameAt(take.frames, src.t)]]; if (src.clip?.cut && src.i) list.push([take.id, frameAt(take.frames, g.clips[src.i - 1].b)]); return list; }, was = seg.trans === 'stay' && t < seg.enter && film.tl.segs[film.tl.segs.indexOf(seg) - 1];
  return [...at(seg, t), ...(was?.kind === 'scene' ? at(was, was.dur - 1) : [])];
}
// Two moments with the same mark look the same, so a renderer can reuse the picture. Empty while something moves by itself.
export function mark(film, T) {
  const seg = film.tl.segs.findLast((g) => g.at <= T); if (!seg || seg.kind !== 'scene') return ''; const t = T - seg.at, src = sourceAt(seg, t);
  if (film.tl.short && seg.cam.some((m) => (m.jump || m.from === m.to) && t >= m.from && t < m.from + 280)) return '';
  if (seg.pops?.some((q) => t >= q.at - 20 && t <= q.to + 20) || seg.focus?.some((f) => t >= f.from - 20 && t <= f.to + 20) || t < Math.max(seg.enter, 380 + 560 + seg.title.split(' ').length * 70) || t > seg.dur - 262 || (src.clip?.cut && t - src.clip.at < 240) || seg.clicks.some((h) => t >= h.at - 90 && t - h.at < 620)) return '';
  if (film.fx?.keys !== false && keysNow(seg, t)) return '';
  const q = film.captions && film.tl.cues.find((x) => T >= x.at && T < x.end); if (q && T - q.at < 170) return '';
  const take = film.shots[seg.id], v = viewAt(seg, take, t); return [seg.id, frameAt(take.frames, src.t), v.x.toFixed(2), v.y.toFixed(2), v.z.toFixed(4), cursorAt(take, src.t)?.map((n) => n.toFixed(1)), q ? `${q.at}/${q.words.filter((w) => T >= w.at).length}` : ''].join('|');
}
// Only an address that everybody can open goes into the picture. A path on somebody's computer never does.
export const publicLink = (s) => (/^(repo|url)$/.test(s?.kind) && /^https?:\/\/[^/]+\.[a-z]{2,}([:/]|$)/i.test(s.value) && !/^https?:\/\/(localhost|\d+\.\d+\.\d+\.\d+|[^/]*\.(local|lan|internal|test))([:/]|$)/i.test(s.value) ? s.value.replace(/^https?:\/\/([^/@]*@)?(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '') : '');
// Everything draw() needs, from a project.
export function filmOf(p, tl, styles) {
  const b = p.brief;
  return {
    tl, shots: Object.fromEntries(p.scenes.filter((s) => s.take).map((s) => [s.id, s.take])), colors: p.app?.colors, name: p.script?.open?.title || p.app?.name || p.name,
    link: publicLink(p.source), title: styles[b.style]?.title, captions: b.captions,
    cap: { style: b.capStyle || 'box', pos: b.capPos || 'bottom', scale: SCALES[b.capSize] || 1 },
    bg: { kind: b.bg || 'auto', color: b.bgColor, color2: b.bgColor2, image: b.bgImage }, frame: b.frame || 'none',
    fx: { cursor: b.cursor || 'arrow', size: SCALES[b.cursorSize] || 1, halo: !!b.halo, click: b.clickFx !== false, clickStyle: b.clickStyle || 'ring', color: b.fxColor || '#ff4d3d', keys: b.keyFx !== false },
  };
}
// What of the person's choices changes the picture. A renderer keeps a segment until one of these does.
export const lookKey = (b) => JSON.stringify([b.captions, b.capStyle, b.capPos, b.capSize, b.bg, b.bg === 'solid' || b.bg === 'gradient' ? [b.bgColor, b.bgColor2] : 0, b.bg === 'image' ? b.bgImage : 0, b.frame, b.cursor, b.cursorSize, b.halo, b.clickFx, b.clickStyle, b.fxColor, b.keyFx]);
