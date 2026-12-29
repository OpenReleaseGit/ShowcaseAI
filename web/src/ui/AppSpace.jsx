// An app in the library: its index on the map, the recipes that are known, the videos that were made of it, and the few
// things a person can say about it. It is indexed here, checked again when the app has changed, and filmed from here.
import { useEffect, useState } from 'react';
import { ChevronLeft, Compass, FastForward, Film, Play, Plus, RefreshCw, Settings2, Square, Trash2 } from 'lucide-react';
import { ago, call, canThink, clock, go, home, openFilm, set, useStore } from '../lib/api.js';
import { FrontGate, Halt, RunGate, SetupGate, Watch, act, put as send } from './Gates.jsx';
import { newVideo } from './Home.jsx';
import { Btn, Chip, Field, IconBtn, Mark, Spinner, Sure, Switch, TabPanel, Tabs } from './kit.jsx';
import { MapView, ScreenInfo, ScreenList } from './Map.jsx';
import { UpdateButton } from './Update.jsx';
import { VmSwitch } from './Vm.jsx';
import { Diary, Edge, Flows, KIND, Saved, Theme, VERB, pane } from './Workspace.jsx';

const some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export default function AppSpace({ p }) {
  const thinks = canThink(useStore((s) => s.account)), busy = useStore((s) => s.busy), note = useStore((s) => s.note), mapped = useStore((s) => s.mapped), working = p.state === 'working', gate = p.state === 'ask' ? p.ask?.what : '', other = busy && busy !== p.id, a = p.atlas;
  const [atlas, setAtlas] = useState(null), [sel, setSel] = useState(null), [bin, setBin] = useState(''), [insp, setInsp] = useState(''), [L, setL] = useState(() => pane('left', 268)), [R, setR] = useState(() => pane('right', 336)), [live, setLive] = useState(true);
  useEffect(() => { let on = true; call(`/api/projects/${p.id}/atlas`).then((x) => on && setAtlas(x.screens.length ? x : null), () => {}); return () => { on = false; }; }, [p.id, p.state, a?.at, mapped]);
  const index = (body = {}) => (thinks ? act(p, 'go', { from: 'read', ...body }) : set({ sheet: 'setup' })), pick = (id) => { setSel(id); setInsp('screen'); setLive(false); };
  const tabs = [['map', 'Screens'], ['flows', 'Recipes'], ['videos', 'Videos'], ['log', 'Log']], tab = bin || (working && !atlas ? 'log' : 'map'), side = insp || (atlas ? 'screen' : 'about');
  const halted = !working && !gate && ['failed', 'stopped', 'new'].includes(p.state) && !atlas, watching = working && /^(start|explore)$/.test(p.stage) && (live || !atlas);
  const middle = gate === 'run' ? <RunGate p={p} /> : gate === 'setup' ? <SetupGate p={p} /> : gate === 'front' ? <FrontGate p={p} /> : halted ? <Halt p={p} thinks={thinks} busy={other} /> : watching ? <Watch key={p.stage} label={VERB[p.stage]} text={note?.text} />
    : atlas ? <MapView p={p} atlas={atlas} sel={sel} pick={pick} /> : working ? <div className="note-c" role="status"><Spinner label={VERB[p.stage]} /><h2>{VERB[p.stage]}</h2><p>{note?.text || p.log.at(-1)?.text}</p></div>
    : <div className="note-c"><Compass size={22} aria-hidden="true" /><h2>{p.name} is in the library</h2><p>It is started and indexed once: every page, button and task. Every video of it is made from that.</p><div className="acts"><Btn kind="pri" disabled={other} onClick={() => index()}>{thinks ? 'Index the app' : 'Connect an AI'}</Btn></div></div>;
  const n = p.news, news = n && [n.changed.length && `${n.changed.length} changed`, n.added.length && `${n.added.length} new`, n.gone.length && `${n.gone.length} gone`].filter(Boolean).join(', '), part = a && !a.full && !working;
  return <div className="work app" style={{ '--L': `${L}px`, '--R': `${R}px`, '--B': '0px' }}>
    <header className="bar-t"><IconBtn label="Library" onClick={home}><ChevronLeft size={16} /></IconBtn><Mark size={18} /><h1 title={p.name}>{p.name}</h1><span className="tag">{p.app?.tagline || KIND[p.source.kind]}</span>
      <div className="acts">{working ? <>{p.stage === 'explore' && atlas && <><Btn onClick={() => setLive(!live)}>{live ? 'Show the map' : 'Show the app'}</Btn><Btn title="Stops exploring here. It goes on from this point the next time." onClick={() => go(() => call(`/api/projects/${p.id}/enough`, 'POST', {}))}><FastForward size={13} />That is enough</Btn></>}<Btn onClick={() => act(p, 'stop')}><Square size={12} fill="currentColor" />Stop</Btn></>
        : atlas && !gate && <>{part ? <Btn disabled={other} onClick={() => index()}><Play size={13} />Go on indexing</Btn> : <Btn disabled={other} title="Opens the app, looks at every known screen, and explores only what is new or different" onClick={() => index()}><RefreshCw size={13} />Check for changes</Btn>}<Btn kind="pri" onClick={() => newVideo(p)}><Plus size={14} />New video</Btn></>}<UpdateButton /><Theme /><IconBtn label="Settings" onClick={() => set({ sheet: 'setup' })}><Settings2 size={15} /></IconBtn></div></header>
    <aside className="pane l" aria-label="What is known"><Tabs id="bin" label="What is known" value={tab} onChange={setBin} options={tabs} /><TabPanel id="bin" tab={tab}>{tab === 'log' ? <Diary log={p.log} /> : tab === 'flows' ? <Flows p={p} atlas={atlas} /> : tab === 'videos' ? <Videos p={p} /> : atlas ? <ScreenList p={p} atlas={atlas} sel={sel} pick={pick} /> : <p className="dim pad">Nothing has been indexed yet.</p>}</TabPanel></aside><Edge name="left" dir="left" value={L} onChange={setL} min={200} max={460} label="Width of the list" />
    <main className="mid" id="main" tabIndex={-1}>{middle}</main>
    <Edge name="right" dir="right" value={R} onChange={setR} min={280} max={520} label="Width of the inspector" /><aside className="pane r" aria-label="Inspector"><Tabs id="in" label="Inspector" value={side} onChange={setInsp} options={[['screen', 'Screen'], ['about', 'App']]} /><TabPanel id="in" tab={side}>{side === 'about' ? <About p={p} working={working} atlas={atlas} other={other} index={index} /> : atlas ? <ScreenInfo p={p} atlas={atlas} id={sel} pick={pick} /> : <p className="dim">Screens appear here as they are found.</p>}</TabPanel></aside>
    <footer className="bar-b" role="status"><span className={`dot ${working ? 'run' : gate ? 'ask' : p.error ? 'bad' : a?.full ? 'ok' : ''}`} />{working ? <><b>{VERB[p.stage]}</b><span className="st">{note?.text || ''}</span><span className="bar"><i style={note?.part != null ? { width: `${note.part * 100}%` } : undefined} className={note?.part == null ? 'any' : ''} /></span></> : <b>{gate ? 'Waiting for you' : p.error ? p.error.text : part ? `Partly indexed, ${some(a.left, 'control')} to go` : a ? 'Indexed' : 'Not indexed yet'}</b>}{!working && news && <span>Last check: {news}</span>}
      <span className="sp" />{a && <span>{some(a.screens, 'screen')}, {some(a.controls, 'control')}, {some(a.ways, 'way')}</span>}{p.indexed && <span>{ago(p.indexed)}</span>}<span>{KIND[p.source.kind]}</span></footer>
  </div>;
}
const SAYS = { working: 'Working', ask: 'Needs you', failed: 'Needs a look', stopped: 'Paused', new: 'Queued', draft: 'Not started', done: 'Ready to render' };
const Videos = ({ p }) => (p.videos?.length ? <ul className="shots">{p.videos.map((v) => <li key={v.id}><button type="button" onClick={() => openFilm(v.id)}>{v.cover ? <img src={`/media/${v.id}/cover?t=${v.updated}`} alt="" loading="lazy" /> : <span className="no-c"><Film size={16} aria-hidden="true" /></span>}<span><b>{v.brief.intent === 'feature' ? 'Feature demo' : 'Full demo'}</b><small>{v.film ? clock(v.film.dur) : SAYS[v.state]}, {ago(v.updated)}</small></span></button></li>)}</ul> : <p className="dim pad">No videos of it yet.</p>);
// What a person can say about the app. It counts for every video of it.
function About({ p, working, atlas, other, index }) {
  const b = p.brief, put = (x) => send(p, 'brief', x), prog = p.source.kind === 'program', text = (k, label, hint, eg, rows = 1) => <Field label={label} hint={hint}>{(id, h) => <Saved id={id} aria-describedby={h} rows={rows} placeholder={eg} value={b[k]} save={(v) => put({ [k]: v })} />}</Field>;
  return <fieldset className="about" disabled={working}><p className="chips"><Chip>{KIND[p.source.kind]}</Chip></p><p className="path">{p.source.value}</p>{p.app?.what && <p>{p.app.what}</p>}
    {text('context', 'About the app', 'Optional. What it is for, in your own words.', 'A planning board for small teams', 2)}{text('docs', 'Documentation', 'Optional. Up to four links, read at the next check.', 'https://docs.your-app.com', 2)}{text('signin', 'Demo sign-in', 'The AI reads this and types it. Use a demo account.', 'demo@example.com / demo1234')}
    <Switch on={b.setup} onChange={(v) => put({ setup: v })} note="It opens for you first, each time, to sign in or load data.">Let me set up the app first</Switch><VmSwitch on={b.vm} onChange={(v) => put({ vm: v })} />{prog && !b.vm && <Switch on={b.own} onChange={(v) => put({ own: v })} note="Off, programs built on Chromium start with a fresh profile.">Use my own profile and data</Switch>}
    <div className="acts">{atlas && <Sure ask="Index it from scratch?" disabled={other} run={() => index({ remap: true })}><RefreshCw size={13} />Index from scratch</Sure>}<Sure ask="Remove it? Its videos stay." run={() => go(async () => { await call(`/api/projects/${p.id}`, 'DELETE'); home(); })}><Trash2 size={13} />Remove from the library</Sure></div></fieldset>;
}
