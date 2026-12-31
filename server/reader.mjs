// Reads the words off a picture in a thread of its own. Reading takes a second or two, and while an app is being filmed
// nothing may hold up the frames.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

if (!isMainThread && parentPort) {
  const { pixels, words } = await import('./sight.mjs');
  parentPort.on('message', async ({ id, jpg, wide }) => { try { const pic = await pixels(Buffer.from(jpg)), k = wide / pic.w; parentPort.postMessage({ id, got: (await words(pic)).map((w) => [w.name.slice(0, 60), ...w.rect.map((v) => Math.round(v * k))]) }); } catch (e) { parentPort.postMessage({ id, bad: e.message }); } });
}
let worker = null, n = 0; const open = new Map();
const over = (why) => { worker = null; for (const x of open.values()) x.no(new Error(why)); open.clear(); };
// The words in a picture as [name, x, y, w, h], measured as if the picture were that wide.
export function read(jpg, wide) {
  if (!worker) { const w = (worker = new Worker(new URL(import.meta.url))); w.unref(); w.on('message', ({ id, got, bad }) => { const x = open.get(id); open.delete(id); if (bad) x?.no(new Error(bad)); else x?.yes(got); }); w.on('error', (e) => { if (worker === w) over(e.message); }); w.on('exit', () => { if (worker === w) over('The reader stopped.'); }); }
  return new Promise((yes, no) => { const id = ++n; open.set(id, { yes, no }); worker.postMessage({ id, jpg, wide }); });
}
