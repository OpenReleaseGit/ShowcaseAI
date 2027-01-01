// The studio itself, one window for the whole job. Along the top the six places of the workflow, in order. In each one
// the same four parts: what there is to work with on the left, what it looks like in the middle, what is picked on the
// right, and time along the bottom.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Circle, Clapperboard, Compass, Copy, FolderOpen, Library, ListTree, Moon, PenLine, Play, Plus, Settings2, Square, Sun, Trash2, Wand2 } from 'lucide-react';
import { PHASES, PRESETS, STAGES, frameSize, phaseOf, viewportOf } from '../../../shared/options.js';
import { timeline } from '../../../shared/timeline.js';
import { call, canThink, clock, go, home, openFilm, set, toast, useStore } from '../lib/api.js';
import { FrontGate, Halt, RunGate, SetupGate, Watch, act, put as send } from './Gates.jsx';
import { VmSwitch } from './Vm.jsx';
import { BoardView, Overview, SceneForm } from './Board.jsx';
import Director from './Director.jsx';
import { Checks, ClipInfo, Line, Lost, Monitor, Words, playback } from './Cut.jsx';
import { BackdropPanel, CameraPanel, CaptionsPanel, FormatPanel, MusicPanel, PointerPanel, TonePanel, WindowPanel } from './controls.jsx';
import { remove } from './Remove.jsx';
import { Area, Btn, Chip, Field, Group, IconBtn, Mark, Spinner, Sure, Switch, TabPanel, Tabs } from './kit.jsx';
import { Ideas, Verdict } from './Ideas.jsx';
import Instructions from './Instructions.jsx';
import { MapView, ScreenInfo, ScreenList } from './Map.jsx';
import Preview from './Preview.jsx';
import { Export } from './Publish.jsx';
import Timeline from './Timeline.jsx';
import { UpdateButton } from './Update.jsx';

export const VERB = { read: 'Reading the code', start: 'Starting the app', explore: 'Indexing the app', plan: 'Writing the storyboard', shoot: 'Recording', write: 'Writing the script', voice: 'Recording the narrator', check: 'Checking the cut', render: 'Rendering' };
const root = document.documentElement;
export const KIND = { repo: 'Repo', folder: 'Project folder', url: 'Web address', program: 'Windows program' };
export function Theme() {
  const [t, setT] = useState(root.dataset.theme), next = t === 'dark' ? 'light' : 'dark';
  return <IconBtn label={`Switch to the ${next} theme`} onClick={() => { root.dataset.theme = next; localStorage.theme = next; setT(next); go(() => call('/api/theme', 'PUT', { theme: next })); }}>{t === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</IconBtn>;
}
// The edge between two panes. The size is kept for the next time.
export function Edge({ name, dir, value, onChange, min, max, label }) {
  const start = useRef(null), side = dir === 'left' ? 1 : -1, up = dir === 'bottom', lim = (v) => Math.min(max, Math.max(min, v)), put = (v) => { onChange(lim(v)); localStorage[`pane.${name}`] = lim(v); };
  return <div className={`edge ${dir}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={up ? 'horizontal' : 'vertical'} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = [up ? e.clientY : e.clientX, value]; }} onPointerMove={(e) => { if (start.current) put(start.current[1] + ((up ? e.clientY : e.clientX) - start.current[0]) * side); }} onPointerUp={() => { start.current = null; }} onKeyDown={(e) => { const d = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[e.key]; if (d) { e.preventDefault(); put(value + d * side); } }} />;
}
export const pane = (name, or) => +(localStorage[`pane.${name}`] || or);

export default function Workspace({ p }) {
  const account = useStore((s) => s.account), busy = useStore((s) => s.busy), note = useStore((s) => s.note), thinks = canThink(account), voice = useStore((s) => s.voice);
  const working = p.state === 'working', gate = p.state === 'ask' ? p.ask?.what : '', other = busy && busy !== p.id, idle = !working, draft = p.state === 'draft';
  const at = draft ? 'source' : p.state === 'done' ? 'edit' : phaseOf(p.stage), [view, setView] = useState(at), [sel, setSel] = useState(null), [screen, setScreen] = useState(null), [step, setStep] = useState(null), [bin, setBin] = useState(''), [insp, setInsp] = useState('');
  const [L, setL] = useState(() => pane('left', 268)), [R, setR] = useState(() => pane('right', 336)), [B, setB] = useState(() => pane('bottom', 236)), [C, setC] = useState(() => pane('chat', 340)), [near, setNear] = useState(false), [Q, setQ] = useState(() => pane('plan', 136)), pb = useMemo(playback, []);
  // The studio goes along with the work: a new step brings its place to the front.
  useEffect(() => { setView(at); }, [at, p.stage]);
  const [atlas, setAtlas] = useState(null), mapped = useStore((s) => s.mapped);
  useEffect(() => { if (!p.atlas && p.stage !== 'explore') { setAtlas(null); return; } let on = true; call(`/api/projects/${p.id}/atlas`).then((a) => on && setAtlas(a.screens.length ? a : null), () => {}); return () => { on = false; }; }, [p.id, p.atlas?.at, mapped, p.stage]); // eslint-disable-line react-hooks/exhaustive-deps
  const film = !!p.script && p.scenes.some((s) => s.take), tl = useMemo(() => (film ? timeline(p) : null), [p, film]), b = p.brief, put = (x) => send(p, 'brief', x);
  const take = working && p.stage === 'shoot' && p.log.findLast((l) => l.kind === 'scene')?.text, scene = p.scenes.find((s) => take && s.title === take) || p.scenes.find((s) => s.id === sel?.id) || p.scenes[0], live = working && /^(start|explore|shoot)$/.test(p.stage), mute = film ? [p.script.open, p.script.close, ...p.script.scenes.flatMap((s) => s.beats)].filter((l) => l?.say && !l.voice).length : 0, todo = p.scenes.filter((s) => !s.off && (!s.take || s.stale)).length;
  const has = { source: true, explore: !!atlas || p.stage === 'explore', story: p.scenes.length > 0 || p.stage === 'plan', record: p.scenes.length > 0 && (at !== 'story' || film || gate === 'plan'), edit: film, deliver: film };
  const pick = (x) => { setSel(x); if (view === 'edit') setInsp('clip'); setStep(null); };
  const order = (ids) => send(p, 'scenes', { scenes: ids.map((id) => p.scenes.find((s) => s.id === id)) }), save = (s) => send(p, 'scenes', { scenes: p.scenes.map((x) => (x.id === s.id ? { ...s } : x)) });
  // Back and forth through the changes to the cut.
  const h = p.history || {}, rewind = (redo) => { if (!working && (redo ? h.redo : h.undo)) act(p, 'undo', { redo: !!redo }); };
  const change = async (scenes, at) => { const r = await send(p, 'scenes', { scenes }); if (r && at != null) { setSel({ kind: 'scene', id: r.scenes[at]?.id }); setInsp('scene'); } return r; }, add = () => { setView('story'); return change([...p.scenes, { title: 'New scene', goal: '' }], p.scenes.length); }, toScene = (id) => { setSel({ kind: 'scene', id }); setStep(null); if (view === 'story') setInsp('scene'); };
  const begin = (body = {}) => { if (!thinks || !voice?.ready) return set({ sheet: 'setup' }); return act(p, 'go', body); };
  useEffect(() => {
    const key = (e) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.closest('[role=application],.sheet')) return; if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key)) { e.preventDefault(); rewind(e.shiftKey || /y/i.test(e.key)); return; } const n = PHASES[+e.key - 1]; if (n && !e.ctrlKey && !e.altKey && !e.metaKey) { if (has[n[0]]) setView(n[0]); return; } const pl = pb.player; if (!pl) return; if (e.key === ' ' && (e.target.tagName !== 'BUTTON' || e.target.closest('.tk'))) { e.preventDefault(); pl.toggle(); } else if (/^k$/i.test(e.key)) pl.pause(); else if (/^l$/i.test(e.key)) pl.play(); else if (/^j$/i.test(e.key)) pl.seek(pl.T - 5000); else if (e.key === ',') pl.seek(pl.T - 1000 / 30); else if (e.key === '.') pl.seek(pl.T + 1000 / 30); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  // The one thing to do next, always in the same corner.
  const next = working ? <Btn onClick={() => act(p, 'stop')}><Square size={12} fill="currentColor" />Stop</Btn>
    : draft ? <Btn kind="pri" disabled={other} onClick={() => begin()}><Compass size={14} />{!thinks ? 'Connect an AI' : !voice?.ready ? 'Set up the narrator' : p.atlas ? 'Write the storyboard' : 'Explore the app'}</Btn>
    : gate === 'plan' ? <Btn kind="pri" disabled={other} onClick={() => act(p, 'go')}><Circle size={12} fill="currentColor" />Record {todo} {todo === 1 ? 'scene' : 'scenes'}</Btn>
    : gate === 'cut' ? <Btn kind="pri" disabled={other} onClick={() => act(p, 'go', mute ? { from: 'voice' } : {})}><Clapperboard size={14} />Render the video</Btn>
    : gate ? null
    : p.state === 'done' && todo > 0 && todo < p.scenes.length + 1 && view === 'story' ? <Btn kind="pri" disabled={other} onClick={() => act(p, 'go', { from: 'shoot' })}><Circle size={12} fill="currentColor" />Record {todo} changed {todo === 1 ? 'scene' : 'scenes'}</Btn>
    : p.state === 'done' && !p.fresh ? <Btn kind="pri" disabled={other} onClick={() => act(p, 'go', { from: mute ? 'voice' : 'check' })}><Clapperboard size={14} />{p.film ? 'Render the changes' : 'Render the video'}</Btn>
    : p.state === 'done' ? <Btn kind="pri" onClick={() => go(() => call(`/api/projects/${p.id}/reveal`, 'POST', {}))}><FolderOpen size={14} />Show the file</Btn>
    : <Btn kind="pri" disabled={other} onClick={() => begin()}><Play size={13} fill="currentColor" />{p.error ? 'Try again' : 'Continue'}</Btn>;
  const lefts = { source: [], explore: [['map', 'Screens'], ['site', 'Site map'], ['flows', 'Recipes']], story: [['talk', 'Director'], ['flows', 'Recipes'], ['map', 'Screens']], record: [['scenes', 'Scenes'], ['talk', 'Director']], edit: [['words', 'Script'], ['talk', 'Director'], ['map', 'Screens']], deliver: [['words', 'Script']] }[view], tabs = [...lefts, ['log', 'Log']], binNow = tabs.some(([k]) => k === bin) ? bin : (working || (p.error && view === at)) ? 'log' : tabs[0][0];
  const left = binNow === 'talk' ? <Director p={p} scene={scene} pickScene={toScene} locked={working} /> : binNow === 'log' ? <Diary log={p.log} /> : binNow === 'map' ? (atlas ? <ScreenList p={p} atlas={atlas} sel={screen} pick={(id) => { setScreen(id); setView('explore'); }} /> : <p className="dim pad">Nothing has been explored yet.</p>) : binNow === 'site' ? <SiteMap p={p} /> : binNow === 'flows' ? <Flows p={p} atlas={atlas} /> : binNow === 'words' && film ? <Words p={p} tl={tl} pb={pb} sel={sel} pick={pick} /> : <Takes p={p} sel={scene?.id} pick={(id) => setSel({ kind: 'scene', id })} />;
  const halted = idle && !draft && !gate && p.state !== 'done' && view === at;
  const middle = gate === 'run' && view === 'source' ? <RunGate p={p} /> : gate === 'setup' && view === at ? <SetupGate p={p} /> : gate === 'front' && view === at ? <FrontGate p={p} /> : halted ? <Halt p={p} thinks={thinks} busy={other} />
    : live && view === at ? <Watch key={p.stage} label={VERB[p.stage]} text={note?.text} rec={p.stage === 'shoot'} /> : working && view === at && !(view === 'edit' && film) && !(view === 'deliver') ? <div className="note-c" role="status"><Spinner label={VERB[p.stage]} /><h2>{VERB[p.stage]}</h2><p>{note?.text || p.log.at(-1)?.text}</p></div>
    : view === 'source' ? <Instructions key={p.id} p={p} atlas={atlas} put={put} locked={working} late={!draft} /> : view === 'explore' ? (atlas ? <MapView p={p} atlas={atlas} sel={screen} pick={setScreen} /> : null) : view === 'story' ? (near ? <BoardView p={p} atlas={atlas} scene={scene} step={step} pickStep={setStep} pick={toScene} all={() => setNear(false)} /> : <Overview p={p} atlas={atlas} scene={scene} pick={toScene} open={setNear} change={change} locked={working} ask={thinks ? (text) => { setBin('talk'); return act(p, 'talk', { text }); } : null} />) : view === 'record' ? <Take p={p} scene={scene} /> : film ? <Monitor p={p} tl={tl} pb={pb} /> : null;
  const misfit = film && String(p.scenes.find((s) => s.take)?.take.size) !== String(viewportOf(b)) && b.viewport === 'auto' && p.source.kind !== 'program', [fw, fh] = frameSize(b.aspect, b.size);
  const looks = <><TonePanel b={b} put={put} /><MusicPanel b={b} put={put} id={p.id} idea={p.idea} /><CameraPanel b={b} put={put} /><CaptionsPanel b={b} put={put} /><BackdropPanel b={b} put={put} id={p.id} /><PointerPanel b={b} put={put} /></>;
  const rights = { source: [['app', 'App'], ['format', 'Format'], ['look', 'Look']], explore: [['screen', 'Screen']], story: [...(p.ideas?.list?.length ? [['idea', 'Idea']] : []), ['scene', 'Scene'], ['brief', 'Brief']], record: [['scene', 'Scene']], edit: [['clip', 'Clip'], ['look', 'Look'], ['checks', 'Checks']], deliver: [['out', 'Export'], ['format', 'Format'], ['checks', 'Checks']] }[view], inspNow = rights.some(([k]) => k === insp) ? insp : rights[0][0];
  const right = inspNow === 'app' ? <Source p={p} put={put} locked={!draft} /> : inspNow === 'format' ? <><FormatPanel b={b} put={put} filmed={misfit} /><WindowPanel b={b} put={put} /></> : inspNow === 'look' ? (view === 'source' ? <><Preview brief={b} id={p.id} />{looks}</> : looks) : inspNow === 'idea' ? <Ideas p={p} /> : inspNow === 'brief' ? <Brief p={p} put={put} open={() => setView('source')} /> : inspNow === 'screen' ? (atlas ? <ScreenInfo p={p} atlas={atlas} id={screen} pick={setScreen} /> : <p className="dim">Screens appear here as they are found.</p>)
    : inspNow === 'scene' ? (scene ? <SceneForm key={scene.id} p={p} atlas={atlas} scene={scene} step={step} pickStep={setStep} save={save} locked={working} remove={() => send(p, 'scenes', { scenes: p.scenes.filter((s) => s.id !== scene.id) })} /> : <p className="dim">The scenes appear here.</p>) : inspNow === 'clip' && film ? <ClipInfo p={p} sel={sel} pick={pick} /> : inspNow === 'checks' ? <><Verdict p={p} go={(ms) => { setView('edit'); pb.player?.seek(ms); }} /><Checks p={p} /></> : film ? <Export p={p} tl={tl} size={[fw, fh]} /> : null;
  const cut = film && (view === 'edit' || view === 'deliver'), bottom = cut || ((view === 'story' || view === 'record') && p.scenes.length > 0), side = view !== 'source' || p.log.length > 0;
  return <div className="work" style={{ '--L': side ? `${binNow === 'talk' ? C : L}px` : '0px', '--R': `${R}px`, '--B': bottom ? `${cut ? B : Q}px` : '0px' }}>
    <header className="bar-t"><IconBtn label="All projects" onClick={home}><ChevronLeft size={16} /></IconBtn><Mark size={18} /><Name p={p} />
      <nav aria-label="Workflow"><ol>{PHASES.map(([k, name], i) => { const cur = PHASES.findIndex((x) => x[0] === at), did = i < cur || (p.state === 'done' && (k !== 'deliver' || p.fresh)); return <li key={k}><button type="button" className={`${did ? 'did' : ''} ${k === at && working ? 'run' : ''} ${k === at && gate ? 'ask' : ''}`} aria-current={view === k ? 'page' : undefined} disabled={!has[k]} title={`${name} (${i + 1})`} onClick={() => setView(k)}><i aria-hidden="true">{k === at && working ? <Spinner label="Working" /> : i + 1}</i>{name}</button></li>; })}</ol></nav>
      <div className="acts">{view === 'explore' && idle && p.library && <Btn onClick={() => openFilm(p.library)}><Library size={13} />Open in the library</Btn>}{view === 'story' && idle && p.scenes.length > 0 && <><Btn onClick={add}><Plus size={13} />Scene</Btn><Sure ask="Replace the storyboard?" run={() => act(p, 'go', { from: 'plan' })}><Wand2 size={13} />Rewrite</Sure></>}{cut && <Lost n={mute} />}{next}<UpdateButton /><Theme /><IconBtn label="Delete this video" onClick={() => remove(p)}><Trash2 size={15} /></IconBtn><IconBtn label="Settings" onClick={() => set({ sheet: 'setup' })}><Settings2 size={15} /></IconBtn></div></header>
    {side && <><aside className="pane l" aria-label="Library"><Tabs id="bin" label="Library" value={binNow} onChange={setBin} options={tabs} /><TabPanel id="bin" tab={binNow}>{left}</TabPanel></aside><Edge key={binNow === 'talk' ? 'chat' : 'left'} name={binNow === 'talk' ? 'chat' : 'left'} dir="left" value={binNow === 'talk' ? C : L} onChange={binNow === 'talk' ? setC : setL} min={binNow === 'talk' ? 260 : 200} max={binNow === 'talk' ? 620 : 460} label="Width of the library" /></>}
    <main className="mid" id="main" tabIndex={-1}>{middle}</main>
    <Edge name="right" dir="right" value={R} onChange={setR} min={280} max={520} label="Width of the inspector" /><aside className="pane r" aria-label="Inspector"><Tabs id="in" label="Inspector" value={inspNow} onChange={setInsp} options={rights} /><TabPanel id="in" tab={inspNow}>{right}</TabPanel></aside>
    {bottom && <><Edge key={cut} name={cut ? 'bottom' : 'plan'} dir="bottom" value={cut ? B : Q} onChange={cut ? setB : setQ} min={cut ? 200 : 120} max={420} label="Height of the timeline" /><Timeline key={cut ? 'cut' : 'plan'} p={p} tl={cut ? tl : null} pb={pb} sel={cut ? sel : { kind: 'scene', id: scene?.id }} pick={pick} onOrder={working ? null : order} atlas={atlas} rewind={working ? null : rewind} /></>}
    <footer className="bar-b" role="status"><span className={`dot ${working ? 'run' : gate ? 'ask' : p.error ? 'bad' : p.state === 'done' && p.fresh ? 'ok' : ''}`} />{working ? <><b>{VERB[p.stage]}</b><span className="st">{note?.text || ''}</span><span className="bar"><i style={note?.part != null ? { width: `${note.part * 100}%` } : undefined} className={note?.part == null ? 'any' : ''} /></span></> : <b>{draft ? 'New video' : gate === 'plan' ? 'The storyboard is ready to look at' : gate === 'cut' ? 'The cut is ready to look at' : gate ? 'Waiting for you' : p.error ? 'Needs a look' : p.state === 'done' ? (p.fresh ? 'Rendered' : 'Not rendered yet') : other ? 'Waiting for another video' : STAGES.find(([k]) => k === p.stage)?.[1]}</b>}
      <span className="sp" />{p.atlas && <span>{p.atlas.screens} {p.atlas.screens === 1 ? 'screen' : 'screens'} mapped</span>}<span>{KIND[p.source.kind]}</span><span>{PRESETS[b.preset]?.name}, {fw}×{fh}, {b.fps} fps</span>{tl && <span>{clock(tl.dur)}</span>}</footer>
  </div>;
}
// The name of the video. A click makes it a field.
function Name({ p }) {
  const [on, setOn] = useState(false), box = useRef(null); useEffect(() => { if (on) box.current?.querySelector('input')?.select(); }, [on]);
  return on ? <span className="name" ref={box} onBlur={() => setOn(false)}><Line as="input" aria-label="Name of the video" maxLength={60} value={p.name} save={(name) => send(p, 'name', { name })} /></span> : <h1><button type="button" title={`${p.name}. Click to rename.`} onClick={() => setOn(true)}>{p.name}</button></h1>;
}
export function Diary({ log }) {
  const box = useRef(null); useEffect(() => { const el = box.current?.closest('.tabpanel'); if (el) el.scrollTop = el.scrollHeight; }, [log.length]);
  return <ol className="diary" ref={box} role="log" aria-label="What happened so far">{log.map((l, i) => <li key={`${l.at}${i}`} className={l.kind}>{l.text}</li>)}{!log.length && <li>Nothing yet.</li>}</ol>;
}
// What the app is used for, as the studio learned it, and what it learned about working with it.
export const Flows = ({ p, atlas }) => (p.know ? <div className="flows"><p>{p.know.summary}</p>{p.know.flows.map((f) => <details key={f.name}><summary><ListTree size={13} aria-hidden="true" />{f.name}{f.filmed && <i title="Worked in a video">filmed</i>}</summary><ol>{f.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>{f.result && <small>{f.result}</small>}</details>)}{atlas?.lessons.length > 0 && <><h4>Learned while recording</h4><ul className="lessons">{atlas.lessons.slice(-8).map((l) => <li key={l}>{l}</li>)}</ul></>}</div> : <p className="dim">What the app is used for appears here once it has been explored.</p>);
// The site map in words. Every video adds to it.
export function SiteMap({ p }) {
  const [text, setText] = useState(null); useEffect(() => { let on = true; call(`/api/projects/${p.id}/sitemap`).then((r) => on && setText(r.text), () => {}); return () => { on = false; }; }, [p.id, p.updated]); if (text === '') return <p className="dim">The site map appears here once the app has been indexed.</p>;
  const bold = (t) => t.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
  return <div className="sitemap">{text != null && <Btn size="sm" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Site map copied'), () => toast('Copying is blocked here.', 'bad'))}><Copy size={13} />Copy</Btn>}{(text || '').split('\n').map((l, i) => { const deep = /^ */.exec(l)[0].length / 2, t = l.trim(); return !t || /^# /.test(t) ? null : /^## /.test(t) ? <h4 key={i}>{t.slice(3)}</h4> : <p key={i} className={/^- /.test(t) ? '' : 'sub'} style={{ paddingLeft: Math.min(deep, 6) * 11 }}>{bold(t.replace(/^- /, ''))}</p>; })}</div>;
}
const Takes = ({ p, sel, pick }) => <ul className="takes">{p.scenes.map((s, i) => <li key={s.id}><button type="button" className={sel === s.id ? 'on' : ''} aria-pressed={sel === s.id} onClick={() => pick(s.id)}><span className={`dot ${s.stuck ? 'warn' : s.take && !s.stale ? 'ok' : ''}`} /><span><b>{i + 1}. {s.title}</b><small>{s.stuck || (s.stale ? 'Changed, to be recorded again' : s.take ? `${s.take.steps.filter((k) => k.keep).length} actions, ${clock(s.take.frames.at(-1))}` : 'Not recorded yet')}</small></span></button></li>)}</ul>;
function Take({ p, scene }) {
  if (!scene?.take) return <div className="note-c"><Clapperboard size={22} aria-hidden="true" /><h2>{scene?.title}</h2><p>Not recorded yet.</p></div>;
  return <div className="screen" style={{ '--a': scene.take.size[0] / scene.take.size[1] }}><img src={`/media/${p.id}/take/${scene.take.id}/${scene.take.frames.length - 1}.jpg?v=1`} alt={`How ${scene.title} ends`} /></div>;
}
// Beside the instructions: what the app is, and what helps the studio understand it.
function Source({ p, put, locked }) {
  const b = p.brief, code = p.source.kind === 'repo' || p.source.kind === 'folder', prog = p.source.kind === 'program', text = (k, label, hint, eg, rows = 1) => <Field label={label} hint={hint}>{(id, h) => <Saved id={id} aria-describedby={h} rows={rows} placeholder={eg} value={b[k]} save={(v) => put({ [k]: v })} />}</Field>;
  return <fieldset className="about" disabled={locked}><p className="chips"><Chip>{KIND[p.source.kind]}</Chip></p><p className="path" title={p.source.value}>{p.source.value}</p>
    {text('context', 'About the app', 'Optional. What it is for, in your own words.', 'A planning board for small teams', 3)}{text('docs', 'Documentation', 'Optional. Up to four links, read before anything is planned.', 'https://docs.your-app.com', 2)}{text('signin', 'Demo sign-in', 'The AI reads this and types it. Use a demo account.', 'demo@example.com / demo1234')}
    <Switch on={b.setup} onChange={(v) => put({ setup: v })} note="It opens for you first, to sign in or load data. What you type into password fields is never saved.">Let me set up the app first</Switch><Switch on={b.ask} onChange={(v) => put({ ask: v })} note={`Stops at ${code ? 'the commands, ' : ''}the storyboard and the cut. Off, it goes all the way by itself.`}>Stop for my review</Switch><VmSwitch on={b.vm} onChange={(v) => put({ vm: v })} />{prog && !b.vm && <Switch on={b.own} onChange={(v) => put({ own: v })} note="Off, programs built on Chromium start with a fresh profile, so nothing of yours is in the film.">Use my own profile and data</Switch>}</fieldset>;
}
// Keeps the text while it is typed and saves it on leaving.
export function Saved({ value, save, ...p }) { const [v, setV] = useState(value); useEffect(() => setV(value), [value]); return <Area {...p} value={v} onChange={setV} onBlur={() => v !== value && save(v)} />; }
const Brief = ({ p, put, open }) => <><Group title="Instructions" note="What the storyboard is written from"><p className="told">{p.brief.story || 'Nothing was written, so the AI decides what to show.'}</p>{p.brief.outline.length > 0 && <ol className="told">{p.brief.outline.map((s, i) => <li key={i}>{s.text || s.page?.name || 'A picture'}</li>)}</ol>}<Btn onClick={open}><PenLine size={13} />Open the instructions</Btn></Group><Group title="Aim"><FormatLength b={p.brief} put={put} /></Group></>;
const FormatLength = ({ b, put }) => <Field label="Length in seconds" hint="Something to aim for. A little over or under is fine.">{(id, hint) => <input id={id} aria-describedby={hint} className="inp" type="number" min={10} max={600} step={5} defaultValue={b.length} onBlur={(e) => +e.target.value !== b.length && put({ length: +e.target.value })} />}</Field>;
