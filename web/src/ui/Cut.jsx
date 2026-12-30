// The cutting room: the film on the monitor, its words on the left, and whatever is picked in the timeline on the right.
import { useEffect, useRef, useState } from 'react';
import { Check, Clapperboard, Eye, EyeOff, Maximize, Mic, Plus, Trash2, TriangleAlert, Wand2 } from 'lucide-react';
import { frameSize } from '../../../shared/options.js';
import { matching } from '../../../shared/timeline.js';
import { clock, set, useStore } from '../lib/api.js';
import { Player } from '../lib/player.js';
import { act, put } from './Gates.jsx';
import { Area, Btn, Chip, Field, IconBtn, Notice, Range, Select, Sure } from './kit.jsx';

// One player for the monitor and the timeline. watch(fn) hears about every change of the playhead.
export function playback() { const fns = new Set(), pb = { player: null, watch: (fn) => { fns.add(fn); if (pb.player) fn(pb.player); return () => fns.delete(fn); }, tell: () => { if (pb.player) fns.forEach((f) => f(pb.player)); } }; return pb; }
export function Monitor({ p, tl, pb }) {
  const cv = useRef(null), box = useRef(null), [W, H] = frameSize(p.brief.aspect, 1080);
  useEffect(() => { const pl = (pb.player = new Player(cv.current, p.id)); pl.on = pb.tell; document.fonts.ready.then(() => { pl.dirty = true; }); return () => { pb.player = null; pl.close(); }; }, [p.id, pb]);
  useEffect(() => { pb.player.use(p); pb.tell(); }, [p, pb]);
  return <div className="screen film" style={{ '--a': W / H }} ref={box}><canvas ref={cv} width={W} height={H} role="img" aria-label={`The video, ${clock(tl.dur)} long`} onClick={() => pb.player.toggle()} /><IconBtn label="Full screen" className="full" onClick={() => box.current.requestFullscreen?.()}><Maximize size={14} /></IconBtn></div>;
}
// A field that keeps what is being typed to itself and saves on leaving.
export function Line({ value, save, as: T = Area, ...p }) { const [v, setV] = useState(value || ''), typing = useRef(false); useEffect(() => { if (!typing.current) setV(value || ''); }, [value]); const done = async () => { typing.current = false; if (v.trim() !== (value || '').trim() && !(await save(v))) setV(value || ''); }, common = { ...p, value: v, onFocus: (e) => { typing.current = true; p.onFocus?.(e); }, onBlur: done, onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); } } }; return T === Area ? <Area {...common} onChange={setV} /> : <input {...common} className={`inp ${p.className || ''}`} onChange={(e) => setV(e.target.value)} />; }
const line = (p, at) => (x) => put(p, 'line', { at, ...x });

// Every word of the film, in order. Picking a line goes there; changing it changes the film.
export function Words({ p, tl, pb, sel, pick }) {
  const box = useRef(null), [now, setNow] = useState(''), s = p.script;
  useEffect(() => pb.watch((pl) => { const g = tl.segs.findLast((x) => x.at <= pl.T), i = g ? g.voice.findLastIndex((l) => g.at + l.at <= pl.T) : -1; setNow(g && i >= 0 ? `${g.id}.${g.kind === 'scene' ? i : 0}` : ''); if (pl.playing) box.current?.querySelector('.now')?.scrollIntoView({ block: 'nearest' }); }), [pb, tl]);
  const go = (id, j, to) => { pick(to); const g = tl.segs.find((x) => x.id === id), l = g?.voice[j]; if (l && !pb.player?.playing) pb.player?.seek(g.at + l.at + 40); };
  const row = (id, j, at, l, to) => <div key={at} className={`word ${now === `${id}.${j}` ? 'now' : ''} ${sel?.id === id && (sel.beat ?? 0) === j && sel.kind !== 'scene' ? 'on' : ''} ${l.say && !l.voice ? 'new' : ''}`}><Line value={l.say} aria-label="Narration" placeholder="No words here" save={(x) => line(p, at)({ say: x })} onFocus={() => go(id, j, to)} /></div>;
  return <div className="words" ref={box}>{s.open && <section><h4>Intro</h4>{row('open', 0, 'open', s.open, { kind: 'open', id: 'open' })}</section>}{s.scenes.map((sc, i) => { const x = p.scenes[i]; return x && !x.off && sc.beats.length > 0 && <section key={x.id}><h4>{sc.title}</h4>{sc.beats.map((b, j) => row(x.id, j, `${i}.${j}`, b, { kind: 'beat', id: x.id, i, beat: j }))}</section>; })}{s.close && <section><h4>End card</h4>{row('close', 0, 'close', s.close, { kind: 'close', id: 'close' })}</section>}</div>;
}

export function ClipInfo({ p, sel, pick }) {
  const v = useStore((x) => x.voice), s = p.script, i = p.scenes.findIndex((x) => x.id === sel?.id), scene = p.scenes[i], sc = s.scenes[i];
  const voice = <><h4>Narrator</h4><p className="dim">{v?.voice?.split(':').pop() || 'Voice'} reads this film.</p><div className="acts"><Btn size="sm" onClick={() => set({ sheet: 'setup' })}>Change the voice</Btn><Btn size="sm" onClick={() => act(p, 'voice')}><Mic size={13} />Record all lines again</Btn><Sure size="sm" ask="Replace the script?" run={() => act(p, 'go', { from: 'write' })}>Write a new script</Sure></div></>;
  if (sel?.kind === 'open' || sel?.kind === 'close') { const c = s[sel.kind]; return c ? <div className="insp"><h3>{sel.kind === 'open' ? 'Intro' : 'End card'}</h3>{sel.kind === 'open' && <Field label="Title">{(id) => <Line as="input" id={id} value={c.title} save={(x) => line(p, 'open')({ title: x })} />}</Field>}<Field label={sel.kind === 'open' ? 'Line under the title' : 'Line on screen'}>{(id) => <Line as="input" id={id} value={c.line} save={(x) => line(p, sel.kind)({ line: x })} />}</Field><Field label="Narration">{(id) => <Line id={id} value={c.say} save={(x) => line(p, sel.kind)({ say: x })} />}</Field></div> : null; }
  if (!scene || !sc) return <div className="insp"><div className="insp-0"><p>Pick a scene, an action or a line in the timeline to change it.</p></div>{voice}</div>;
  if (sel.kind === 'beat' && sc.beats[sel.beat]) return <Beat key={`${sel.id}${sel.beat}`} p={p} scene={scene} b={sc.beats[sel.beat]} at={`${i}.${sel.beat}`} n={sel.beat + 1} more={sc.beats.length > 1} pick={(beat) => pick({ kind: 'beat', id: scene.id, i, beat })} />;
  return <Scene key={scene.id} p={p} scene={scene} title={sc.title} i={i} step={sel.kind === 'step' ? sel.step : null} />;
}
// One line: its words, what the camera does meanwhile, and the quiet after it.
function Beat({ p, scene, b, at, n, pick, more }) {
  const [wish, setWish] = useState(''), [busy, setBusy] = useState(false), locked = useStore((s) => s.busy) === p.id, reword = async (w) => { setBusy(true); await act(p, 'line', { do: 'reword', at, wish: w }); setBusy(false); setWish(''); };
  const add = async () => { if (await act(p, 'line', { do: 'add', at })) pick(n); }, drop = async () => { if ((await act(p, 'line', { do: 'remove', at })) && more) pick(Math.max(0, n - 2)); };
  const names = [...new Set((scene.take?.steps || []).filter((s) => s.keep && (b.steps.includes(s.n) || !b.steps.length)).flatMap((s) => (s.seen || []).map((x) => x[0])))], now = !b.look ? '' : b.look === '*' ? '*' : matching(names, b.look) || b.look;
  return <div className="insp"><h3>Line {n} of “{scene.title}”</h3><Field label="Narration" hint={!b.say ? 'Nothing is said here until you write something' : b.voice ? `${(b.voice.dur / 1000).toFixed(1)} seconds` : 'Spoken again when you render'}>{(id, hint) => <Line id={id} aria-describedby={hint} value={b.say} save={(x) => line(p, at)({ say: x })} />}</Field>
    <Field label="Camera during this line" hint="Automatic goes close for pop-ups, typing and results, and stays on the whole window otherwise.">{(id, hint) => <Select id={id} aria-describedby={hint} value={now} onChange={(x) => line(p, at)({ look: x })} options={[['', 'Automatic'], ['*', 'Whole window'], ...(now && now !== '*' && !names.includes(now) ? [[now, now]] : []), ...names.map((x) => [x, `Close on “${x.slice(0, 44)}”`])]} />}</Field>
    <Range label="Pause after this line" value={(b.pause || 0) / 1000} onChange={(v) => line(p, at)({ pause: v * 1000 })} min={0} max={5} step={0.5} marks={(v) => (v ? `${v} s` : 'None')} />
    <h4>Say it another way</h4><Field label="What should change?">{(id) => <Area id={id} rows={1} placeholder="Mention that it saves by itself" value={wish} onChange={setWish} />}</Field>
    <div className="acts"><Btn size="sm" busy={busy} disabled={locked} onClick={() => reword(wish)}><Wand2 size={13} />{b.say ? 'Rewrite' : 'Write it'}</Btn>{b.say && <><Btn size="sm" disabled={busy || locked} onClick={() => reword('Shorter. Keep the one fact that matters most.')}>Shorter</Btn><Btn size="sm" disabled={busy || locked} onClick={() => reword('Simpler words, for someone who has never seen this app.')}>Simpler</Btn></>}</div>
    <h4>This line</h4><div className="acts"><Btn size="sm" disabled={locked} onClick={add}><Plus size={13} />Add a line after it</Btn><Btn size="sm" disabled={locked || (!more && !b.say)} onClick={drop}><Trash2 size={13} />Remove it</Btn></div></div>;
}
function Scene({ p, scene, title, i, step }) {
  const [note, setNote] = useState(''), box = useRef(null); useEffect(() => { if (step != null) box.current?.querySelector(`[data-n="${step}"]`)?.scrollIntoView({ block: 'nearest' }); }, [step]);
  return <div className="insp" ref={box}><Field label="Title on screen">{(id) => <Line as="input" id={id} value={title} save={(x) => line(p, `${i}.0`)({ title: x })} />}</Field>
    {scene.stuck && <Notice kind="warn" icon={<TriangleAlert size={15} />}>{scene.stuck}</Notice>}
    <h4>Actions in this scene</h4><ul className="steps">{(scene.take?.steps || []).map((s) => <li key={s.n} data-n={s.n} className={`${s.keep ? '' : 'cut'} ${step === s.n ? 'on' : ''}`}><span>{s.label || `${s.do} ${s.name || ''}`}</span><IconBtn label={s.keep ? 'Cut this action out' : 'Put this action back'} aria-pressed={!s.keep} onClick={() => put(p, `scene/${scene.id}/step`, { n: s.n, keep: !s.keep })}>{s.keep ? <Eye size={14} /> : <EyeOff size={14} />}</IconBtn></li>)}</ul>
    <h4>Record it again</h4><Field label="What should be different?">{(id) => <Area id={id} rows={2} placeholder="Open the calendar view instead" value={note} onChange={setNote} />}</Field>
    <div className="acts"><Btn size="sm" onClick={() => act(p, `scene/${scene.id}/again`, { note })}><Clapperboard size={13} />Record this scene again</Btn><Btn size="sm" onClick={() => put(p, `scene/${scene.id}`, { off: !scene.off })}>{scene.off ? <Eye size={13} /> : <EyeOff size={13} />}{scene.off ? 'Put it back in' : 'Leave it out'}</Btn></div></div>;
}
export const Checks = ({ p }) => ((p.report || []).length ? <ul className="checks">{p.report.map((r, i) => <li key={i} className={r.ok ? 'ok' : 'bad'}>{r.ok ? <Check size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}<span><span className="sr">{r.ok ? 'Passed: ' : 'Look at this: '}</span>{r.text}</span></li>)}</ul> : <p className="dim">The cut has not been checked yet. It is checked before every render.</p>);
export const Lost = ({ n }) => n > 0 && <Chip kind="warn">{n} {n === 1 ? 'line' : 'lines'} to record</Chip>;
