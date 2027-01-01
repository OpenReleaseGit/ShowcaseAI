// The timeline under everything. Before there is a cut it holds the storyboard, each scene as long as it is hoped to be.
// Afterwards it is the film itself: picture, camera, actions and narration, each on a track of its own.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Focus, MousePointerClick, Maximize2, Mic, Minus, Music, Pause, Play, Plus, Redo2, SkipBack, Undo2, Video } from 'lucide-react';
import { MUSIC, filmSecs, secsOf } from '../../../shared/options.js';
import { frameAt, sourceAt, swell } from '../../../shared/timeline.js';
import { clock } from '../lib/api.js';
import { trails } from './Board.jsx';
import { IconBtn } from './kit.jsx';

// The footage is far larger than a thumbnail. A small copy is drawn once, so a long timeline still scrolls smoothly.
export function Thumb({ src, w, h = 44 }) { const cv = useRef(null); useEffect(() => { let on = true; fetch(src).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b, { resizeWidth: w * 2, resizeHeight: h * 2, resizeQuality: 'medium' })).then((b) => { if (b && on) cv.current?.getContext('2d').drawImage(b, 0, 0); b?.close(); }).catch(() => {}); return () => { on = false; }; }, [src, w, h]); return <canvas ref={cv} width={w * 2} height={h * 2} style={{ width: w, height: h }} aria-hidden="true" />; }

// Dragging a clip along the picture track puts its scene in another place.
function useOrder(ids, onOrder) {
  const [drag, setDrag] = useState(null), box = useRef(null);
  const down = (e, id) => { if (!onOrder || e.button) return; e.stopPropagation(); const x0 = e.clientX, el = e.currentTarget; let far = false; el.setPointerCapture(e.pointerId);
    const over = (m) => { if (!far && Math.abs(m.clientX - x0) < 6) return; far = true; const clips = [...box.current.querySelectorAll('[data-clip]')], at = clips.filter((c) => c !== el).filter((c) => { const r = c.getBoundingClientRect(); return m.clientX > r.left + r.width / 2; }).length; setDrag({ id, dx: m.clientX - x0, at }); };
    const up = () => { el.removeEventListener('pointermove', over); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); setDrag((d) => { if (d && far) { const n = ids.filter((x) => x !== id); n.splice(d.at, 0, id); if (n.join() !== ids.join()) queueMicrotask(() => onOrder(n)); } return null; }); };
    el.addEventListener('pointermove', over); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); };
  return { drag, box, down };
}
const Head = ({ icon, children }) => <div className="tk-h">{icon}<span>{children}</span></div>;

export default function Timeline({ p, tl, pb, sel, pick, onOrder, atlas, rewind }) {
  const h = p.history || {}, song = tl?.dur > 0 && p.brief.music !== 'none' && p.brief.musicVol > 0 && (p.brief.music === 'own' ? p.brief.musicName || 'Your music' : MUSIC[p.brief.music]), wave = useMemo(() => (song ? swell(tl) : []), [song, tl]);
  const film = tl?.dur > 0, scenes = p.scenes, each = (s) => (s.off ? 4 : secsOf(s, p.brief.style)) * 1000, starts = film ? [] : scenes.reduce((a, s) => [...a, a.at(-1) + each(s)], [0]), dur = film ? tl.dur : starts.at(-1), wrap = useRef(null), [px, setPx] = useState(0.05), [fit, setFit] = useState(true), head = useRef(null), time = useRef(null), track = useRef(null), [playing, setPlaying] = useState(false);
  useEffect(() => { if (!fit || !dur) return; const el = wrap.current, see = () => setPx(Math.max(0.006, (el.clientWidth - 24) / dur)); see(); const o = new ResizeObserver(see); o.observe(el); return () => o.disconnect(); }, [fit, dur]);
  const zoom = (k) => { setFit(false); setPx((x) => Math.min(0.4, Math.max(0.006, x * k))); };
  useEffect(() => pb.watch((pl) => { const x = pl.T * px, el = wrap.current; if (head.current) head.current.style.transform = `translateX(${x}px)`; if (time.current) time.current.textContent = stamp(pl.T); setPlaying(pl.playing); const r = track.current; if (r) { r.setAttribute('aria-valuenow', Math.round(pl.T / 1000)); r.setAttribute('aria-valuetext', `${clock(pl.T)} of ${clock(dur)}`); } if (pl.playing && el && (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 48)) el.scrollLeft = Math.max(0, x - 48); }), [pb, px, dur]);
  const ids = scenes.map((s) => s.id), { drag, box, down } = useOrder(ids, onOrder), step = [1000, 2000, 5000, 10000, 15000, 30000, 60000].find((s) => s * px > 56) || 60000;
  const scrub = useRef(null), spot = (e) => (e.clientX - track.current.getBoundingClientRect().left) / px, pl = () => pb.player;
  const sd = (e) => { if (!pl()) return; e.currentTarget.setPointerCapture(e.pointerId); scrub.current = { was: pl().playing }; pl().pause(); pl().seek(spot(e)); }, sm = (e) => { if (scrub.current) pl().seek(spot(e)); }, su = () => { const d = scrub.current; scrub.current = null; if (d?.was) pl().play(); };
  const keys = (e) => { const d = { ArrowLeft: -1000, ArrowRight: 1000, PageDown: -10000, PageUp: 10000 }[e.key]; if (!pl()) return; if (d) pl().seek(pl().T + d * (e.shiftKey ? 5 : 1)); else if (e.key === 'Home') pl().seek(0); else if (e.key === 'End') pl().seek(dur); else return; e.preventDefault(); e.stopPropagation(); };
  const shift = (id) => (drag?.id === id ? { transform: `translateX(${drag.dx}px)`, zIndex: 3 } : undefined);
  const clip = (id) => ({ 'data-clip': id, onPointerDown: (e) => down(e, id) });
  // Arrow keys with Alt move a scene, for anyone who does not drag.
  const nudge = (e, id) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || !e.altKey || !onOrder) return; e.preventDefault(); const i = ids.indexOf(id), n = [...ids], j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onOrder(n); };
  const segs = useMemo(() => (film ? tl.segs : []), [film, tl]);
  const paths = useMemo(() => (film ? [] : trails(scenes, atlas)), [film, scenes, atlas]);
  return <section className="time" aria-label="Timeline">
    <div className="time-b" role="toolbar" aria-label="Playback">
      {film ? <><IconBtn label="Back to the start" onClick={() => pl()?.seek(0)}><SkipBack size={14} /></IconBtn><IconBtn label={playing ? 'Pause' : 'Play'} className="go" onClick={() => pl()?.toggle()}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</IconBtn><span className="tc"><b ref={time}>0:00.0</b><i>/</i>{stamp(dur)}</span></> : <span className="tc dim">{scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}, about {clock(filmSecs(scenes, p.brief.style) * 1000)} of the {clock(p.brief.length * 1000)} you asked for</span>}
      {(film || h.undo > 0 || h.redo > 0) && <span className="hist"><IconBtn label="Undo (Ctrl+Z)" disabled={!rewind || !h.undo} onClick={() => rewind()}><Undo2 size={14} /></IconBtn><IconBtn label="Redo (Ctrl+Y)" disabled={!rewind || !h.redo} onClick={() => rewind(true)}><Redo2 size={14} /></IconBtn></span>}
      <span className="sp" /><IconBtn label="Zoom out" onClick={() => zoom(0.7)}><Minus size={14} /></IconBtn><IconBtn label="Zoom in" onClick={() => zoom(1.4)}><Plus size={14} /></IconBtn><IconBtn label="Fit the timeline" aria-pressed={fit} onClick={() => setFit(true)}><Maximize2 size={13} /></IconBtn>
    </div>
    <div className={`time-g ${film ? '' : 'plan'} ${song ? 'song' : ''}`}>
      <div className="time-h"><div className="tk-h r" /><Head icon={<Video size={13} />}>Scenes</Head>{film && <><Head icon={<Focus size={13} />}>Camera</Head><Head icon={<MousePointerClick size={13} />}>Actions</Head><Head icon={<Mic size={13} />}>Narration</Head>{song && <Head icon={<Music size={13} />}>Music</Head>}</>}</div>
      <div className="time-s" ref={wrap}><div className="time-i" style={{ width: Math.max(dur * px, 40) }} ref={box}>
        <div className="ruler" ref={track} {...(film ? { role: 'slider', tabIndex: 0, 'aria-label': 'Position in the video', 'aria-valuemin': 0, 'aria-valuemax': Math.round(dur / 1000), 'aria-valuenow': 0, onKeyDown: keys, onPointerDown: sd, onPointerMove: sm, onPointerUp: su, onPointerCancel: su } : {})}>{Array.from({ length: Math.floor(dur / step) + 1 }, (_, i) => <span key={i} style={{ left: i * step * px }}>{(dur - i * step) * px > 30 && clock(i * step)}</span>)}</div>
        <div className="tk v">{film ? segs.map((g) => { const s = scenes.find((x) => x.id === g.id), w = g.dur * px, th = s && Math.round((44 * s.take.size[0]) / s.take.size[1]), on = sel?.id === g.id;
          return <button type="button" key={g.id} className={`clip ${g.kind} ${on ? 'on' : ''}`} style={{ left: g.at * px, width: w, ...shift(g.id) }} aria-pressed={on} title={s ? `${g.title}. Drag to move it, or use Alt and the arrow keys.` : undefined} {...(s ? clip(g.id) : {})} onKeyDown={(e) => s && nudge(e, g.id)} onClick={() => { pick({ kind: s ? 'scene' : g.kind, id: g.id }); pl()?.seek(g.at + 40); }}>{s && <span className="clip-t">{Array.from({ length: Math.min(60, Math.ceil(w / th)) }, (_, k) => <Thumb key={k} w={th} src={`/media/${p.id}/take/${s.take.id}/${frameAt(s.take.frames, sourceAt(g, Math.min(g.dur - 60, ((k + 0.5) * th) / px)).t)}.jpg?v=1`} />)}</span>}<b>{s ? g.title : g.kind === 'open' ? 'Intro' : 'Ending'}</b></button>; })
          : scenes.map((s, i) => { const w = each(s) * px, n = Math.min(20, Math.ceil(w / 78)), on = sel?.id === s.id; return <button type="button" key={s.id} className={`clip scene ${on ? 'on' : ''} ${s.off ? 'off' : ''}`} style={{ left: starts[i] * px, width: w, ...shift(s.id) }} aria-pressed={on} title="Drag to move it, or use Alt and the arrow keys." {...clip(s.id)} onKeyDown={(e) => nudge(e, s.id)} onClick={() => pick({ kind: 'scene', id: s.id })}>{paths[i]?.length > 0 && <span className="clip-t">{Array.from({ length: n }, (_, k) => { const t = paths[i][n < 2 ? paths[i].length - 1 : Math.round((k / (n - 1)) * (paths[i].length - 1))]; return <Thumb key={k} w={78} src={`/media/${p.id}/map/${t.id}.jpg?${p.atlas?.at || 0}`} />; })}</span>}<b>{i + 1}. {s.title}</b></button>; })}
          {drag && <i className="drop" style={{ left: (() => { const c = box.current.querySelectorAll('[data-clip]'), r = track.current.getBoundingClientRect(), rest = [...c].filter((x) => x.dataset.clip !== drag.id), at = rest[Math.min(drag.at, rest.length - 1)]?.getBoundingClientRect(); return at ? (drag.at >= rest.length ? at.right : at.left) - r.left : 0; })() }} />}
        </div>
        {film && <>
          <div className="tk c" aria-label="Camera">{segs.flatMap((g) => (g.cam || []).map((c, i) => { const next = g.cam[i + 1], end = next ? next.from : g.dur, z = c.z; return z > 1.06 && !c.slow ? <i key={`${g.id}${i}`} className="cam" style={{ left: (g.at + c.from) * px, width: Math.max(3, (end - c.from) * px) }} title={`Close-up, ${z.toFixed(1)}×`}>{(end - c.from) * px > 34 && `${z.toFixed(1)}×`}</i> : null; }))}</div>
          <div className="tk a">{segs.flatMap((g) => { const s = scenes.find((x) => x.id === g.id); return (g.acts || []).map((a) => { const k = s?.take.steps.find((x) => x.n === a.n); return <button type="button" key={`${g.id}${a.n}`} className={`act ${k?.do} ${sel?.step === a.n && sel.id === g.id ? 'on' : ''}`} style={{ left: (g.at + a.hit) * px }} title={k?.label || k?.do} aria-label={k?.label || k?.do} onClick={() => { pick({ kind: 'step', id: g.id, step: a.n }); pl()?.seek(g.at + a.at); }} />; }); })}</div>
          <div className="tk n">{segs.flatMap((g) => { const i = scenes.findIndex((x) => x.id === g.id); return g.voice.map((l, j) => { if (!l.text) return null; const on = sel?.id === g.id && (g.kind !== 'scene' || sel.beat === j); return <button type="button" key={`${g.id}${j}`} className={`say ${l.file ? '' : 'new'} ${on ? 'on' : ''}`} style={{ left: (g.at + l.at) * px, width: Math.max(4, l.dur * px) }} title={l.text} onClick={() => { pick(g.kind === 'scene' ? { kind: 'beat', id: g.id, i, beat: j } : { kind: g.kind, id: g.id }); pl()?.seek(g.at + l.at + 40); }}>{l.text}</button>; }); })}</div>
          {song && <div className="tk m" title={`${song}. The line shows how loud it is.`}><svg width={dur * px} height="24" viewBox={`0 0 ${dur} 1`} preserveAspectRatio="none" aria-hidden="true"><polygon points={`0,1 ${wave.map(([t, k]) => `${t},${1 - k * 0.85}`).join(' ')} ${dur},1`} /></svg><span>{song}</span></div>}
          <i className="play-h" ref={head} aria-hidden="true" />
        </>}
      </div></div>
    </div>
  </section>;
}
const stamp = (ms) => `${clock(ms)}.${Math.floor((Math.max(0, ms) % 1000) / 100)}`;
