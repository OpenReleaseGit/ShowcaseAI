// What a video needs besides the video: a title, a description, tags and a thumbnail. Written once for a script, kept
// when the person changed it, and saved next to the film.
import { createHash } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { PRESETS } from '../shared/options.js';
import { chapters, timeline } from '../shared/timeline.js';
import * as director from './director.mjs';
import { poster } from './render.mjs';

const wordsOf = (p) => createHash('sha256').update(JSON.stringify([p.script.open?.title, p.script.open?.say, p.scenes.map((s, i) => (s.off ? 0 : [p.script.scenes[i]?.title, p.script.scenes[i]?.beats.map((b) => b.say)])), p.script.close?.say])).digest('hex').slice(0, 16);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
export function cleanKit(k = {}, was = {}) {
  const out = { ...was }; if (k.title != null) out.title = text(k.title, 120).replace(/\s+/g, ' '); if (k.about != null) out.about = text(k.about, 5000);
  if (k.tags != null) out.tags = [...new Set((Array.isArray(k.tags) ? k.tags : String(k.tags).split(',')).map((t) => text(t, 40).replace(/^#|,/g, '')).filter(Boolean))].slice(0, 20);
  if (k.thumb != null) out.thumb = { text: text(k.thumb.text, 60).replace(/\s+/g, ' '), scene: /^[0-9a-f]{12}$/.test(k.thumb.scene || '') ? k.thumb.scene : '' }; return out;
}
// The whole text, ready to paste: chapters only where a player makes use of them, and only when there are enough.
export function sheet(p) { const k = p.kit, list = chapters(timeline(p)); return `${k.title}\n\n${k.about}${list.split('\n').length > 2 && !(PRESETS[p.brief.preset]?.aspect === '9:16') ? `\n\n${list}` : ''}${k.tags?.length ? `\n\nTags: ${k.tags.join(', ')}` : ''}\n`; }
const beside = (p, ext) => p.film?.file && p.film.file.replace(/\.mp4$/, ext);
export const thumbOf = (p) => { const f = beside(p, '.jpg'); return f && existsSync(f) ? f : ''; };
export function keepSheet(p) { const f = beside(p, '.txt'); if (f && p.kit && existsSync(p.film.file)) writeFileSync(f, sheet(p)); }
export function keepThumb(p, jpg) { const f = beside(p, '.jpg'); if (!f || !existsSync(p.film.file)) throw Object.assign(new Error('Render the video first.'), { status: 409 }); if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw Object.assign(new Error('That is not a JPEG.'), { status: 400 }); writeFileSync(f, jpg); }

export async function publish(p, { signal, base, token, again }) {
  const of = wordsOf(p); if (again || !p.kit || (p.kit.of !== of && !p.kit.mine)) {
    const live = p.scenes.map((s, i) => [s, p.script.scenes[i]]).filter(([s, w]) => !s.off && s.take && w), r = await director.publish({ app: p.app, brief: p.brief, source: p.source, idea: p.idea, script: { ...p.script, scenes: live.map((x) => x[1]) }, signal });
    p.kit = { ...cleanKit({ ...r, title: r.titles[0], thumb: { text: r.thumb, scene: live[Math.min(r.scene, live.length) - 1]?.[0].id } }), titles: r.titles, of };
  }
  if (!p.film) return; keepSheet(p); const jpg = await poster(p, p.kit.thumb, { base, token }); signal?.throwIfAborted(); keepThumb(p, jpg);
}
export const unpublish = (p) => { for (const e of ['.txt', '.jpg']) { const f = beside(p, e); if (f) rmSync(f, { force: true }); } };
