// The editing table: the cut on the left with its timeline under it, and everything that can be changed about it on the
// right. Nothing here films anything unless the person asks for it, so every change shows at once.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clapperboard, Copy, Download, Eye, EyeOff, FileText, FolderOpen, ListChecks, Maximize, Mic, Paintbrush, Pause, Play, RectangleHorizontal, TriangleAlert, Wand2 } from 'lucide-react';
import { PRESETS, frameSize, viewportOf } from '../../../shared/options.js';
import { chapters, frameAt, sourceAt, timeline } from '../../../shared/timeline.js';
import { call, clock, go, set, take, toast, useStore } from '../lib/api.js';
import { Player } from '../lib/player.js';
import { Advanced, Area, Btn, Chip, Field, Group, IconBtn, Notice, Sure, Switch, TabPanel, Tabs } from './kit.jsx';
import { BackdropPanel, CameraPanel, CaptionsPanel, FormatPanel, Outline, PointerPanel, StoryPanel, TonePanel, WindowPanel } from './controls.jsx';

const send = (p, path, method, body) => go(async () => take(await call(`/api/projects/${p.id}/${path}`, method, body || {})));
const PX = 0.06; // how wide one millisecond is on the timeline
// The address of every spoken line, in the order the film says them.
const keysOf = (p) => { const s = p.script, out = []; if (s.open?.say) out.push('open'); s.scenes.forEach((sc, i) => { const x = p.scenes[i]; if (x?.take?.frames?.length && !x.off) sc.beats.forEach((_, j) => out.push(`${i}.${j}`)); }); if (s.close?.say) out.push('close'); return out; };
const TABS = [['script', 'Script', <FileText key="i" size={15} aria-hidden="true" />], ['style', 'Style', <Paintbrush key="i" size={15} aria-hidden="true" />], ['format', 'Format', <RectangleHorizontal key="i" size={15} aria-hidden="true" />], ['brief', 'Brief', <Wand2 key="i" size={15} aria-hidden="true" />], ['checks', 'Checks', <ListChecks key="i" size={15} aria-hidden="true" />]];

export default function Editor({ p }) {
  const cv = useRef(null), player = useRef(null), head = useRef(null), time = useRef(null), track = useRef(null), box = useRef(null), [playing, setPlaying] = useState(false), [line, setLine] = useState(''), [tab, setTab] = useState('script'), busy = useStore((s) => s.busy);
  const tl = useMemo(() => timeline(p), [p]), keys = useMemo(() => keysOf(p), [p]), live = useRef({}); live.current = { tl, keys };
  const b = p.brief, [W, H] = frameSize(b.aspect, 810), [fw, fh] = frameSize(b.aspect, b.size), put = (x) => send(p, 'brief', 'PUT', x);
  const mute = [p.script.open, p.script.close, ...p.script.scenes.flatMap((s) => s.beats)].filter((l) => l?.say && !l.voice).length, bad = (p.report || []).filter((r) => !r.ok).length;
  const shot = p.scenes.find((s) => s.take)?.take.size, misfit = !!shot && String(shot) !== String(viewportOf(b));
  useEffect(() => {
    const pl = (player.current = new Player(cv.current, p.id));
    pl.on = () => {
      const { tl: t, keys: k } = live.current, x = pl.T * PX, el = track.current; if (head.current) head.current.style.transform = `translateX(${x}px)`;
      if (el) { el.setAttribute('aria-valuenow', Math.round(pl.T / 1000)); el.setAttribute('aria-valuetext', `${clock(pl.T)} of ${clock(t.dur)}`); if (pl.playing && (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 48)) el.scrollLeft = Math.max(0, x - 48); }
      if (time.current) time.current.textContent = clock(pl.T); setPlaying(pl.playing); const i = (t.lines || []).findLastIndex((l) => l.at <= pl.T); setLine(k[i] || '');
    };
    const key = (e) => { if (/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(e.target.tagName) || e.target.closest('[role=slider],[role=tablist],[role=radiogroup],.sheet')) return; if (e.key === ' ') { e.preventDefault(); pl.toggle(); } else if (e.key === 'ArrowLeft') pl.seek(pl.T - 5000); else if (e.key === 'ArrowRight') pl.seek(pl.T + 5000); };
    addEventListener('keydown', key); document.fonts.ready.then(() => { pl.dirty = true; }); return () => { removeEventListener('keydown', key); pl.close(); };
  }, [p.id]);
  useEffect(() => { player.current.use(p); player.current.on(); }, [p]);
  const jump = (k) => { const i = keys.indexOf(k); if (i >= 0) player.current.seek(tl.lines[i].at + 40); };
  const render = () => { player.current.pause(); send(p, 'go', 'POST', { from: mute ? 'voice' : 'check' }); };
  // The timeline: a click or a drag with the mouse moves the playhead. A finger scrolls it and taps to seek.
  const drag = useRef(null), spot = (e) => (e.clientX - track.current.firstChild.getBoundingClientRect().left) / PX;
  const down = (e) => { drag.current = { x: e.clientX, touch: e.pointerType === 'touch', was: player.current.playing }; if (!drag.current.touch) { e.currentTarget.setPointerCapture(e.pointerId); player.current.pause(); player.current.seek(spot(e)); } };
  const over = (e) => { if (drag.current && !drag.current.touch) player.current.seek(spot(e)); };
  const up = (e) => { const d = drag.current; drag.current = null; if (!d) return; if (d.touch) { if (Math.abs(e.clientX - d.x) < 8) player.current.seek(spot(e)); } else if (d.was) player.current.play(); };
  const slide = (e) => { const d = { ArrowLeft: -1000, ArrowRight: 1000, ArrowDown: -1000, ArrowUp: 1000, PageDown: -10000, PageUp: 10000 }[e.key], pl = player.current; if (d) pl.seek(pl.T + d * (e.shiftKey ? 5 : 1)); else if (e.key === 'Home') pl.seek(0); else if (e.key === 'End') pl.seek(tl.dur); else if (e.key === ' ') pl.toggle(); else return; e.preventDefault(); };
  return <div className="page edit">
    <header className="page-h"><div><h1>{p.name}</h1><p className="chips"><Chip>{PRESETS[b.preset]?.name}</Chip><Chip>{fw} × {fh}</Chip><Chip>{b.fps} fps</Chip><Chip>{clock(tl.dur)}</Chip>{bad > 0 && <Chip kind="warn">{bad} {bad === 1 ? 'check' : 'checks'} to look at</Chip>}</p></div><Finish p={p} tl={tl} mute={mute} busy={busy && busy !== p.id} render={render} /></header>
    {p.error && <Notice kind="bad" icon={<TriangleAlert size={18} />} action={p.error.code === 'no_voice' ? <Btn onClick={() => set({ sheet: 'setup' })}>Set up the narrator</Btn> : null}>{p.error.text}</Notice>}
    <div className="edit-b">
      <section className="edit-m" aria-label="Video">
        <div className="player" ref={box}><canvas ref={cv} width={W} height={H} style={{ '--a': W / H }} role="img" aria-label={`The video, ${clock(tl.dur)} long`} onClick={() => player.current.toggle()} /></div>
        <div className="transport"><button type="button" className="play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.current.toggle()}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button><span className="time"><b ref={time}>0:00</b> / {clock(tl.dur)}</span><span className="sp" /><IconBtn label="Full screen" onClick={() => box.current.requestFullscreen?.()}><Maximize size={17} /></IconBtn></div>
        <div className="tl" ref={track} role="slider" tabIndex={0} aria-label="Position in the video" aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={Math.round(tl.dur / 1000)} aria-valuenow={0} onKeyDown={slide} onPointerDown={down} onPointerMove={over} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}>
          <div className="tl-in" style={{ width: tl.dur * PX }}>
            <div className="tl-r" aria-hidden="true">{Array.from({ length: Math.floor(tl.dur / 5000) + 1 }, (_, i) => <span key={i} style={{ left: i * 5000 * PX }}>{clock(i * 5000)}</span>)}</div>
            <div className="tl-s">{tl.segs.map((g) => { const s = p.scenes.find((x) => x.id === g.id), th = s && Math.round((44 * s.take.size[0]) / s.take.size[1]); return <span key={g.id} className={g.kind} style={{ left: g.at * PX, width: g.dur * PX }}><b>{s ? g.title : g.kind === 'open' ? 'Intro' : 'End card'}</b>{s && <span className="tl-th">{Array.from({ length: Math.ceil((g.dur * PX) / th) }, (_, k) => <Thumb key={k} w={th} src={`/media/${p.id}/take/${s.take.id}/${frameAt(s.take.frames, sourceAt(g, Math.min(g.dur - 60, ((k + 0.5) * th) / PX)).t)}.jpg?v=1`} />)}</span>}</span>; })}</div>
            <div className="tl-v" aria-hidden="true">{(tl.lines || []).map((l, i) => <i key={i} className={l.file ? '' : 'new'} style={{ left: l.at * PX, width: Math.max(2, l.dur * PX) }} />)}</div>
            <i className="tl-h" ref={head} aria-hidden="true" />
          </div>
        </div>
      </section>
      <aside className="panel" aria-label="Edit">
        <h2 className="sr">Edit the video</h2><Tabs id="ed" label="What to edit" value={tab} onChange={setTab} options={TABS} />
        <TabPanel id="ed" tab={tab}>
          {tab === 'script' ? <Script p={p} line={line} jump={jump} mute={mute} playing={playing} /> : tab === 'style' ? <><TonePanel b={b} put={put} /><CameraPanel b={b} put={put} /><CaptionsPanel b={b} put={put} /><BackdropPanel b={b} put={put} id={p.id} /><PointerPanel b={b} put={put} /></> : tab === 'format' ? <><FormatPanel b={b} put={put} filmed={misfit} /><Advanced><WindowPanel b={b} put={put} />{misfit && <Notice kind="info">The window size is used the next time the app is filmed.</Notice>}</Advanced></> : tab === 'brief' ? <Brief p={p} /> : <Checks p={p} />}
        </TabPanel>
      </aside>
    </div>
  </div>;
}
// The footage is far larger than a thumbnail. A small copy is drawn once, so a long timeline still scrolls smoothly.
function Thumb({ src, w }) { const cv = useRef(null); useEffect(() => { let on = true; fetch(src).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b, { resizeWidth: w * 2, resizeHeight: 88, resizeQuality: 'medium' })).then((b) => { if (b && on) cv.current?.getContext('2d').drawImage(b, 0, 0); b?.close(); }).catch(() => {}); return () => { on = false; }; }, [src, w]); return <canvas ref={cv} width={w * 2} height={88} style={{ width: w }} />; }
function Finish({ p, tl, mute, busy, render }) {
  const copy = () => navigator.clipboard.writeText(chapters(tl)).then(() => toast('Chapters copied'), () => toast('Copying is blocked here.', 'bad'));
  return <div className="acts"><Btn onClick={copy}><Copy size={15} />Copy chapters</Btn>{p.fresh ? <><a className="btn" href={`/film/${p.id}`} download={`${p.name}.mp4`}><Download size={16} />Download</a><Btn kind="pri" title={p.film.file} onClick={() => go(() => call(`/api/projects/${p.id}/reveal`, 'POST', {}))}><FolderOpen size={16} />Show the file</Btn></> : <Btn kind="pri" disabled={busy} title={busy ? 'Another video is being made' : undefined} onClick={render}><Clapperboard size={16} />{mute ? `Record ${mute} ${mute === 1 ? 'line' : 'lines'} and render` : p.film ? 'Render the changes' : 'Render the video'}</Btn>}</div>;
}
// A field that keeps what is being typed to itself and saves on leaving.
function Line({ value, save, as: T = Area, ...p }) { const [v, setV] = useState(value || ''), typing = useRef(false); useEffect(() => { if (!typing.current) setV(value || ''); }, [value]); const done = async () => { typing.current = false; if (v.trim() !== (value || '').trim() && !(await save(v))) setV(value || ''); }, common = { ...p, value: v, onFocus: (e) => { typing.current = true; p.onFocus?.(e); }, onBlur: done, onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); } } }; return T === Area ? <Area {...common} onChange={setV} /> : <input {...common} className={`inp ${p.className || ''}`} onChange={(e) => setV(e.target.value)} />; }
function Script({ p, line, jump, mute, playing }) {
  const s = p.script, box = useRef(null), v = useStore((x) => x.voice), save = (at) => (x) => send(p, 'line', 'PUT', { at, ...x });
  useEffect(() => { if (playing) box.current?.querySelector('.say.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [line]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (at, l, key = at) => <div key={key} className={`say ${line === at ? 'on' : ''} ${l.say && !l.voice ? 'new' : ''}`}><Line value={l.say} aria-label="Narration" placeholder="No words here" save={(x) => save(at)({ say: x })} onFocus={() => !playing && jump(at)} /></div>;
  return <div className="script" ref={box}>
    <p className="dim">Click a line to jump to it. Change the words and they are spoken again when you render.</p>
    {mute > 0 && <Notice kind="info" action={<Btn size="sm" onClick={() => send(p, 'voice', 'POST')}><Mic size={14} />Record now</Btn>}>{mute} changed {mute === 1 ? 'line has' : 'lines have'} no voice yet.</Notice>}
    {s.open && <section><header><Line as="input" className="ti" aria-label="Title" value={s.open.title} save={(x) => save('open')({ title: x })} /><Chip>Intro</Chip></header><Line as="input" className="sub" aria-label="Line under the title" value={s.open.line} save={(x) => save('open')({ line: x })} />{say('open', s.open)}</section>}
    {s.scenes.map((sc, i) => { const x = p.scenes[i]; if (!x) return null; return <Scene key={x.id} p={p} x={x} title={<Line as="input" className="ti" aria-label={`Title of scene ${i + 1}`} value={sc.title} save={(t) => save(`${i}.0`)({ title: t })} />}>{sc.beats.map((beat, j) => say(`${i}.${j}`, beat))}</Scene>; })}
    {s.close && <section><header><Line as="input" className="ti" aria-label="End card" value={s.close.line} save={(x) => save('close')({ line: x })} /><Chip>End card</Chip></header>{say('close', s.close)}</section>}
    <Group title="Narrator" note={`${v?.voice?.split(':').pop() || 'Voice'}, ${v?.provider === 'openrouter' ? 'OpenRouter' : 'Voicebox'}`} aside={<Btn size="sm" onClick={() => set({ sheet: 'setup' })}>Change</Btn>}>
      <div className="acts"><Btn onClick={() => send(p, 'voice', 'POST')}><Mic size={15} />Record again with this voice</Btn><Sure ask="Replace the script?" run={() => send(p, 'go', 'POST', { from: 'write' })}>Write a new script</Sure></div>
    </Group>
  </div>;
}
function Scene({ p, x, title, children }) {
  const [again, setAgain] = useState(false), [note, setNote] = useState('');
  return <section className={x.off ? 'off' : ''}><header>{title}<IconBtn label={`Film ${x.title} again`} aria-expanded={again} onClick={() => setAgain(!again)}><Clapperboard size={16} /></IconBtn><IconBtn label={x.off ? `Put ${x.title} back in` : `Leave ${x.title} out`} aria-pressed={!!x.off} onClick={() => send(p, `scene/${x.id}`, 'PUT', { off: !x.off })}>{x.off ? <EyeOff size={16} /> : <Eye size={16} />}</IconBtn></header>
    {again && <form className="again" onSubmit={(e) => { e.preventDefault(); send(p, `scene/${x.id}/again`, 'POST', { note }); }}><Field label="What should be different?">{(id) => <Area id={id} autoFocus placeholder="Open the calendar view instead" value={note} onChange={setNote} />}</Field><Btn kind="pri" type="submit"><Clapperboard size={15} />Film this scene again</Btn></form>}{x.off ? <p className="dim">Left out of the video.</p> : children}</section>;
}
// What the video is about. Changing it means planning and filming again, so it is kept aside until the person says so.
function Brief({ p }) {
  const b = p.brief, [d, setD] = useState(() => ({ intent: b.intent, story: b.story, outline: b.outline.map((s, i) => ({ ...s, _k: i })), docs: b.docs, context: b.context, setup: b.setup })), put = (x) => setD((was) => ({ ...was, ...x })), k = p.know;
  const again = async () => { if (await send(p, 'brief', 'PUT', d)) send(p, 'go', 'POST', { from: d.setup ? 'start' : 'learn' }); };
  return <>
    <Notice kind="info">Changes here take effect when the video is planned and filmed again. The cut you have stays until then.</Notice>
    <StoryPanel b={{ ...b, ...d }} put={put} tone={false} />
    <Group title="Rough outline" note="A guide for the AI, not a script"><Outline list={d.outline} onChange={(outline) => put({ outline })} id={p.id} /></Group>
    <Group title="What the studio knows" note={k?.summary || 'Nothing was learned about this app yet'}>
      {k?.flows?.length > 0 && <ul className="flows">{k.flows.map((f) => <li key={f.name}><b>{f.name}</b><span>{f.steps.join(' → ')}</span></li>)}</ul>}
      <Field label="Documentation links" hint="Read again the next time the video is planned">{(id, hint) => <Area id={id} aria-describedby={hint} rows={2} spellCheck={false} value={d.docs} onChange={(v) => put({ docs: v })} />}</Field>
      <Field label="About the app">{(id) => <Area id={id} rows={2} value={d.context} onChange={(v) => put({ context: v })} />}</Field>
      <Switch on={d.setup} onChange={(v) => put({ setup: v })} note="The app opens for you first, to sign in or enter keys">Let me set up the app before it is filmed</Switch>
    </Group>
    <div className="acts"><Sure kind="pri" ask="Replace the whole cut?" run={again}><Wand2 size={16} />Plan and film again</Sure></div>
  </>;
}
const Checks = ({ p }) => ((p.report || []).length ? <ul className="checks">{p.report.map((r, i) => <li key={i} className={r.ok ? 'ok' : 'bad'}>{r.ok ? <Check size={17} aria-hidden="true" /> : <TriangleAlert size={17} aria-hidden="true" />}<span><span className="sr">{r.ok ? 'Passed: ' : 'Look at this: '}</span>{r.text}</span></li>)}</ul> : <p className="dim">The cut has not been checked yet. It is checked before every render.</p>);
