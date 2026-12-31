// Makes the film: the hidden browser draws it, FFmpeg packs it. Each segment is a file of its own, kept under what it is
// made of, so after an edit only the segments that changed are drawn again.
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookKey } from '../shared/compose.js';
import { STYLES, frameSize } from '../shared/options.js';
import { SOUNDS, sound } from '../shared/sound.js';
import { along, musicGain, srt, swell, timeline } from '../shared/timeline.js';
import { readWav, resample, writeWav } from '../shared/wave.js';
import { openBrowser } from './camera.mjs';
import { halt, ffmpeg, start } from './ffmpeg.mjs';
import { bed } from './music.mjs';
import { FILMS, dirOf } from './store.mjs';

const VERSION = 8; // raise when compose.js draws something differently
const sinks = new Map();
// The render page posts its pictures here. Waiting for FFmpeg is what keeps memory flat.
export async function receive(id, body) { const s = sinks.get(id); if (!s) throw Object.assign(new Error('gone'), { status: 410 }); s.frames(+s.n); for await (const b of body) if (!s.p.stdin.write(b)) { const c = new AbortController(); await Promise.race([once(s.p.stdin, 'drain', c), once(s.p, 'close', c)]).finally(() => c.abort()); } }
export const announce = (id, n) => { const s = sinks.get(id); if (s) s.n = n; };

const COLOR = ['-vf', 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=limited,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
export async function pageFor(base, token, project) {
  const profile = mkdtempSync(join(tmpdir(), 'showcase-r-')), ctx = await openBrowser(profile, ['--window-size=800,600']);
  const close = async () => { await ctx.close().catch(() => {}); try { rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch {} };
  const open = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(0); await p.goto(`${base}/render.html`); await p.waitForFunction(() => window.film); await p.evaluate((x) => window.film(x), project); return p; };
  try { await ctx.addCookies([{ name: 'sc', value: token, url: base }]); return { open, close }; } catch (e) { await close(); throw e; }
}

// The thumbnail: the app beside a few large words, in the shape of the film.
export async function poster(project, words, { base, token }) {
  const [W, H] = frameSize(project.brief.aspect, 1080), stage = await pageFor(base, token, project);
  try { const page = await stage.open(), url = await page.evaluate((x) => window.poster(x), { W, H, ...words }); return Buffer.from(url.split(',')[1], 'base64'); } finally { await stage.close(); }
}

// Moments of the film as small pictures, for an AI that looks the cut over.
export async function stills(project, times, { base, token }) {
  const [W, H] = frameSize(project.brief.aspect, 720), stage = await pageFor(base, token, project);
  try { const page = await stage.open(), out = []; for (const T of times) { const url = await page.evaluate((x) => window.still(x), { W: Math.round(W * 0.6), H: Math.round(H * 0.6), T }); out.push({ type: 'image/jpeg', data: url.split(',')[1] }); } return out; } finally { await stage.close(); }
}

export async function render(project, { base, token, signal, note = () => {} }) {
  const { size, fps, aspect } = project.brief, [W, H] = frameSize(aspect, size), dir = join(dirOf(project.id), 'render'), tl = timeline(project); if (!tl.segs.length) throw new Error('There is nothing to render yet.');
  mkdirSync(dir, { recursive: true });
  // Segments end on whole frames of the whole film, so sound and picture never drift apart.
  const edge = (ms) => Math.round((ms * fps) / 1000), jobs = tl.segs.map((g) => {
    const first = edge(g.at), last = edge(g.at + g.dur), cues = tl.cues.filter((c) => c.end > g.at && c.at < g.at + g.dur).map((c) => JSON.parse(JSON.stringify(c), (k, v) => (k === 'at' || k === 'end' ? v - g.at : v)));
    const key = createHash('sha256').update(JSON.stringify([VERSION, W, H, fps, last - first, g.at % (1000 / fps), { ...g, at: 0, voice: 0 }, project.brief.captions && cues, project.scenes.find((s) => s.id === (g.shot || g.id))?.take?.id, project.app?.colors, g.kind === 'close' && [project.script.open?.title, project.source.value], STYLES[project.brief.style].title, lookKey(project.brief)])).digest('hex').slice(0, 20);
    return { first, last, file: join(dir, `${key}.mp4`) };
  });
  const total = jobs.at(-1).last, todo = jobs.filter((j) => !existsSync(j.file)); let done = total - todo.reduce((n, j) => n + j.last - j.first, 0); const tick = (n) => { done += n; note('Drawing', Math.min(0.94, (done / total) * 0.94)); }; tick(0);
  if (todo.length) {
    const stage = await pageFor(base, token, project), stop = () => { for (const s of sinks.values()) halt(s.p); stage.close(); }; signal?.addEventListener('abort', stop, { once: true });
    try {
      const queue = [...todo].sort((a, b) => b.last - b.first - (a.last - a.first)), hands = Math.min(queue.length, Math.max(1, Math.min(3, Math.floor(availableParallelism() / 2))));
      await Promise.all(Array.from({ length: hands }, async () => {
        const page = await stage.open();
        for (let j; (j = queue.shift());) {
          signal?.throwIfAborted(); const id = randomUUID(), tmp = `${j.file}.part`;
          const { p, done: packed } = start(['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0', ...COLOR, '-c:v', 'libx264', '-preset', 'fast', '-crf', size >= 2160 ? '19' : '17', '-profile:v', 'high', '-g', String(fps * 2), '-video_track_timescale', '15360', '-f', 'mp4', tmp], { signal });
          sinks.set(id, { p, n: 0, frames: tick });
          try { await page.evaluate((x) => window.make(x), { W, H, fps, first: j.first, last: j.last, to: `/render/${id}?` }); p.stdin.end(); await packed; renameSync(tmp, j.file); } catch (e) { halt(p); signal?.throwIfAborted(); await packed.catch((x) => { if (x.message.startsWith('FFmpeg:')) throw x; }); throw new Error(`The film could not be drawn: ${e.message.split('\n')[0]}`, { cause: e }); } finally { sinks.delete(id); rmSync(tmp, { force: true }); }
        }
      }));
    } finally { signal?.removeEventListener('abort', stop); await stage.close(); }
  }
  signal?.throwIfAborted(); note('Mixing the sound', 0.95);
  const list = join(dir, 'list.txt'), wav = join(dir, 'sound.wav'), out = join(dir, 'film.mp4'); const music = await bed(project, total / fps); signal?.throwIfAborted(); writeFileSync(wav, mix(project, tl, total / fps, music)); writeFileSync(list, jobs.map((j) => `file '${j.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  note('Packing', 0.97); await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', music ? 'volume=5.5dB,alimiter=limit=0.84:level=disabled' : 'loudnorm=I=-15:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-metadata', `title=${project.script.open?.title || project.name}`, '-movflags', '+faststart', '-shortest', out], { signal });
  const keep = new Set(jobs.map((j) => j.file)); for (const f of readdirSync(dir)) { const p = join(dir, f); if (!keep.has(p) && p !== out) rmSync(p, { force: true }); }
  // The finished film goes where the person looks for it, next to its subtitles.
  const name = (project.script.open?.title || project.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 60) || 'Showcase', same = project.film?.file && existsSync(project.film.file) ? project.film.file : null; let file = same; for (let i = 1; !file; i++) { const f = join(FILMS, `${name}${i > 1 ? ` ${i}` : ''}.mp4`); if (!existsSync(f)) file = f; }
  copyFileSync(out, file); writeFileSync(file.replace(/\.mp4$/, '.srt'), srt(tl)); note('Done', 1);
  return { file, dur: tl.dur, size, fps, aspect, frame: [W, H], at: Date.now() };
}

// The narrator, and a soft click where a click is seen. With music every line is as loud as it was recorded, because a
// loudness that is evened out afterwards would pull the music up in every pause.
function mix(project, tl, seconds, music) {
  const rate = 48000, n = Math.ceil(seconds * rate), out = new Float32Array(n), dir = join(dirOf(project.id), 'voice'), add = (data, ms, gain) => { const o = Math.round((ms / 1000) * rate); for (let i = 0; i < data.length && o + i < n; i++) if (o + i >= 0) out[o + i] += data[i] * gain; };
  for (const l of tl.lines) if (l.file) add(resample(readWav(readFileSync(join(dir, l.file))), rate), l.at, 1);
  if (project.brief.clicks) { const c = click(rate); for (const at of tl.clicks) add(c, at, 0.11); }
  if (project.brief.sounds) for (const x of tl.fx) if (SOUNDS[x.k]) add(sound(x.k, rate), x.at, x.g);
  if (project.brief.keySound) { const k = tap(rate); tl.keys.forEach((at, i) => add(k, at, 0.05 + 0.02 * ((i * 7) % 3))); }
  if (!music) return writeWav({ rate, channels: [out] });
  const [L, R] = music, a = new Float32Array(n), b = new Float32Array(n), pts = swell(tl), loud = musicGain(project.brief.musicVol), step = 480; let g = 0;
  for (let i = 0; i < n; i++) { if (i % step === 0) g = along(pts, (i / rate) * 1000) * loud; const k = i % L.length; a[i] = (out[i] + L[k] * g) * 0.8; b[i] = (out[i] + R[k] * g) * 0.8; }
  return writeWav({ rate, channels: [a, b] });
}
// Two short knocks, down and up, like a good mouse.
function click(rate) { const out = new Float32Array(Math.round(rate * 0.09)); const knock = (at, hz, amp) => { const o = Math.round(at * rate); let seed = 9, low = 0; for (let i = 0; o + i < out.length; i++) { const t = i / rate, e = Math.exp(-t * 420); seed = (seed * 16807) % 2147483647; low += ((seed / 1073741823 - 1) - low) * 0.35; out[o + i] += amp * e * (Math.sin(2 * Math.PI * hz * t) * 0.6 + low * 0.7); } }; knock(0, 2100, 1); knock(0.062, 2900, 0.55); return out; }
// A key going down: shorter and duller than a click, so a typed word sounds like typing.
function tap(rate) { const out = new Float32Array(Math.round(rate * 0.045)); let seed = 5, low = 0; for (let i = 0; i < out.length; i++) { const t = i / rate, e = Math.exp(-t * 520); seed = (seed * 16807) % 2147483647; low += ((seed / 1073741823 - 1) - low) * 0.22; out[i] = e * (Math.sin(2 * Math.PI * 1350 * t) * 0.35 + low * 0.9); } return out; }
