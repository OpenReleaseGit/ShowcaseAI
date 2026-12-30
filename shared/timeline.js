// Turns takes and spoken lines into a film. A pure function of the project: nothing is stored, so changing a line, a voice
// or a style retimes every cut, camera move and caption by itself. All times are whole milliseconds.
import { STYLES } from './options.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const R = Math.round;
const STILL = 420; // the longest the picture may stand still inside an action before the wait is cut out

// How the camera behaves: the style sets the character, the person sets how much of it there is.
export function cameraOf(b = {}) {
  const st = STYLES[b.style] || STYLES.professional, on = b.zoom !== false, k = (b.intensity ?? 50) / 50;
  return { ...st, zoom: on ? clamp(1 + (st.zoom - 1) * k, 1, 3.2) : 1, drift: on ? 0.035 * Math.min(k, 1.6) : 0, follow: b.follow !== false, trans: b.transition || 'auto' };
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

const pieces = (take, s) => {
  const typing = s.do === 'type' || s.do === 'press', act = s.do === 'wait' ? trimmed(lively(take, s.t0, s.t1), 1100) : s.do === 'open' ? trimmed(lively(take, s.t0, s.t1), 700) : lively(take, s.t0, s.t1), after = trimmed(lively(take, s.t1, s.t2), 1500);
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
const holds = (v, rect, [W, H]) => { const m = 0.07, w = W / v.z, h = H / v.z, l = v.x - w / 2 + w * m, t = v.y - h / 2 + h * m; return rect[0] >= l && rect[1] >= t && rect[0] + rect[2] <= l + w * (1 - 2 * m) && rect[1] + rect[3] <= t + h * (1 - 2 * m); };
const around = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };

// Finds the thing a line talks about among the names that were on screen. Exact words first, then the closest.
const flat = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function matching(names, want) {
  const w = flat(want); if (!w) return ''; const set = w.split(' '); let best = '', top = 0;
  for (const name of names) { const n = flat(name); if (!n) continue; const has = n.split(' ').filter((x) => set.includes(x)).length, s = n === w ? 1 : n.startsWith(w) || w.startsWith(`${n} `) ? 0.85 : n.includes(w) ? 0.8 : (has / Math.max(set.length, n.split(' ').length)) * 0.75; if (s > top) { top = s; best = name; } }
  return top >= 0.5 ? best : '';
}
const placeOf = (step, look) => { const all = step?.seen || [], name = matching(all.map((x) => x[0]), look); return name ? all.find((x) => x[0] === name).slice(1) : null; };

// The whole window is the resting place of the camera. It goes close for four reasons only: something opened on top,
// something is being typed, one part of the screen changed, or the line that is spoken is about one thing. When the
// reason is gone it goes back. The pointer is never a reason.
function sceneOf(scene, script, st) {
  const { take } = scene, size = take.size, steps = new Map(take.steps.filter((s) => s.keep).map((s) => [s.n, s])), clips = [], voice = [], clicks = [], beats = [], keys = [], acts = [], chase = [], want = [];
  let at = 0, src = steps.size ? Math.max(0, Math.min(...[...steps.values()].map((s) => s.t0))) : take.frames.at(-1) || 0, first = true, last = null, open = null;
  const put = (a, b, dur, cut) => { dur = R(dur); if (dur < 1) return; clips.push({ at, dur, a, b, ...(cut ? { cut: true } : {}) }); at += dur; src = b; };
  const hold = (ms) => put(src, src, ms);
  // Asks the camera to be on something between two moments. The later a wish is made, the more it weighs.
  const aim = (from, to, rect, why) => want.push({ from: R(from), to, rect, why });
  for (const beat of script.beats) {
    const mine = beat.steps.map((n) => steps.get(n)).filter(Boolean), mute = !beat.say?.trim(), said = mute ? 0 : beat.voice?.dur || Math.max(900, beat.say.split(/\s+/).length * 370), start = at, all = mine.map((s) => pieces(take, s)), long = all.flat().reduce((n, p) => n + p.b - p.a, 0), soft = all.flat().filter((p) => p.soft).reduce((n, p) => n + p.b - p.a, 0), opening = first ? st.enter * 700 : 0;
    // The words wait for the picture: a click that opens something is under way before the line about it begins.
    const shows = mine[0]?.moved && mine[0].click ? opening + all[0].reduce((n, p) => n + clamp(mine[0].click - p.a, 0, p.b - p.a), 0) : 0, lead = R(clamp(shows - 700, first ? 260 : 60, first ? 1100 : 700)), need = mute ? 0 : lead + said + 260; // a line without words is only its picture
    voice.push({ at: at + lead, dur: said, file: mute ? undefined : beat.voice?.file, gaps: beat.voice?.gaps || [], text: beat.say || '' });
    // More picture than words: typing and settling run faster, up to twice, clicks never do. More words than picture: the result stays.
    const over = long + opening - need, rate = over > 0 && soft ? clamp(soft / Math.max(soft - over, 1), 1, 2) : 1, real = long - soft + soft / rate + opening, spare = Math.max(0, need - real), before = mine.length ? opening + Math.min(spare * 0.12, 300) : spare + opening, each = mine.length ? (spare + opening - before) / mine.length : 0;
    hold(before);
    mine.forEach((s, i) => {
      const from = at, c0 = clips.length; let act = null;
      for (const p of all[i]) { const k = p.soft ? rate : 1, jump = Math.abs(p.a - src) > 60; if (s.click && act == null && s.click >= p.a && s.click <= p.b) act = at + (s.click - p.a) / k; put(p.a, p.b, (p.b - p.a) / k, jump && last && (last.n !== s.n - 1 || s.do === 'open') && p === all[i][0]); }
      if (act != null) clicks.push({ at: R(act), t: s.click });
      // A key lands in the film where the moment it was pressed ended up. One that was cut out is shown with the next picture.
      for (const [t, k, named] of s.keys || []) { const mine = clips.slice(c0), c = mine.find((x) => t >= x.a && t <= x.b) || mine.find((x) => x.a > t) || mine.at(-1); if (c) keys.push({ at: R(c.at + clamp((t - c.a) / Math.max(1, c.b - c.a), 0, 1) * c.dur), k, n: s.n, ...(named ? { named: true } : {}) }); }
      const hit = act ?? from + 500, ended = at; acts.push({ from, hit, s });
      if (s.do === 'drag') chase.push([from, at]);
      if (s.moved) { if (open) { open.to = R(hit); open = null; } aim(act != null ? act + 200 : from, hit + 900, null, 'page'); }
      else if (s.popup) { if (!open) { open = { from: R(hit + 260), to: Infinity, rect: s.popup, why: 'popup' }; want.push(open); } else open.rect = around(open.rect, s.popup); }
      else if (open) { open.to = R(hit + 160); open = null; }
      if (!open && !s.moved) {
        if (s.do === 'type' && s.rect) aim(from + 120, ended + 500, s.rect, 'typing');
        else if (s.do === 'show' && s.rect) aim(from, Infinity, s.rect, 'show');
        else if (s.result && !/^(hover|scroll|open|wait)$/.test(s.do)) { const near = s.rect && around(s.rect, s.result), rect = near && viewOf(near, size, st.zoom).z >= 1.2 ? near : s.result; if (viewOf(rect, size, st.zoom).z >= 1.2) aim(hit - 250, ended + Math.max(each, 1700), rect, 'result'); }
      }
      last = s; hold(each);
    });
    if (beat.pause > 0) hold(Math.min(8000, beat.pause));
    beats.push({ at: start, dur: at - start }); first = false;
    // What the line is about: on screen before the first step of it, or only once a step has brought it up.
    if (beat.look === '*') aim(start, at, null, 'line');
    else if (beat.look) {
      const prior = acts.at(-mine.length - 1)?.s || [...steps.values()][0], had = mine.length ? null : placeOf(prior, beat.look), k = mine.findIndex((s) => placeOf(s, beat.look)), rect = had || (k >= 0 ? placeOf(mine.at(-1), beat.look) || placeOf(mine[k], beat.look) : null);
      if (rect) { const act = acts.at(k - mine.length), t = had ? start + lead : Math.max(start + lead, act.hit + 500); if (at - t > 1200) aim(t, at, rect, 'line'); }
    }
  }
  if (open) open.to = at;
  for (const w of want) if (w.to === Infinity) w.to = beats.find((b) => w.from < b.at + b.dur)?.at + beats.find((b) => w.from < b.at + b.dur)?.dur || at;
  // Every moment gets the wish that weighs most there. A pop-up holds the camera until it shuts, and a line may only
  // move it inside that pop-up.
  const weight = { page: 5, popup: 4, line: 3, show: 3, typing: 2, result: 1 }, marks = [...new Set([0, at, ...want.flatMap((w) => [w.from, Math.min(at, w.to)])])].filter((t) => t >= 0 && t <= at).sort((x, y) => x - y), shots = [];
  for (let i = 0; i + 1 < marks.length; i++) { const t = (marks[i] + marks[i + 1]) / 2, w = want.filter((x) => x.from <= t && x.to > t && (x.rect || x.why !== 'result')).sort((x, y) => weight[y.why] - weight[x.why] || y.from - x.from)[0], rect = w?.rect || null, p = shots.at(-1); if (p && String(p.rect) === String(rect)) p.to = marks[i + 1]; else shots.push({ from: marks[i], to: marks[i + 1], rect, why: w?.why }); }
  // A shot too short to be read is not worth a move: the one before it simply lasts.
  for (let i = 1; i < shots.length; i++) if (shots[i].to - shots[i].from < (shots[i].rect ? 1500 : 1100) && i + 1 < shots.length) { shots[i - 1].to = shots[i].to; shots.splice(i, 1); if (shots[i] && String(shots[i].rect) === String(shots[i - 1].rect)) { shots[i - 1].to = shots[i].to; shots.splice(i, 1); } i--; }
  const see = (l) => viewOf(l.rect, size, st.zoom, l.why === 'popup' ? 1.4 : 1);
  // Nothing is ever clicked outside the picture.
  for (const { hit, from, s } of acts) { if (!s.rect || !s.click) continue; const sh = shots.find((x) => x.from <= hit && x.to > hit); if (!sh?.rect || holds(see(sh), s.rect, size)) continue; const both = around(sh.rect, s.rect); if (viewOf(both, size, st.zoom).z >= 1.2) sh.rect = both; else { const i = shots.indexOf(sh), cut = Math.max(sh.from, from - 200), rest = { ...sh, from: R(hit + 500) }; sh.to = cut; shots.splice(i + 1, 0, { from: cut, to: Math.min(rest.to, R(hit + 500)), rect: null }, ...(rest.to - rest.from > 1500 ? [rest] : [])); if (sh.to - sh.from < 1100) shots.splice(i, 1); } }
  const cam = [{ from: 0, to: 0, ...viewOf(null, size) }];
  for (const l of shots) {
    const now = cam.at(-1); if (now.z > 1 && l.rect && holds(now, l.rect, size) && now.z >= see(l).z * 0.8) continue;
    const v = see(l); if (Math.abs(v.z - now.z) < 0.06 && Math.hypot(v.x - now.x, v.y - now.y) * now.z < size[0] * 0.06) continue;
    const ms = clamp(560 + Math.hypot(v.x - now.x, v.y - now.y) * 0.5 + Math.abs(v.z - now.z) * 280, 660, 1150) / st.pace, from = Math.max(now.to, l.from - ms * 0.35, st.enter * 1000); if (from > at - 700) continue;
    cam.push({ from: R(from), to: R(from + ms), ...v });
  }
  // A held picture is never quite still: with nothing to look at, the camera leans in a little, straight ahead.
  for (let i = cam.length - 1; i >= 0; i--) {
    const a = cam[i], end = (cam[i + 1]?.from ?? at) - 80, from = Math.max(a.to + 200, st.enter * 1000 + 500); if (!st.drift || a.z > 1 || end - from < 2200) continue;
    const z = 1 + Math.min(st.drift, (end - from) * 0.000008); cam.splice(i + 1, 0, { from: R(from), to: R(end), slow: true, z, x: size[0] / 2, y: size[1] / 2 });
  }
  keys.sort((a, b) => a.at - b.at);
  return { kind: 'scene', id: scene.id, title: script.title, size, clips, cam, voice, clicks, keys, beats, acts: acts.map(({ from, hit, s }) => ({ at: R(from), hit: R(hit), n: s.n })), chase: st.follow ? chase : [], dur: at };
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
export function cursorAt(take, t) {
  const c = take.cursor; if (!c.length) return null; let lo = 0, hi = c.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m][0] <= t) lo = m; else hi = m - 1; }
  const a = c[lo], b = c[lo + 1]; if (!b || b[0] - a[0] > 60) return [a[1], a[2]]; const p = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  return [a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
}

// Captions: a few words at a time, changing where the speaker breathes. words carry their own start for the highlight.
export function captions(line) {
  const words = line.text.split(/\s+/).filter(Boolean); if (!words.length) return [];
  // Time runs only while there is sound; a word takes as long as it is long, and a comma takes a breath.
  const gaps = line.gaps.filter(([a, b]) => a > 0 && b < line.dur), quiet = gaps.reduce((s, [a, b]) => s + b - a, 0), cost = words.map((w) => 1.6 + w.replace(/[^\p{L}\p{N}]/gu, '').length + (/[\d]/.test(w) ? 3 : 0)), total = cost.reduce((a, b) => a + b, 0), loud = line.dur - quiet;
  const real = (x) => { let t = x; for (const [a, b] of gaps) if (t >= a) t += b - a; return t; };
  let run = 0; const timed = words.map((w, i) => { const at = real((run / total) * loud); run += cost[i]; return { w, at: R(line.at + at) }; }), out = []; let cur = [];
  const flush = () => { if (cur.length) out.push({ at: cur[0].at, words: cur }); cur = []; };
  timed.forEach((w, i) => { cur.push(w); const n = cur.reduce((s, x) => s + x.w.length + 1, 0), left = timed.length - 1 - i; if (/[.!?…]["”’)]?$/.test(w.w) || (n > 20 && /[,;:]$/.test(w.w)) || (n > 34 && left > 1)) flush(); }); flush();
  out.forEach((c, i) => { c.end = i + 1 < out.length ? out[i + 1].at : line.at + line.dur + 160; });
  return out;
}

const spokenFor = (say, v) => v?.dur || (say ? Math.max(900, say.split(/\s+/).length * 370) : 0);
// The whole film: segments that can each be drawn on their own, one after the other.
export function timeline(p) {
  const st = cameraOf(p.brief), s = p.script, out = [], shot = (p.scenes || []).filter((x) => x.take?.frames?.length); if (!s || !shot.length) return { dur: 0, segs: [], cues: [] };
  const card = (kind, c, least, lead) => { const said = spokenFor(c.say, c.voice); return { kind, id: kind, title: c.title || '', line: c.line || '', dur: Math.max(least, lead + said + (kind === 'close' ? 1300 : 320)), voice: c.say ? [{ at: lead, dur: said, file: c.voice?.file, gaps: c.voice?.gaps || [], text: c.say }] : [], clicks: [] }; };
  if (s.open) out.push({ ...card('open', s.open, 2400, 520), shot: shot.at(-1).id });
  s.scenes.forEach((sc, i) => { const scene = p.scenes[i]; if (scene?.take?.frames?.length && !scene.off) out.push(sceneOf(scene, sc, st)); });
  if (s.close) out.push({ ...card('close', s.close, 2600, 420), shot: shot.at(-1).id });
  // Between scenes: the first one rises, one that starts on another page slides in, and one that carries on fades.
  let at = 0, n = 0; for (const g of out) { g.at = at; g.enter = st.enter * 1000; at += g.dur; if (g.kind !== 'scene') continue; const sc = p.scenes.find((x) => x.id === g.id); g.trans = st.trans !== 'auto' ? st.trans : !n++ ? 'rise' : sc?.path || sc?.take.steps.find((k) => k.keep)?.do === 'open' ? 'slide' : 'fade'; }
  const cues = out.flatMap((g) => g.voice.flatMap((v) => captions(v).map((c) => ({ at: g.at + c.at, end: g.at + c.end, words: c.words.map((w) => ({ w: w.w, at: g.at + w.at })) }))));
  return { dur: at, segs: out, cues, clicks: out.flatMap((g) => g.clicks.map((c) => g.at + c.at)), keys: out.flatMap((g) => (g.keys || []).map((k) => g.at + k.at)), lines: out.flatMap((g) => g.voice.map((v) => ({ ...v, at: g.at + v.at }))) };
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
  const end = Math.max(0, dur - 1800), marks = [...new Set([0, Math.min(500, dur), end, dur, ...duck.map((x) => x[0])])].filter((t) => t >= 0 && t <= dur).sort((a, b) => a - b);
  return marks.map((t) => [t, along(duck, t) * clamp(t / 500, 0, 1) * clamp((dur - t) / Math.max(1, dur - end), 0, 1)]);
}

const stamp = (ms, sep = ',') => { const n = (x, l = 2) => String(Math.floor(x)).padStart(l, '0'); return `${n(ms / 36e5)}:${n((ms / 6e4) % 60)}:${n((ms / 1000) % 60)}${sep}${n(ms % 1000, 3)}`; };
export const srt = (tl) => tl.cues.map((c, i) => `${i + 1}\n${stamp(c.at)} --> ${stamp(c.end)}\n${c.words.map((w) => w.w).join(' ')}\n`).join('\n');
export const vtt = (tl) => `WEBVTT\n\n${tl.cues.map((c) => `${stamp(c.at, '.')} --> ${stamp(c.end, '.')}\n${c.words.map((w) => w.w).join(' ')}\n`).join('\n')}`;
export const chapters = (tl) => tl.segs.filter((g) => g.kind !== 'close').map((g) => { const s = Math.floor(g.at / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} ${g.kind === 'open' ? 'Intro' : g.title}`; }).join('\n');
