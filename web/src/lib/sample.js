// A few seconds of a made-up app, put through the real timeline and the real drawing code, so every choice about the look
// can be judged before anything is filmed.
import { STYLES, viewportOf } from '../../../shared/options.js';
import { timeline } from '../../../shared/timeline.js';
import { filmOf } from '../../../shared/compose.js';

const INK = '#1c2230', SOFT = '#8a93a6', LINE = '#e4e7ee', BLUE = '#3b6cf6';
const box = (c, x, y, w, h, r, fill, line) => { c.beginPath(); c.roundRect(x, y, w, h, r); if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = 1; c.stroke(); } };
// The made-up app at one window size: the picture, and where its button, its field and its list are.
function screen([W, H]) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), narrow = W < 900, u = Math.min(W, H) / 100, side = narrow ? 0 : Math.round(W * 0.17), pad = Math.round(u * 3.4), top = Math.round(u * 9), x0 = side + pad, w = W - side - pad * 2;
  c.fillStyle = '#f7f8fb'; c.fillRect(0, 0, W, H);
  if (side) { c.fillStyle = '#fff'; c.fillRect(0, 0, side, H); c.fillStyle = LINE; c.fillRect(side, 0, 1, H); box(c, pad * 0.6, pad * 0.7, u * 4, u * 4, u, BLUE); ['Board', 'Calendar', 'People', 'Reports', 'Settings'].forEach((t, i) => { const y = top + pad * 0.6 + i * u * 6.4; if (!i) box(c, pad * 0.4, y - u * 2.9, side - pad * 0.8, u * 4.8, u, '#eef2ff'); c.fillStyle = i ? SOFT : BLUE; c.font = `${i ? 500 : 600} ${u * 1.9}px system-ui, sans-serif`; c.fillText(t, pad * 0.9, y); }); }
  c.fillStyle = '#fff'; c.fillRect(side + 1, 0, W - side, top); c.fillStyle = LINE; c.fillRect(side, top, W - side, 1);
  c.fillStyle = INK; c.font = `700 ${u * 3}px system-ui, sans-serif`; c.fillText('This week', x0, top * 0.64);
  const bw = u * 17, bh = u * 5, button = [W - pad - bw, (top - bh) / 2, bw, bh]; box(c, ...button, u, BLUE); c.fillStyle = '#fff'; c.font = `600 ${u * 1.9}px system-ui, sans-serif`; c.textAlign = 'center'; c.fillText('New task', button[0] + bw / 2, button[1] + bh * 0.63); c.textAlign = 'left';
  const cards = narrow ? 2 : 3, gap = u * 2, cw = (w - gap * (cards - 1)) / cards, cy = top + pad, ch = u * 13;
  [['Open', '12'], ['Due today', '4'], ['Done', '31']].slice(0, cards).forEach(([t, n], i) => { const x = x0 + i * (cw + gap); box(c, x, cy, cw, ch, u * 1.4, '#fff', LINE); c.fillStyle = SOFT; c.font = `500 ${u * 1.8}px system-ui, sans-serif`; c.fillText(t, x + u * 2.2, cy + u * 4.2); c.fillStyle = INK; c.font = `700 ${u * 4.4}px system-ui, sans-serif`; c.fillText(n, x + u * 2.2, cy + u * 10.2); });
  const ly = cy + ch + gap, lh = H - ly - pad, list = [x0, ly, w, lh]; box(c, ...list, u * 1.4, '#fff', LINE);
  const input = [x0 + u * 2.2, ly + u * 2.2, w - u * 4.4, u * 5.6]; box(c, ...input, u, '#fff', '#c9cfdb'); c.fillStyle = SOFT; c.font = `400 ${u * 1.9}px system-ui, sans-serif`; c.fillText('Add a task', input[0] + u * 1.8, input[1] + u * 3.5);
  const rows = Math.max(2, Math.floor((lh - u * 11) / (u * 6.6)));
  ['Plan the launch', 'Write release notes', 'Record the demo', 'Invite the team', 'Review feedback', 'Update pricing page', 'Book user calls', 'Ship the beta'].slice(0, rows).forEach((t, i) => { const y = input[1] + input[3] + u * 2 + i * u * 6.6; c.fillStyle = LINE; c.fillRect(x0 + u * 2.2, y, w - u * 4.4, 1); box(c, x0 + u * 2.4, y + u * 2, u * 2.6, u * 2.6, u * 0.6, i === 2 ? BLUE : '#fff', i === 2 ? null : '#c9cfdb'); c.fillStyle = INK; c.font = `500 ${u * 2}px system-ui, sans-serif`; c.fillText(t, x0 + u * 7, y + u * 4); });
  return { cv, button, input, list };
}
const seen = new Map();
const mid = (r) => [r[0] + r[2] / 2, r[1] + r[3] / 2], ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
export function sample(brief) {
  const size = viewportOf(brief), k = String(size); if (!seen.has(k)) seen.set(k, screen(size));
  const { cv, button, input, list } = seen.get(k), from = [size[0] * 0.5, size[1] * 0.62], b = mid(button), f = [input[0] + input[2] * 0.3, input[1] + input[3] / 2], cursor = [];
  const leg = (t0, t1, a, z) => { for (let t = t0; t < t1; t += 40) { const p = ease((t - t0) / (t1 - t0)); cursor.push([t, a[0] + (z[0] - a[0]) * p, a[1] + (z[1] - a[1]) * p]); } };
  leg(0, 400, from, from); leg(400, 1360, from, b); leg(1360, 2400, b, b); leg(2400, 3040, b, f); leg(3040, 8000, f, f);
  const keys = [...'Design review'].map((c, i) => [3400 + i * 115, c]);
  const take = { id: 'sample', size, frames: Array.from({ length: 41 }, (_, i) => i * 200), cursor, steps: [
    { n: 1, keep: true, do: 'click', t0: 300, t1: 1600, t2: 2400, click: 1400, rect: button, result: list },
    { n: 2, keep: true, do: 'type', t0: 2400, t1: 5100, t2: 5500, click: 3080, rect: input, keys },
    { n: 3, keep: true, do: 'press', t0: 5500, t1: 5900, t2: 7400, rect: input, keys: [[5650, 'Enter', 1]] },
  ] };
  const p = { id: 'sample', name: 'Your app', source: { kind: 'url', value: 'https://your-app.com' }, app: { name: 'Your app' }, brief, scenes: [{ id: 'sample', title: 'Add a task', take }], script: { open: null, close: null, scenes: [{ title: 'Add a task', beats: [{ say: 'Open the board and start a new task.', steps: [1] }, { say: 'Type a name, press Enter, and it is on the list.', steps: [2, 3] }] }] } };
  const tl = timeline(p);
  return { tl, film: filmOf(p, tl, STYLES), pic: () => cv };
}
