// Turns takes and spoken lines into a film. A pure function of the project: nothing is stored, so changing a line, a voice
// or a style retimes every cut, camera move and caption by itself. All times are whole milliseconds.
import { STYLES, frameSize, isShort } from './options.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const R = Math.round;
const STILL = 420; // the longest the picture may stand still inside an action before the wait is cut out

// How the camera behaves: the style sets the character, the person sets how much of it there is.
export function cameraOf(b = {}) {
  const st = STYLES[b.style] || STYLES.professional, on = b.zoom !== false, k = (b.intensity ?? 50) / 50;
  return { ...st, short: isShort(b), zoom: on ? clamp(1 + (st.zoom - 1) * k, 1, 3.2) : 1, drift: on ? 0.035 * Math.min(k, 1.6) : 0, follow: b.follow !== false, trans: b.transition || 'auto', frame: frameSize(b.aspect), low: b.captions !== false && (b.capPos || 'bottom') === 'bottom' };
}

// The stretches of a take between a and b in which something moves. Loading and waiting shrink to a beat.
export function lively(take, a, b, still = STILL) {
  const at = [...new Set([a, ...take.frames.filter((t) => t > a && t < b), ...take.cursor.map((c) => c[0]).filter((t) => t > a && t < b), b])].sort((x, y) => x - y), out = [];
  let from = a;
  for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > still) { out.push([from, at[i - 1] + still * 0.6]); from = at[i] - still * 0.4; }
  out.push([from, b]);
  return out.map(([x, y]) => [R(x), R(y)]).filter(([x, y]) => y > x);
}
// A spinner moves too. A long wait keeps its start and its end.
const trimmed = (spans, most) => { const len = spans.reduce((s, [a, b]) => s + b - a, 0); if (len <= most) return spans; const head = [], tail = []; let h = most * 0.4, t = most * 0.6; for (const [a, b] of spans) { if (h <= 0) break; head.push([a, R(Math.min(b, a + h))]); h -= b - a; } for (const [a, b] of [...spans].reverse()) { if (t <= 0) break; tail.unshift([R(Math.max(a, b - t)), b]); t -= b - a; } return [...head, ...tail]; };

const lasts = (p) => (p.b - p.a) / (p.fast || 1);
const pieces = (take, s) => {
  const typing = s.do === 'type' || s.do === 'press', all = lively(take, s.t0, s.t1), moves = all.reduce((n, [a, b]) => n + b - a, 0);
  // Something that runs for a while, such as a bar that fills, is shown whole, but fast.
  if (s.do === 'wait' && moves > 4000) return [{ a: all[0][0], b: s.t1, fast: Math.max(1, (s.t1 - all[0][0]) / Math.min(6500, 1800 + moves * 0.13)), soft: false }];
  const act = s.do === 'wait' ? trimmed(lively(take, s.t0, s.t1), 1100) : s.do === 'open' ? trimmed(lively(take, s.t0, s.t1), 700) : lively(take, s.t0, s.t1), after = trimmed(lively(take, s.t1, s.t2), 1500);
  return [...act.map(([a, b]) => ({ a, b, soft: typing })), ...after.map(([a, b]) => ({ a, b, soft: true }))];
};

// Where the camera looks: the middle of the view and how close it is. 1 shows the whole window.
// fill: how much of the picture it may take up. A pop-up is a scene of its own and comes closer than a button.
export function viewOf(rect, [W, H], most, fill = 1) {
  if (!rect || !(most > 1)) return { x: W / 2, y: H / 2, z: 1 };
  const [x, y, w, h] = rect, z = clamp(Math.min((W * 0.6 * fill) / Math.max(w, 1), (H * 0.52 * fill) / Math.max(h, 1)), 1, most);
  if (z < 1.15) return { x: W / 2, y: H / 2, z: 1 };
  return { x: clamp(x + w / 2, W / 2 / z, W - W / 2 / z), y: clamp(y + h / 2, H / 2 / z, H - H / 2 / z), z };
}
// Where the filmed window sits in the frame when the camera is all the way back. The strip above it holds the title, a tall
// frame keeps clear of the parts a phone app covers with its own buttons, and captions at the bottom get a strip of their own.
export function seatOf(W, H, [a, b], top = 0, low = false) {
  const U = Math.sqrt(W * H) * 0.75, t = H / W > 1.5, y0 = U * 0.094 + top + (t ? H * 0.045 : 0), box = { x: W * 0.05, y: y0, w: W * 0.9, h: H - y0 - (t ? H * 0.18 : U * (low && !t ? 0.124 : 0.057)) };
  let h = box.h, w = (h * a) / b; if (w > box.w) { w = box.w; h = (w * b) / a; }
  return { x: (W - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
// The same, but nothing may be cut off. Of all views that hold the thing, only those are taken in which every word is either
// whole or gone, and in which the pointer stays in the picture. Where there is none, the camera stays back: a lifted close-up
// does the pointing then. room: how much more of the window the frame shows than the window's own share. The lower part is left
// free, because that is where the captions are.
export function frameOn(rect, [W, H], most, names = [], fill = 1, [gx, gy] = [1, 1], spots0 = []) {
  const whole = { x: W / 2, y: H / 2, z: 1 }; if (!rect || !names || !(most > 1)) return whole;
  const [x, y, w, h] = rect, big = clamp(Math.min((W * 0.6 * fill) / Math.max(w, 1), (H * 0.52 * fill) / Math.max(h, 1)), 1, most); if (big < 1.15) return whole;
  let best = whole, least = 0.8;
  const spots = (from, len, view, all, head, tail) => { const lo = clamp(from + len + tail - view, 0, all - view), hi = clamp(from - head, 0, all - view); return hi <= lo ? [clamp(from + len / 2 - view / 2, 0, all - view)] : [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((k) => lo + (hi - lo) * k); };
  for (let z = big; z >= 1.15; z -= 0.07) {
    const vw = W / z, vh = H / z; if (vw < w * 1.04 || vh < h * 1.04) continue;
    for (const l of spots(x, w, vw, W, vw * 0.05, vw * 0.05)) for (const t of spots(y, h, vh, H, vh * 0.07, vh * 0.16)) {
      const v = { x: l + vw / 2, y: t + vh / 2, z }, cost = ((big - z) / big) * 0.9 + (Math.hypot(v.x - x - w / 2, (v.y - y - h / 2) * 1.4) / W) * 0.5;
      // It has to hold once the camera has leaned in, too.
      if (cost < least && clean(v, [W, H], names, spots0, [gx, gy]) && clean({ ...v, z: z * 1.036 }, [W, H], names, spots0, [gx, gy])) { least = cost; best = v; }
    }
  }
  return best;
}
// A list or a drawing may reach past its window. Only the part that can be seen counts. Kept per list, because it is asked for a lot.
const kept = new WeakMap(), within = (list, [W]) => { let m = kept.get(list); if (!m) kept.set(list, (m = list.map((n) => (n[1] >= 0 && n[1] + n[3] <= W ? n : [n[0], Math.max(n[1], 0), n[2], Math.min(n[1] + n[3], W) - Math.max(n[1], 0), n[4]])).filter((n) => n[3] > 1))); return m; };
// Whether a view cuts nothing: no word at an edge, and every one of these spots inside.
const clean = (v, [W, H], names, spots, [gx, gy]) => { const w = (W / v.z) * gx, h = (H / v.z) * gy, l = v.x - w / 2, t = v.y - h / 2, m = w * 0.012; return spots.every(([a, b]) => a >= l + m && b >= t + m && a <= l + w - m * 2.5 && b <= t + h - m * 3) && !names.some(([, a, b, c, d]) => a < l + w && a + c > l && b < t + h && b + d > t && (a < l + m || a + c > l + w - m || (d < H * 0.3 && (b < t || b + d > t + h)))); };
// How large one point of a thing gets when it is lifted out of the window, or 0 when that would not make it easier to read.
export function liftOf([, , w, h], size, frame, short) { const [W, H] = frame, U = Math.sqrt(W * H) * 0.75, k = short ? coverOf(W, H, size) : seatOf(W, H, size).w / size[0], s = Math.min((W * (short ? 0.88 : 0.5)) / (w + LIP * 2), (H * (short ? 0.2 : 0.24)) / (h + LIP * 2), U * (short ? 0.0034 : 0.0029)); return s > k * 1.3 ? s : 0; }
export const LIP = 3; // the air around a lifted thing
// The same for a whole pop-up: it comes forward as one piece, and the window behind it stays where it is.
export function panelOf([, , w, h], size, frame, short) { const [W, H] = frame, U = Math.sqrt(W * H) * 0.75, k = short ? coverOf(W, H, size) : seatOf(W, H, size).w / size[0], s = Math.min((W * (short ? 0.93 : 0.62)) / w, (H * (short ? 0.46 : 0.62)) / h, U * 0.0026); return s > k * 1.12 ? s : 0; }
const holds = (v, rect, [W, H]) => { const m = 0.07, w = W / v.z, h = H / v.z, l = v.x - w / 2 + w * m, t = v.y - h / 2 + h * m; return rect[0] >= l && rect[1] >= t && rect[0] + rect[2] <= l + w * (1 - 2 * m) && rect[1] + rect[3] <= t + h * (1 - 2 * m); };
const around = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };

// Finds the thing a line talks about among the names that were on screen. Exact words first, then the closest.
const flat = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function matching(names, want) {
  const w = flat(want); if (!w) return ''; const set = w.split(' '); let best = '', top = 0;
  for (const name of names) { const n = flat(name); if (!n) continue; const has = n.split(' ').filter((x) => set.includes(x)).length, s = n === w ? 1 : n.startsWith(w) || w.startsWith(`${n} `) ? 0.85 : n.includes(w) ? 0.8 : (has / Math.max(set.length, n.split(' ').length)) * 0.75; if (s > top) { top = s; best = name; } }
  return top >= 0.5 ? best : '';
}
// The names on the screen that a line says out loud, each with the moment it is said, so the picture can point at what the
// voice is on. at(t) hands over what was on screen then; mine: the things this line acts on, which win over a namesake.
const plainOf = new WeakMap(), named = (list) => { let m = plainOf.get(list); if (!m) plainOf.set(list, (m = list.map((x) => [flat(x[0]), x]))); return m; };
export function mentions(line, at, mine = []) {
  const all = captions(line).flatMap((c) => c.words), words = all.map((w, i) => ({ at: w.at, f: flat(w.w), own: /^["“]/.test(w.w) || (/^[(']*(\p{Lu}|\d)/u.test(w.w) && i > 0 && !/[.!?:]["”')]*$/.test(all[i - 1].w)) })), out = [];
  for (let i = 0; i < words.length; i++) {
    const list = named(at(words[i].at) || []); if (!list.length || !words[i].f) continue;
    for (let n = Math.min(7, words.length - i); n > 0; n--) {
      const say = words.slice(i, i + n).map((w) => w.f).filter(Boolean).join(' '); if (n === 1 && (say.length < 3 || !words[i].own)) continue;
      let hit = list.filter((x) => x[0] === say); if (!hit.length && n > 1 && say.length > 7) hit = list.filter((x) => x[0].startsWith(`${say} `)); if (!hit.length) continue;
      const x = hit.find((k) => mine.some((r) => Math.abs(r[0] - k[1][1]) < 6 && Math.abs(r[1] - k[1][2]) < 6)) || hit.sort((a, b) => a[1][2] - b[1][2] || a[1][1] - b[1][1])[0], mid = (r) => r[2] + r[4] / 2;
      // A switch and its label carry one name and stand in one row: both are meant.
      out.push({ at: words[i].at, name: x[1][0], rect: list.filter((k) => k[0] === x[0] && Math.abs(mid(k[1]) - mid(x[1])) < 26).map((k) => k[1].slice(1)).reduce(around) }); i += n - 1; break;
    }
  }
  return out;
}
// A figure in a table means nothing without the row it stands in, so a close-up takes in the whole row.
const rowOf = (rect, names, [W]) => { if (!rect || rect[3] > 70) return rect; const mid = rect[1] + rect[3] / 2, row = names.filter(([, x, y, w, h]) => h < 80 && w < W * 0.6 && Math.abs(y + h / 2 - mid) < 9 && !(Math.abs(x - rect[0]) < 3 && Math.abs(w - rect[2]) < 3)); return row.length > 1 ? row.map((x) => x.slice(1)).reduce(around, rect) : rect; };
const placeOf = (step, look) => { const all = step?.seen || [], name = matching(all.map((x) => x[0]), look); return name ? all.find((x) => x[0] === name).slice(1) : null; };

// The whole window is the resting place of the camera. It goes close for four reasons only: something opened on top,
// something is being typed, one part of the screen changed, or the line that is spoken is about one thing. When the
// reason is gone it goes back. The pointer is never a reason.
// The clearest seconds of a take: something opens, or something comes of a click. They open the film.
function peak(scene, only) {
  const t = scene.take, all = t.steps.filter((s) => s.keep && !s.error && (!only || s.n === only)), best = all.map((s, i) => [(s.moved ? 3 : 0) + (s.popup ? 2 : 0) + (s.result ? 2 : 0) + (s.do === 'type' ? 1 : 0) + (s.shown?.length || 0) * 0.05 + i * 0.1, s]).sort((a, b) => b[0] - a[0])[0]?.[1]; if (!best) return null;
  if (best.do === 'wait') { const from = best.t0 + (best.t1 - best.t0) * 0.15; return [from, Math.max(from + 300, best.t3 || best.t2), null]; } // on its way, but not how it ends
  const hit = best.do === 'type' ? best.t0 + (best.t1 - best.t0) * 0.4 : best.click || best.t0; return [Math.max(0, hit - 150), Math.max(hit + 300, best.t3 || best.t2), best.moved ? null : best.popup || best.result || (best.do === 'type' ? best.rect : null)];
}
// How long the picture of a take runs by itself, in milliseconds. The writer is told, so the words fit the picture.
export const footage = (take) => R(take.steps.filter((s) => s.keep).flatMap((s) => pieces(take, s)).reduce((n, p) => n + lasts(p), 0));

// How long the picture waits after a line, by its mood, and how long large words stay.
const BREATH = { quick: 110, curious: 260, tense: 620, win: 1000 }, HASTE = { quick: 30, curious: 90, tense: 380, win: 650 }, POP = 1500;
function sceneOf(scene, script, st, { start: begins = true, end: ends = false } = {}) {
  const { take } = scene, size = take.size, steps = new Map(take.steps.filter((s) => s.keep).map((s) => [s.n, s])), clips = [], voice = [], clicks = [], beats = [], keys = [], acts = [], chase = [], want = [], focus = [], lifts = [], pops = [], wins = [];
  let at = 0, src = steps.size ? Math.max(0, Math.min(...[...steps.values()].map((s) => s.t0))) : take.frames.at(-1) || 0, first = true, last = null, open = null;
  const put = (a, b, dur, cut) => { dur = R(dur); if (dur < 1) return; clips.push({ at, dur, a, b, ...(cut ? { cut: true } : {}) }); at += dur; src = b; };
  // Waiting for the words. Where the app was still moving, that goes on; only then does the picture stand.
  const hold = (ms) => { const more = Math.min(ms, (last?.t3 || 0) - src); if (more > 60) { put(src, src + more, more); ms -= more; } put(src, src, ms); };
  // What was on the screen at a moment of the film.
  const seenAt = (t) => { const a = acts.findLast((x) => x.hit + 350 <= t); return within(a ? a.s.seen || [] : [...steps.values()][0]?.had || [], size); };
  // Asks the camera to be on something between two moments. The later a wish is made, the more it weighs.
  const aim = (from, to, rect, why) => want.push({ from: R(from), to, rect, why });
  // Takes a small thing out of the window and holds it up large. says whether that makes it any easier to read.
  const raise = (from, to, rect, weight) => { if (!(st.zoom > 1) || !liftOf(rect, size, st.frame, st.short)) return false; if (to - from > 300) lifts.push({ from: R(from), to: R(to), rect, weight }); return true; };
  for (const beat of script.beats) {
    const mood = beat.mood, mine = beat.steps.map((n) => steps.get(n)).filter(Boolean), mute = !beat.say?.trim(), said = mute ? 0 : beat.voice?.dur || Math.max(900, beat.say.split(/\s+/).length * 370), start = at, all = mine.map((s) => pieces(take, s)), length = () => all.flat().reduce((n, p) => n + lasts(p), 0), soft = all.flat().filter((p) => p.soft).reduce((n, p) => n + p.b - p.a, 0), opening = first && !st.short ? (begins ? st.enter * 700 : 380) : 0;
    // The words wait for the picture: a click that opens something is under way before the line about it begins.
    const pre = mine[0]?.click ? all[0].reduce((n, p) => n + clamp(mine[0].click - p.a, 0, p.b - p.a), 0) : 0, shows = pre && mine[0].do !== 'type' && !beat.cue ? opening + pre : 0, lead = st.short ? R(clamp(shows - 500, 40, 350)) : R(clamp(shows - 700, first ? 260 : 60, first ? 1100 : 700)), need = mute ? 0 : lead + said + (st.short ? HASTE[mood] ?? 90 : BREATH[mood] ?? 260); // a line without words is only its picture
    voice.push({ at: at + lead, dur: said, file: mute ? undefined : beat.voice?.file, gaps: beat.voice?.gaps || [], text: beat.say || '' });
    // What is shown fast takes the whole line when there is more to say, so its end and the words for it come together.
    const run = all.flat().find((p) => p.fast > 1); if (run) run.fast = Math.max(1, (run.b - run.a) / (lasts(run) + Math.max(0, need - opening - length()))); const long = length();
    // More picture than words: typing and settling run faster, up to twice, clicks never do. More words than picture: the result stays.
    const over = long + opening - need, rate = over > 0 && soft ? clamp(soft / Math.max(soft - over, 1), 1, st.short || mood === 'quick' ? 3 : 2) : 1, real = long - soft + soft / rate + opening, spare = Math.max(0, need - real), before0 = mine.length ? opening + Math.min(spare * 0.12, 300) : spare + opening;
    // A click that is the answer to its line waits for the word.
    const cued = beat.cue && !mute && mine[0]?.click && captions(voice.at(-1)).flatMap((c) => c.words).find((w) => flat(w.w) === flat(beat.cue))?.at, before = cued ? clamp(cued - at - pre + 60, before0, before0 + 6000) : before0, each = mine.length ? Math.max(0, spare + opening - before) / mine.length : 0;
    hold(before);
    mine.forEach((s, i) => {
      const from = at, c0 = clips.length; let act = null;
      for (const p of all[i]) { const k = p.fast || (p.soft ? rate : 1), jump = Math.abs(p.a - src) > 60; if (s.click && act == null && s.click >= p.a && s.click <= p.b) act = at + (s.click - p.a) / k; put(p.a, p.b, (p.b - p.a) / k, jump && last && (last.n !== s.n - 1 || s.do === 'open' || last.t3) && p === all[i][0]); }
      if (act != null) clicks.push({ at: R(act), t: s.click });
      // A key lands in the film where the moment it was pressed ended up. One that was cut out is shown with the next picture.
      for (const [t, k, named] of s.keys || []) { const mine = clips.slice(c0), c = mine.find((x) => t >= x.a && t <= x.b) || mine.find((x) => x.a > t) || mine.at(-1); if (c) keys.push({ at: R(c.at + clamp((t - c.a) / Math.max(1, c.b - c.a), 0, 1) * c.dur), k, n: s.n, ...(named ? { named: true } : {}) }); }
      const hit = act ?? from + 500, ended = at; acts.push({ from, hit, s }); if (st.short && s.click && s.rect && s.do !== 'type') raise(Math.max(from, hit - 750), hit + 130, s.rect, 3); else if (st.short && s.do === 'type' && s.rect) raise(from + 80, at, s.rect, 2);
      if (s.do === 'drag') chase.push([from, at]);
      if (s.moved) { if (open) { open.to = R(hit); open = null; } aim(act != null ? act + 200 : from, hit + 900, null, 'page'); }
      else if (s.popup) { if (!open) { open = { from: R(hit + 260), to: Infinity, rect: s.popup, why: 'popup' }; want.push(open); } else open.rect = around(open.rect, s.popup); }
      else if (open) { open.to = R(hit + 160); open = null; }
      if (!open && !s.moved) {
        if (s.do === 'type' && s.rect) { const sent = s.result && viewOf(s.result, size, st.zoom).z < 1.2; aim(from + 120, ended + (sent ? -400 : 500), s.rect, 'typing'); if (sent) aim(ended - 400, ended + 1800, null, 'page'); }
        else if (s.do === 'show' && s.rect) aim(from, Infinity, s.rect, 'show');
        else if (s.result && !/^(hover|scroll|open|wait)$/.test(s.do)) { const near = s.rect && around(s.rect, s.result), rect = near && viewOf(near, size, st.zoom).z >= 1.2 ? near : s.result; if (viewOf(rect, size, st.zoom).z >= 1.2) aim(hit - 250, ended + Math.max(each, 1700), rect, 'result'); else aim(hit, hit + 1800, null, 'page'); } // what came of it fills the window, so all of it is shown
      }
      last = s; hold(each);
    });
    if (beat.pause > 0) hold(Math.min(8000, beat.pause));
    // A few large words, where they are said, but never over a click: then they wait for the picture to rest or stay out.
    if (beat.pop && !mute) {
      const said1 = captions(voice.at(-1)).flatMap((c) => c.words), key = flat(beat.pop).split(' '), begins = (n) => said1.find((_, i) => key.slice(0, n).every((k, j) => said1[i + j] && flat(said1[i + j].w).split(' ')[0] === k))?.at, word = begins(key.length) ?? begins(1) ?? voice.at(-1).at + said * 0.45, busy = (t) => !st.short && clicks.some((c) => c.at > t - 250 && c.at < t + POP) || clips.some((c) => c.cut && c.at > t && c.at < t + POP), rest = clips.find((c) => c.a === c.b && c.dur > 700 && c.at + c.dur > word + 700 && c.at < word + 1800), t = rest ? Math.max(word, rest.at) : word;
      if (!busy(t) && t + POP * 0.7 < at && !(pops.at(-1) && t - pops.at(-1).at < (st.short ? 2600 : 4500))) pops.push({ at: R(t), to: R(Math.min(at, t + POP)), text: beat.pop });
    }
    if (mood === 'win') wins.push(R(acts.slice(acts.length - mine.length).findLast((x) => x.s.click || x.s.moved || x.s.popup)?.hit ?? start));
    beats.push({ at: start, dur: at - start }); first = false;
    // What the line is about. A name that is spoken is pointed at when it is spoken; what the writer asked for is there from
    // the start of the line, or once a step has brought it up. When the screen changes under it, it is over.
    if (beat.look === '*') aim(start, at, null, 'line');
    else if (!mute) {
      const line = { at: start + lead, dur: said, gaps: beat.voice?.gaps || [], text: beat.say }, now = acts.slice(acts.length - mine.length), said0 = mentions(line, seenAt, mine.map((s) => s.rect).filter(Boolean)).filter((m) => flat(m.name) !== st.name);
      if (beat.look) {
        const prior = acts.at(-mine.length - 1)?.s || [...steps.values()][0], had = mine.length ? null : placeOf(prior, beat.look), k = mine.findIndex((s) => placeOf(s, beat.look)), rect = had || (k >= 0 ? placeOf(mine.at(-1), beat.look) || placeOf(mine[k], beat.look) : null);
        if (rect && !said0.some((m) => String(m.rect) === String(rect))) said0.push({ at: had ? start + lead : Math.max(start + lead, now[k].hit + 500), rect });
      }
      const spots = said0.sort((a, b) => a.at - b.at).map((m, i) => { const on = (x) => x.s.rect && x.s.rect[0] >= m.rect[0] - 4 && x.s.rect[1] >= m.rect[1] - 4 && x.s.rect[0] + x.s.rect[2] <= m.rect[0] + m.rect[2] + 4 && x.s.rect[1] + x.s.rect[3] <= m.rect[1] + m.rect[3] + 4, next = now.find((x) => x.hit > m.at && !(x.s.turned && on(x)) && (x.s.moved || x.s.popup || x.s.shut || /^(scroll|open|press|drag|type)$/.test(x.s.do) || x.from > m.at)), over = next ? (on(next) ? next.hit : Math.max(m.at, next.from)) : at; return { from: R(m.at - 120), to: R(Math.min(over, said0[i + 1]?.at - 120 || at, at)), end: over, rect: m.rect }; }).filter((m) => m.to - m.from > 650 && m.rect[2] * m.rect[3] < size[0] * size[1] * 0.4);
      const up = spots.filter((m) => raise(m.from, Math.min(m.to, m.from + 2600), m.rect, 1)); for (const m of spots) if (!up.includes(m)) focus.push({ from: m.from, to: Math.min(m.to, m.from + 3200), rect: m.rect });
      // The camera takes them together when they fit in one view, and otherwise only goes to one that lasts.
      const both = spots.length && spots.every((m) => m.end === spots[0].end) ? spots.map((m) => m.rect).reduce(around) : null, inside = open && open.rect;
      const to = (from, end, rect) => { if (end - from > 1400) want.push({ from: R(from), to: R(end), rect, why: inside && rect[0] >= inside[0] - 4 && rect[1] >= inside[1] - 4 && rect[0] + rect[2] <= inside[0] + inside[2] + 4 && rect[1] + rect[3] <= inside[1] + inside[3] + 4 ? 'part' : 'line' }); };
      if (up.length) { /* it comes to the viewer, so the camera need not go to it */ } else if (both && viewOf(both, size, st.zoom).z >= 1.2) to(spots[0].from - 200, spots[0].end, both); else for (const m of spots) if (m.to - m.from > 2600) to(m.from - 200, m.to, m.rect);
    }
  }
  if (open) open.to = at;
  // A pop-up that is worth it comes to the viewer by itself, so the camera has no reason to go there.
  const panels = !(st.zoom > 1) ? [] : want.filter((w) => w.why === 'popup' && panelOf(w.rect, size, st.frame, st.short)).map((w) => ({ from: R(w.from), to: R(Math.min(w.to, at)), rect: w.rect, stop: R(acts.find((x) => x.s.click && x.hit > w.from && x.hit <= Math.min(w.to, at) && x.hit > w.to - 400)?.s.click + 20 || 1e12) })); for (const w of want) if (/^(popup|part)$/.test(w.why) && panels.some((p) => w.from >= p.from - 300 && w.from < p.to)) w.rect = null;
  for (const w of want) if (w.to === Infinity) w.to = beats.find((b) => w.from < b.at + b.dur)?.at + beats.find((b) => w.from < b.at + b.dur)?.dur || at;
  // Every moment gets the wish that weighs most there. A pop-up holds the camera until it shuts, and a line may only
  // move it inside that pop-up.
  const weight = { click: 6, page: 5, part: 4.5, popup: 4, line: 3, show: 3, typing: 2, result: 1 }, marks = [...new Set([0, at, ...want.flatMap((w) => [w.from, Math.min(at, w.to)])])].filter((t) => t >= 0 && t <= at).sort((x, y) => x - y), shots = [];
  for (let i = 0; i + 1 < marks.length; i++) { const t = (marks[i] + marks[i + 1]) / 2, w = want.filter((x) => x.from <= t && x.to > t && (x.rect || x.why !== 'result')).sort((x, y) => weight[y.why] - weight[x.why] || y.from - x.from)[0], rect = w?.rect || null, p = shots.at(-1); if (p && String(p.rect) === String(rect)) p.to = marks[i + 1]; else shots.push({ from: marks[i], to: marks[i + 1], rect, why: w?.why }); }
  // Where the pointer is between two moments, and what is lifted when: one thing at a time, never under large words.
  // What is pressed is often gone a moment later, so a lifted thing keeps the look it had when it was.
  const last0 = (to) => { const a = acts.find((x) => x.s.click && x.hit <= to && x.hit > to - 400); return a ? a.s.click + 20 : 1e12; };
  const spotsIn = (from, to) => { const out = []; for (let t = Math.max(0, from); t <= Math.min(to, at); t += 120) { const c = cursorAt(take, sourceAt({ clips }, t).t); if (c) out.push(c); } return out; }, held = [];
  for (const l of lifts.sort((a, b) => b.weight - a.weight || a.from - b.from)) { let { from, to } = l; for (const h of st.short ? held : [...held, ...pops]) if ((h.from ?? h.at) < to && h.to > from) { if ((h.from ?? h.at) - from >= to - h.to) to = (h.from ?? h.at) - 60; else from = h.to + 60; } if (to - from >= (l.weight > 1 ? 420 : 700)) held.push({ from: R(from), to: R(to), rect: l.rect, stop: R(last0(to)) }); }
  held.sort((a, b) => a.from - b.from);
  if (st.short) return { kind: 'scene', id: scene.id, title: script.title, size, clips, cam: phoneCam(shots, acts, at, size, st, seenAt, [...pops.map((q) => q.at), ...clips.filter((c) => c.cut).map((c) => c.at)], voice, spotsIn), lifts: held, panels, voice, clicks, keys, beats, acts: acts.map(({ from, hit, s }) => ({ at: R(from), hit: R(hit), n: s.n })), chase: [], focus: focus.filter((f) => !pops.some((q) => f.from < q.to && f.to > q.at)).map((f) => { const hit = acts.find((a) => a.hit > f.from && a.hit < f.to)?.hit; return hit ? { ...f, to: R(hit + 200) } : f; }), pops, wins, dur: at }; // once it is pressed, the picture has gone on
  // A shot too short to be read is not worth a move: the one before it simply lasts.
  for (let i = 1; i < shots.length; i++) if (shots[i].to - shots[i].from < (shots[i].rect ? 1500 : 1100) && i + 1 < shots.length) { shots[i - 1].to = shots[i].to; shots.splice(i, 1); if (shots[i] && String(shots[i].rect) === String(shots[i - 1].rect)) { shots[i - 1].to = shots[i].to; shots.splice(i, 1); } i--; }
  const pop = (l) => l.why === 'popup' || l.why === 'part', around0 = (l) => { const all = seenAt(l.from + 900), p = pop(l) && want.find((w) => w.why === 'popup' && w.from <= l.from + 900 && w.to > l.from)?.rect; return p ? all.filter(([, x, y, w, h]) => x >= p[0] - 2 && y >= p[1] - 2 && x + w <= p[0] + p[2] + 2 && y + h <= p[1] + p[3] + 2) : all; };
  const known = (l) => { const now = around0(l); return pop(l) ? now : now.length ? [...now, ...seenAt(l.from + 50), ...seenAt(l.to - 100)] : null; }; // null: nobody knows what is on the screen, so nothing is risked
  // A word that is spoken gets a gentle lean, with what belongs to it still in view; the frame around it does the pointing.
  const [FW, FH] = st.frame, sat = seatOf(FW, FH, size, 0, st.low), wide = [FW / sat.w, FH / sat.h];
  const see = (l) => (l.view ||= frameOn(/^(line|show|part)$/.test(l.why) ? rowOf(l.rect, around0(l), size) : l.rect, size, 1 + (st.zoom - 1) * (l.why === 'line' || l.why === 'part' ? 0.5 : l.why === 'typing' ? 0.7 : 1), known(l), l.why === 'popup' ? 1.4 : 1, wide, spotsIn(l.from - 200, l.to + 300)));
  // Nothing is ever clicked outside the picture.
  for (const { hit, from, s } of acts) { if (!s.rect || !s.click) continue; const sh = shots.find((x) => x.from <= hit && x.to > hit); if (!sh?.rect || holds(see(sh), s.rect, size)) continue; const both = around(sh.rect, s.rect); if (viewOf(both, size, st.zoom).z >= 1.2) { sh.rect = both; sh.view = null; } else { const i = shots.indexOf(sh), cut = Math.max(sh.from, from - 200), rest = { ...sh, from: R(hit + 500) }; sh.to = cut; shots.splice(i + 1, 0, { from: cut, to: Math.min(rest.to, R(hit + 500)), rect: null }, ...(rest.to - rest.from > 1500 ? [rest] : [])); if (sh.to - sh.from < 1100) shots.splice(i, 1); } }
  const cam = [{ from: 0, to: 0, ...viewOf(null, size) }];
  for (const l of shots) {
    const now = cam.at(-1); if (now.z > 1 && l.rect && holds(now, l.rect, size) && now.z >= see(l).z * 0.8 && clean(now, size, around0(l), spotsIn(l.from, l.to), wide)) continue;
    const v = see(l); if (Math.abs(v.z - now.z) < 0.06 && Math.hypot(v.x - now.x, v.y - now.y) * now.z < size[0] * 0.06) continue;
    const ms = clamp(560 + Math.hypot(v.x - now.x, v.y - now.y) * 0.5 + Math.abs(v.z - now.z) * 280, 660, 1150) / st.pace, from = Math.max(now.to, l.from - ms * 0.35, st.enter * 1000); if (from > at - 700) continue;
    cam.push({ from: R(from), to: R(from + ms), ...v });
  }
  // The film ends on the whole window, which then steps aside for the last words.
  if (ends && cam.at(-1).z > 1 && at - cam.at(-1).to > 1000) cam.push({ from: R(at - 900), to: R(at - 60), ...viewOf(null, size) });
  // A held picture is never quite still: the camera keeps leaning in a little, straight ahead.
  for (let i = cam.length - 1; i >= 0; i--) {
    const a = cam[i], end = (cam[i + 1]?.from ?? at) - 80, from = Math.max(a.to + 200, st.enter * 1000 + 500); if (!st.drift || a.slow || end - from < 1600) continue;
    const z = a.z * (1 + Math.min(st.drift, (end - from) * 0.000009)); cam.splice(i + 1, 0, { from: R(from), to: R(end), slow: true, z, x: a.x, y: a.y });
  }
  keys.sort((a, b) => a.at - b.at);
  return { kind: 'scene', id: scene.id, title: script.title, size, clips, cam, voice, clicks, keys, beats, acts: acts.map(({ from, hit, s }) => ({ at: R(from), hit: R(hit), n: s.n })), chase: st.follow ? chase : [], lifts: st.follow ? held : [], panels, focus: st.follow ? focus.filter((f) => !pops.some((q) => f.from < q.to && f.to > q.at)) : [], pops, wins, dur: at };
}

// Which moment of the take is on screen at t, and the clip it belongs to.
export function sourceAt(seg, t) {
  let lo = 0, hi = seg.clips.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (seg.clips[m].at <= t) lo = m; else hi = m - 1; }
  const c = seg.clips[lo]; if (!c) return { t: 0, clip: null };
  return { t: c.a + (c.b - c.a) * clamp((t - c.at) / c.dur, 0, 1), clip: c, i: lo };
}
export const frameAt = (frames, t) => { let lo = 0, hi = frames.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (frames[m] <= t) lo = m; else hi = m - 1; } return lo; };
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
export function camAt(seg, t) {
  let i = seg.cam.length - 1; while (i > 0 && seg.cam[i].from > t) i--;
  const b = seg.cam[i], a = seg.cam[i - 1]; if (!a || t >= b.to) return b;
  // Zoom moves by ratio, not by amount, so it looks as fast going in as coming out.
  const q = clamp((t - b.from) / (b.to - b.from), 0, 1), p = b.slow ? q * q * (3 - 2 * q) : ease(q), z = a.z * (b.z / a.z) ** p, k = Math.abs(b.z - a.z) < 0.01 ? p : (1 / a.z - 1 / z) / (1 / a.z - 1 / b.z);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z };
}
// Where the camera really looks: its planned view. Only while something is dragged across the screen does it go along,
// just enough to keep it in the picture, on an average of the last half second so it glides and never twitches.
export function viewAt(seg, take, t) {
  const v = camAt(seg, t); const run = take && v.z >= 1.04 && seg.chase?.find(([a, b]) => t >= a && t <= b + 700); if (!run) return v;
  let x = 0, y = 0, sum = 0; const N = 24;
  for (let k = 0; k < N; k++) { const c = cursorAt(take, sourceAt(seg, Math.max(0, t - k * 20)).t); if (!c) continue; const w = Math.sin((Math.PI * (k + 0.5)) / N) ** 2; x += c[0] * w; y += c[1] * w; sum += w; }
  if (!sum) return v; x /= sum; y /= sum;
  // The pointer roams the inner part of the view freely. Only near an edge does the camera go with it.
  const [W, H] = seg.size, w = W / v.z, h = H / v.z, mx = w * 0.28, my = h * 0.28, near = clamp((v.z - 1.04) / 0.2, 0, 1) * clamp((t - run[0]) / 400, 0, 1) * clamp((run[1] + 700 - t) / 700, 0, 1);
  const cx = x < v.x - mx ? x + mx : x > v.x + mx ? x - mx : v.x, cy = y < v.y - my ? y + my : y > v.y + my ? y - my : v.y;
  return { x: clamp(v.x + (cx - v.x) * near, w / 2, W - w / 2), y: clamp(v.y + (cy - v.y) * near, h / 2, H - h / 2), z: v.z };
}
// A program may change the size of its window while it is filmed, such as one that folds into a small player. Its window is
// then set in the middle of the picture at about its own size. The recorder and the drawing both go by this.
export function fitIn([w, h], [W, H]) { const full = Math.min(W / w, H / h), k = w * h > W * H * 0.5 ? full : Math.min(full * 0.9, 1.5); return { k, w: w * k, h: h * k, x: (W - w * k) / 2, y: (H - h * k) / 2 }; }
export const winAt = (take, t) => { const w = take.wins?.findLast((x) => x[0] <= t); return w && Math.abs(w[1] / w[2] / (take.size[0] / take.size[1]) - 1) + Math.abs(w[1] / take.size[0] - 1) > 0.02 ? [w[1], w[2]] : null; };
export function cursorAt(take, t) {
  const c = take.cursor; if (!c.length) return null; let lo = 0, hi = c.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m][0] <= t) lo = m; else hi = m - 1; }
  const a = c[lo], b = c[lo + 1]; if (!b || b[0] - a[0] > 60) return [a[1], a[2]]; const p = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  return [a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
}

// Captions: a few words at a time, changing where the speaker breathes. words carry their own start for the highlight.
export function captions(line, most = 34) {
  const words = line.text.split(/\s+/).filter(Boolean); if (!words.length) return [];
  // Time runs only while there is sound; a word takes as long as it is long, and a comma takes a breath.
  const gaps = line.gaps.filter(([a, b]) => a > 0 && b < line.dur), quiet = gaps.reduce((s, [a, b]) => s + b - a, 0), cost = words.map((w) => 1.6 + w.replace(/[^\p{L}\p{N}]/gu, '').length + (/[\d]/.test(w) ? 3 : 0)), total = cost.reduce((a, b) => a + b, 0), loud = line.dur - quiet;
  const real = (x) => { let t = x; for (const [a, b] of gaps) if (t >= a) t += b - a; return t; };
  let run = 0; const timed = words.map((w, i) => { const at = real((run / total) * loud); run += cost[i]; return { w, at: R(line.at + at) }; }), out = []; let cur = [];
  const flush = () => { if (cur.length) out.push({ at: cur[0].at, words: cur }); cur = []; };
  timed.forEach((w, i) => { cur.push(w); const n = cur.reduce((s, x) => s + x.w.length + 1, 0), left = timed.length - 1 - i; if (/[.!?…]["”’)]?$/.test(w.w) || (n > Math.min(20, most * 0.5) && /[,;:]$/.test(w.w)) || (n > most && left > (most < 20 ? 0 : 1))) flush(); }); flush();
  out.forEach((c, i) => { c.end = i + 1 < out.length ? out[i + 1].at : line.at + line.dur + 160; });
  return out;
}

const spokenFor = (say, v) => v?.dur || (say ? Math.max(900, say.split(/\s+/).length * 370) : 0);
// What the title shows beside the name: a second or so of the best moment of each scene, then the screen the film begins on.
// show: the steps the writer wants seen under the first words, such as "3.2".
function reelOf(shot, dur, cold, all = [], show = []) {
  const first = shot[0], end = { shot: first.id, take: first.take.id, a: 0, b: 0 }, room = cold || dur - 1000, best = shot.map((s) => [s, peak(s)]).filter((x) => x[1]); if ((shot.length < 2 && !cold) || room < 1600 || !best.length) return [{ ...end, at: 0, dur }];
  let pick = []; for (const x of cold ? show : []) { const [i, n] = String(x).split('.').map(Number), s = all[i - 1], at = shot.includes(s) && peak(s, n); if (at) pick.push([s, at]); }
  if (!pick.length) { const n = Math.min(best.length, cold ? 3 : 9, Math.floor(room / 1150)); pick = Array.from({ length: n }, (_, i) => best[Math.floor(((i + 0.5) * best.length) / n)]); if (cold && n > 1) pick.unshift(pick.pop()); } // the strongest is promised first
  pick = pick.slice(0, Math.max(1, Math.floor(room / 1150))); const share = (i) => (cold && !i && pick.length > 1 ? 1.7 : 1), sum = pick.reduce((n, _, i) => n + share(i), 0); let at = 0;
  return [...pick.map(([s, [a, b, rect]], i) => { const each = i + 1 < pick.length ? R((room * share(i)) / sum) : R(room) - at, r = { shot: s.id, take: s.take.id, a, b: Math.min(b, a + each), at, dur: each, ...(cold ? { v: Object.values(frameOn(rect, s.take.size, 1.55)).map((x) => R(x * 100) / 100) } : {}) }; at += each; return r; }), { ...end, at, dur: dur - at }];
}
// ---------- For a phone ----------
// In a short the app is not a window on a desk, it is the picture: it goes from side to side. But nothing of it is ever out of
// the frame unless a close-up leaves it out whole. k: how large one point of the window is when all of it is there.
export function coverOf(W, H, [a, b]) { return Math.min(W / a, ((H / W > 1.5 ? 0.89 : 0.96) * H) / b); }
// Where the window's corner lands when the camera looks at a spot. In a close-up the spot sits above the middle, clear of the
// captions and of what the phone app puts over the picture. low: large words stand at the top.
export function placeOn(W, H, size, v, low = false) {
  const z = coverOf(W, H, size) * v.z, w = size[0] * z, h = size[1] * z, tall = H / W > 1.5, room = H - h, rest = h > H * 0.6 ? (low ? room * 0.94 : room * 0.45) : H * (tall ? (low ? 0.5 : 0.41) : 0.5) - h / 2, near = clamp((v.z - 1) / 0.12, 0, 1);
  const close = clamp(H * (low ? 0.48 : tall ? 0.37 : 0.5) - v.y * z, Math.min(H * (tall ? 0.6 : 1) - h, H * 0.06), H * (low ? 0.3 : tall ? 0.16 : 0));
  return { x: w <= W + 1 ? (W - w) / 2 : clamp(W / 2 - v.x * z, W - w, 0), y: rest + (close - rest) * near, w, h, z };
}
const AFAR = 0.93; // the whole window with a little air around it
export const LEAN = 0.045; // how much closer a short gets while it looks at one thing
// As close to a thing as it still fits with some air around it. Only a view that cuts nothing counts: every word is whole or
// gone, and the pointer is in it. When there is none, all of the window is shown.
export function closeOn(rect, size, [W, H], names = [], spots = [], most = 9) {
  const whole = { x: size[0] / 2, y: size[1] / 2, z: AFAR }, k = coverOf(W, H, size), U = Math.sqrt(W * H) * 0.75, tall = H / W > 1.5; if (!rect) return whole;
  const [x, y, w, h] = rect, big = clamp(Math.min((W * 0.94) / (w * k), (H * 0.42) / (h * k), (2.5 * U) / 1080 / k), 1, most) / (1 + LEAN); if (big < 1.1) return whole; let best = whole, least = Infinity;
  const fits = (v) => { const s = placeOn(W, H, size, v), at = ([a, b, c, d]) => [s.x + a * s.z, s.y + b * s.z, c * s.z, d * s.z], [X, Y, B, D] = at(rect), m = W * 0.012; if (X < m || X + B > W - m || Y < H * 0.05 || Y + D > H * (tall ? 0.61 : 0.95)) return false; return spots.every(([a, b]) => { const [p, q] = at([a, b, 0, 0]); return p >= m && q >= m && p <= W - U * 0.04 && q <= H - U * 0.05; }) && !names.some(([, ...r]) => { const [a, b, c, d] = at(r); return b < H && b + d > 0 && a < W && a + c > 0 && (a < 2 || a + c > W - 2); }); };
  for (let z = big; z > 1.09; z -= Math.max(0.05, big * 0.04)) {
    const see = W / (k * z), a = x + w - see * 0.98, b = x - see * 0.02;
    for (const q of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0, 1]) { const v = { x: clamp(Math.min(a, b) + Math.abs(b - a) * q + see / 2, Math.min(see, size[0]) / 2, size[0] - Math.min(see, size[0]) / 2), y: y + h / 2, z }, cost = ((big - z) / big) * 0.7 + (Math.abs(v.x - x - w / 2) / see) * 0.3; if (cost < least && fits(v) && fits({ ...v, z: z * (1 + LEAN) })) { least = cost; best = v; } }
  }
  return best;
}
const REST = 2100; // the longest a short looks at anything without something happening
// The camera of a short. It is always on what matters now, gets there in a blink, and never settles: while nothing else
// happens it leans in, and at a word of the narrator it jumps closer or back.
function phoneCam(shots, acts, dur, size, st, seenAt, events, voice, spotsIn) {
  const words = voice.flatMap((v) => captions(v, PHRASE).map((c) => c.at)), cam = [], WHOLE = { x: size[0] / 2, y: size[1] / 2, z: AFAR };
  // Without a wish of its own a moment belongs to what came of the last action.
  const goal = (l) => { const pop = l.why === 'part' && acts.findLast((x) => x.from < l.from - 10 && (x.s.popup || x.s.shut || x.s.moved)); if (pop && pop.s.popup) return pop.s.popup; if (l.rect) return l.rect; const a = acts.findLast((x) => x.from <= l.from + 50); return l.why === 'page' || !a ? null : a.s.popup || a.s.result || null; }, away = (r) => (r && acts.some((x) => String(x.s.popup) === String(r)) && panelOf(r, size, st.frame, true) ? null : r); // a pop-up that comes forward by itself needs no camera
  const list = shots.map((l) => { const rect = /^(line|show)$/.test(l.why) ? rowOf(l.rect, seenAt(l.from + 900), size) : away(goal(l)), over = acts.find((x) => x.s.popup && String(x.s.popup) === String(rect)), all = [l.from + 100, l.from + 900, (l.from + l.to) / 2, l.to - 100].flatMap(seenAt), [x, y, w, h] = rect || []; return { from: l.from, to: l.to, v: closeOn(rect, size, st.frame, over ? all.filter(([, a, b, c, d]) => a >= x - 2 && b >= y - 2 && a + c <= x + w + 2 && b + d <= y + h + 2) : all, spotsIn(l.from, l.to)) }; });
  for (let i = 1; i < list.length; i++) if (list[i].to - list[i].from < 380 || (Math.abs(list[i].v.z / list[i - 1].v.z - 1) < 0.08 && Math.hypot(list[i].v.x - list[i - 1].v.x, list[i].v.y - list[i - 1].v.y) < size[0] * 0.05)) { if (list[i].v.z !== list[i - 1].v.z) list[i - 1].v = WHOLE; list[i - 1].to = list[i].to; list.splice(i--, 1); }
  if (list.length > 1 && list[0].to - list[0].from < 650) { list[1] = { ...list[1], from: list[0].from, v: WHOLE }; list.shift(); }
  list.forEach((l, i) => {
    const end = list[i + 1]?.from ?? dur, was = cam.at(-1), ms = was && Math.abs(was.z - l.v.z) < 0.4 ? 300 : 0, from = R(l.from); cam.push({ from, to: R(from + ms), ...l.v }); let at = from + ms, turn = false;
    // Halves of what is left, each no longer than the eye stays, broken where the voice starts a new group of words. A close-up
    // takes turns with the whole window, and the whole window comes a step nearer.
    while (at < end - 120) {
      let next = end; const calm = events.filter((e) => e > at + 500 && e < end).at(0) ?? Infinity; if (end - at > REST + 500) { const t = words.filter((w) => w > at + 900 && w < Math.min(at + REST, end - 600)).at(-1) ?? at + REST * 0.85; next = calm < t ? calm : t; }
      const v = cam.at(-1), z = v.z > 0.99 && v.z < 1.01 ? 1 - Math.min(0.03, (next - at) * 0.000014) : v.z * (1 + Math.min(LEAN, (next - at) * 0.00002)); cam.push({ from: R(at), to: R(next), slow: true, x: v.x, y: v.y, z }); if (next >= end) break;
      turn = !turn; const to = !turn ? l.v : l.v.z > 1 ? WHOLE : { ...WHOLE, z: 1 }; cam.push({ from: R(next), to: R(next), jump: true, ...to }); at = next;
    }
  });
  return cam.length ? cam : [{ from: 0, to: 0, ...WHOLE }];
}
// The first and the last words of a short stand over quick moments, a new one about every second. A moment that comes back goes
// on where it was, closer.
function flashes(moments, dur, frame, start = 0) {
  const n = Math.max(1, Math.round(dur / 1250)), each = dur / n, used = new Map(), out = [];
  for (let i = 0; i < n; i++) {
    const [s, [a, b, rect]] = moments[(i + start) % moments.length], k = used.get(s.id) || 0, at = R(i * each), end = R((i + 1) * each), step = s.take.steps.findLast((x) => x.t0 <= a + 400) || {}, v = closeOn(rect, s.take.size, frame, within(step.seen || [], s.take.size)), from = a + k * each < b - 300 ? a + k * each : a; used.set(s.id, k + 1);
    out.push({ shot: s.id, take: s.take.id, a: R(from), b: R(Math.min(b, from + end - at)), at, dur: end - at, v: (k % 2 ? [s.take.size[0] / 2, s.take.size[1] / 2, v.z > 1 ? AFAR : 1] : [v.x, v.y, v.z]).map((x) => R(x * 100) / 100) });
  }
  return out;
}
const PHRASE = 13; // letters in one group of words on a phone
export const GROW = 780, STAY = 420, SET = 760; // the last: how long the window takes to make room for the title
const TITLE = 2100;
// A short has no title and no end card. It begins with its question over the best of it, and its last picture is the one just
// before its first, so that it runs in a loop.
function shortFilm(p, s, st, all, live, shot) {
  const out = [], moment = (x) => { const [i, n] = String(x).split('.').map(Number), k = all[i - 1], at = shot.includes(k) && peak(k, n); return at ? [k, at] : null; }, best = [...shot].reverse().map((k) => [k, peak(k)]).filter((x) => x[1]), asked = (s.open?.show || []).map(moment).filter(Boolean), first = asked.length ? asked : best;
  const card = (kind, c, tail) => { const said = spokenFor(c.say, c.voice), lead = 60; return { kind, id: kind, short: true, title: c.title || '', line: c.line || '', dur: R(lead + said + tail), voice: c.say ? [{ at: lead, dur: said, file: c.voice?.file, gaps: c.voice?.gaps || [], text: c.say }] : [], clicks: [] }; };
  if (s.open?.say && first.length) { const c = card('open', s.open, 60); out.push({ ...c, shot: shot[0].id, reel: flashes(first, c.dur, st.frame) }); }
  live.forEach((scene) => out.push({ ...sceneOf(scene, s.scenes[all.indexOf(scene)], st, { start: false }), trans: 'cut' }));
  if (s.close?.say && best.length) {
    const c = card('close', s.close, 260), head = out[0]?.reel?.[0], last = shot.at(-1), k = last.take.steps.filter((x) => x.keep && !x.error).at(-1), living = k && [last, [Math.max(k.t0, (k.t3 || k.t2) - 2600), k.t3 || k.t2, k.popup || k.result || null]], reel = flashes([living, ...best].filter(Boolean), c.dur, st.frame);
    if (head && reel.length > 1 && head.a > 500) { const r = reel.at(-1); reel[reel.length - 1] = { ...head, at: r.at, dur: r.dur, a: Math.max(0, head.a - r.dur), b: head.a }; } out.push({ ...c, shot: last.id, reel });
  }
  let at = 0; for (const g of out) { g.at = at; g.enter = g.kind === 'scene' ? 1 : 0; at += g.dur; }
  const cues = (most) => out.flatMap((g) => g.voice.flatMap((v) => captions(v, most).map((c) => ({ at: g.at + c.at, end: g.at + c.end, words: c.words.map((w) => ({ w: w.w, at: g.at + w.at })) }))));
  return { dur: at, segs: out, short: true, cues: cues(PHRASE), subs: cues(), fx: soundsOf(out), clicks: out.flatMap((g) => g.clicks.map((c) => g.at + c.at)), keys: out.flatMap((g) => (g.keys || []).map((k) => g.at + k.at)), lines: out.flatMap((g) => g.voice.map((v) => ({ ...v, at: g.at + v.at }))) };
}
// The whole film: segments that can each be drawn on their own, one after the other.
export function timeline(p) {
  const st = { ...cameraOf(p.brief), name: flat(p.name) }, s = p.script, out = [], all = p.scenes || [], live = all.filter((x, i) => x.take?.frames?.length && !x.off && s?.scenes[i]), shot = live.length ? live : all.filter((x) => x.take?.frames?.length); if (!s || !shot.length) return { dur: 0, segs: [], cues: [] };
  if (st.short) return shortFilm(p, s, st, all, live, shot);
  const own = st.trans === 'auto', card = (kind, c, least, lead) => { const said = spokenFor(c.say, c.voice); return { kind, id: kind, title: c.title || '', line: c.line || '', dur: Math.max(least, lead + said + (kind === 'close' ? 1300 : 320)), voice: c.say ? [{ at: lead, dur: said, file: c.voice?.file, gaps: c.voice?.gaps || [], text: c.say }] : [], clicks: [] }; };
  // The film starts in the middle of it: the first words over its best moments, and only then the title.
  if (s.open?.cold && s.open.say && own) { const said = spokenFor(s.open.say, s.open.voice), cold = R(220 + said + 240), c = { ...card('open', s.open, 0, 220), dur: cold + TITLE }; out.push({ ...c, cold, shot: shot[0].id, reel: reelOf(shot, c.dur, cold, all, s.open.show) }); }
  else if (s.open) { const c = card('open', s.open, 2400, 420); out.push({ ...c, shot: shot[0].id, reel: reelOf(shot, c.dur) }); }
  live.forEach((scene, i) => out.push(sceneOf(scene, s.scenes[all.indexOf(scene)], st, { start: !i || !own, end: own && !!s.close && i === live.length - 1 })));
  if (s.close) out.push({ ...card('close', s.close, 2600, 420), shot: shot.at(-1).id });
  // The window is one thing for the whole film: it comes forward from beside the title, stays while one scene melts into
  // the next, and steps aside at the end. Any other passage is the person's own choice, and then every scene comes and goes.
  let at = 0; out.forEach((g, i) => {
    const was = out[i - 1]; g.at = at; g.enter = st.enter * 1000; at += g.dur; if (g.kind === 'open') return;
    if (g.kind === 'scene') g.trans = !own ? st.trans : was?.kind === 'scene' ? 'stay' : was ? 'grow' : 'rise'; else if (own && was?.kind === 'scene') g.trans = 'grow';
    if (g.trans === 'stay') g.enter = STAY; else if (g.trans === 'grow') g.enter = GROW;
    if (/^(stay|grow)$/.test(g.trans || '')) { was.stays = true; if (was.kind === 'scene') { const { take } = all.find((x) => x.id === was.id), v = camAt(was, was.dur); g.was = [take.id, sourceAt(was, was.dur).t, v.x, v.y, v.z, was.title].map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x)); } else g.was = [was.dur]; }
  });
  const fx = soundsOf(out), cues = out.flatMap((g) => g.voice.flatMap((v) => captions(v).map((c) => ({ at: g.at + c.at, end: g.at + c.end, words: c.words.map((w) => ({ w: w.w, at: g.at + w.at })) }))));
  return { dur: at, segs: out, cues, fx, clicks: out.flatMap((g) => g.clicks.map((c) => g.at + c.at)), keys: out.flatMap((g) => (g.keys || []).map((k) => g.at + k.at)), lines: out.flatMap((g) => g.voice.map((v) => ({ ...v, at: g.at + v.at }))) };
}

// Where a sound belongs: the window moving, a title landing, large words, and the moment it all worked. Few, so each one counts.
function soundsOf(segs) {
  const out = [], add = (at, k, g = 1) => out.push({ at: R(at), k, g }), wins = segs.flatMap((g) => (g.wins || []).map((t) => g.at + t));
  for (const [i, g] of segs.entries()) {
    if (g.short) g.reel.forEach((r, k) => add(g.at + r.at, k ? 'cut' : 'thud', k ? 0.6 : 0.7));
    else if (g.kind === 'open' && g.cold) { g.reel.forEach((r, k) => { if (r.b > r.a) add(g.at + r.at, k ? 'cut' : 'thud', k ? 0.8 : 0.7); }); add(g.at + g.cold, 'air'); add(g.at + g.cold + 330, 'thud'); }
    else if (g.kind === 'open') add(g.at + 260, 'thud', 0.6);
    else if (i) add(g.at, g.trans === 'cut' ? 'cut' : 'air', g.trans === 'stay' ? 0.45 : 0.8);
    for (const p of g.pops || []) add(g.at + p.at, /\d/.test(p.text) ? 'count' : 'pop');
  }
  // Only the last one gets the run-up: it is what the film was waiting for.
  wins.forEach((t, i) => { if (i === wins.length - 1 && t > 1500) add(t - 1300, 'rise'); add(t, 'chime', i === wins.length - 1 ? 1 : 0.6); }); return out.sort((a, b) => a.at - b.at);
}

// How loud the music is over the film, as points of [ms, share]. It steps back before a line starts, comes up again when
// nothing is said for a while, and fades at both ends. The preview and the render both go by it.
const LOW = 0.3, DOWN = 350, UP = 700;
export const along = (pts, t) => { let i = 0; while (i < pts.length - 1 && pts[i + 1][0] <= t) i++; const a = pts[i], b = pts[i + 1]; return !b || t <= a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); };
// The slider of the music as a factor. Halfway sits well below a voice.
export const musicGain = (v) => (v / 100) ** 1.5 * 0.85;
export function swell(tl) {
  const dur = tl.dur, said = []; for (const l of [...(tl.lines || [])].sort((a, b) => a.at - b.at)) { if (!(l.dur > 0)) continue; const p = said.at(-1); if (p && l.at - p[1] < DOWN + UP + 500) p[1] = Math.max(p[1], l.at + l.dur); else said.push([l.at, l.at + l.dur]); }
  const duck = [[-1e6, 1]]; for (const [a, b] of said) duck.push([a - DOWN, 1], [a, LOW], [b, LOW], [b + UP, 1]); duck.push([1e9, 1]);
  // It holds its breath just before the moment the film was waiting for, and comes back with it.
  const win = tl.fx?.find((x) => x.k === 'rise')?.at, drop = win == null ? [[0, 1]] : [[-1e6, 1], [win, 1], [win + 450, 0.12], [win + 1240, 0.12], [win + 1330, 1.5], [win + 3200, 1], [1e9, 1]];
  const end = Math.max(0, dur - 1800), marks = [...new Set([0, Math.min(tl.short ? 80 : 500, dur), tl.short ? Math.max(0, dur - 120) : end, dur, ...duck.map((x) => x[0]), ...drop.map((x) => x[0])])].filter((t) => t >= 0 && t <= dur).sort((a, b) => a - b);
  return marks.map((t) => [t, along(duck, t) * along(drop, t) * clamp(t / (tl.short ? 80 : 500), 0, 1) * clamp((dur - t) / Math.max(1, tl.short ? 120 : dur - end), 0, 1)]);
}

const stamp = (ms, sep = ',') => { const n = (x, l = 2) => String(Math.floor(x)).padStart(l, '0'); return `${n(ms / 36e5)}:${n((ms / 6e4) % 60)}:${n((ms / 1000) % 60)}${sep}${n(ms % 1000, 3)}`; };
export const srt = (tl) => (tl.subs || tl.cues).map((c, i) => `${i + 1}\n${stamp(c.at)} --> ${stamp(c.end)}\n${c.words.map((w) => w.w).join(' ')}\n`).join('\n');
export const vtt = (tl) => `WEBVTT\n\n${(tl.subs || tl.cues).map((c) => `${stamp(c.at, '.')} --> ${stamp(c.end, '.')}\n${c.words.map((w) => w.w).join(' ')}\n`).join('\n')}`;
export const chapters = (tl) => tl.segs.filter((g) => g.kind !== 'close').map((g) => { const s = Math.floor(g.at / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} ${g.kind === 'open' ? 'Intro' : g.title}`; }).join('\n');
