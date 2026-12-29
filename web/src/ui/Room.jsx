// The production page: where the video is on its way from an address to a first cut, what the hidden browser sees, the
// questions the studio has for the person, and a log of what happened.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Check, CircleAlert, CornerDownLeft, Delete, Home as HomeIcon, Keyboard, ListChecks, Lock, MonitorPlay, Play, Plus, RotateCcw, RotateCw, Settings2, Square, Terminal, Trash2 } from 'lucide-react';
import { PRESETS, STAGES } from '../../../shared/options.js';
import { call, go, set, take, useStore } from '../lib/api.js';
import { Area, Btn, Chip, Empty, Field, IconBtn, Notice, Spinner } from './kit.jsx';

const act = (p, path, body) => go(async () => take(await call(`/api/projects/${p.id}/${path}`, 'POST', body || {})));
const LIVE = ['start', 'learn', 'plan', 'shoot'];
const VERB = { read: 'Reading the code', start: 'Starting the app', learn: 'Learning how the app works', plan: 'Planning the scenes', shoot: 'Filming', write: 'Writing the script', voice: 'Recording the narrator', check: 'Checking the cut', render: 'Rendering the video' };
const GATE = { run: 'Approve the commands', setup: 'Set up the app', plan: 'Review the plan' };

export default function Room({ p, thinks }) {
  const note = useStore((s) => s.note), busy = useStore((s) => s.busy), at = STAGES.findIndex(([k]) => k === p.stage), on = p.state === 'working', gate = p.state === 'ask' && p.ask?.what;
  const state = on ? ['live', VERB[p.stage]] : gate ? ['warn', GATE[gate]] : p.error ? ['bad', 'Needs a look'] : p.state === 'new' ? ['', 'Queued'] : ['', 'Paused'];
  return <div className="page room">
    <header className="page-h"><div><h1>{p.name}</h1><p className="chips"><Chip kind={state[0]}>{on && <Spinner />}{state[1]}</Chip><Chip>{PRESETS[p.brief.preset]?.name}</Chip><Chip>{p.brief.aspect}</Chip></p></div>{on && <Btn onClick={() => act(p, 'stop')}><Square size={14} />Stop</Btn>}</header>
    <nav aria-label="Progress"><ol className="stages" style={{ '--n': STAGES.length }}>{STAGES.map(([k, name], i) => { const did = i < at || p.state === 'done'; return <li key={k} className={did ? 'did' : i === at ? `at ${p.state}` : ''} aria-current={i === at ? 'step' : undefined}><span className="stages-d" aria-hidden="true">{did ? <Check size={12} /> : i + 1}</span><b>{name}</b><span className="sr">{did ? ', done' : i === at ? ', current step' : ''}</span></li>; })}</ol>
      <p className="stages-m">Step {Math.min(at + 1, STAGES.length)} of {STAGES.length}: <b>{STAGES[at]?.[1]}</b></p>
      {on && <div className="bar" role="progressbar" aria-label={VERB[p.stage]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={note?.part != null ? Math.round(note.part * 100) : undefined}><i style={note?.part != null ? { width: `${note.part * 100}%` } : undefined} className={note?.part == null ? 'any' : ''} /></div>}
    </nav>
    <div className="room-b">
      <section className="stage" aria-label="Now">{gate === 'run' ? <RunGate p={p} /> : gate === 'setup' ? <SetupGate p={p} /> : gate === 'plan' ? <PlanGate p={p} /> : on ? <Now p={p} note={note} /> : <Halt p={p} thinks={thinks} busy={busy && busy !== p.id} />}</section>
      <aside className="log" aria-label="Activity"><h2>Activity</h2><Diary log={p.log} /></aside>
    </div>
  </div>;
}
// What is happening now: the hidden browser when there is something to see, otherwise what the studio is doing.
function Now({ p, note }) {
  const live = LIVE.includes(p.stage), [seen, setSeen] = useState(false), last = p.log.findLast((l) => l.kind === 'scene' || l.kind === 'do');
  return <div className="now">
    <div className="now-s" style={{ '--a': seen || 16 / 9 }}>
      {live && <Live onSeen={setSeen} />}
      {!(live && seen) && <div className="now-w">{p.stage === 'render' && p.scenes.length > 0 ? <><img src={`/media/${p.id}/cover`} alt="" /><b>{Math.round((note?.part || 0) * 100)}%</b></> : <Spinner label={VERB[p.stage]} />}</div>}
      {live && seen && p.stage === 'shoot' && <span className="rec"><i aria-hidden="true" />Filming</span>}
    </div>
    <p className="now-t" aria-live="polite"><b>{VERB[p.stage]}</b><span>{note?.text || (p.stage === 'shoot' && last?.text) || ''}</span></p>
  </div>;
}
// The hidden screen, one picture after the other, each asked for once the last one is up. onSeen gets the picture's shape.
function Live({ onSeen, ...rest }) {
  const cv = useRef(null), [on, setOn] = useState(false);
  useEffect(() => {
    const stop = new AbortController(); let after = 0;
    (async () => { while (!stop.signal.aborted) try { const r = await fetch(`/live?after=${after}`, { signal: stop.signal }); if (r.status !== 200) { await new Promise((ok) => setTimeout(ok, r.ok ? 50 : 1500)); continue; } after = r.headers.get('x-seq'); const b = await createImageBitmap(await r.blob()); if (stop.signal.aborted) return; const c = cv.current; if (c.width !== b.width || c.height !== b.height) { c.width = b.width; c.height = b.height; } c.getContext('2d').drawImage(b, 0, 0); onSeen(b.width / b.height); setOn(true); b.close(); } catch { if (!stop.signal.aborted) await new Promise((ok) => setTimeout(ok, 1500)); } })();
    return () => stop.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={cv} className={`live ${on ? 'on' : ''}`} {...rest} />;
}
function Halt({ p, thinks, busy }) {
  const e = p.error, fix = e?.code === 'no_voice' ? 'Set up the narrator' : (!thinks || e?.code === 'no_brain') ? 'Connect an AI' : '';
  return <Empty icon={e ? <CircleAlert size={28} /> : <MonitorPlay size={28} />} title={e ? 'This needs a look' : busy ? 'Next in line' : p.state === 'new' ? 'Ready to start' : 'Paused'} action={<div className="acts">{fix && <Btn kind="pri" onClick={() => set({ sheet: 'setup' })}><Settings2 size={16} />{fix}</Btn>}<Btn kind={fix ? '' : 'pri'} disabled={busy} onClick={() => act(p, 'go')}>{e ? <><RotateCcw size={16} />Try again</> : <><Play size={16} />{p.state === 'new' ? 'Start' : 'Continue'}</>}</Btn>{e && p.stage === 'start' && p.app?.run && <Btn onClick={() => take({ ...p, state: 'ask', ask: { what: 'run', again: true } })}><Terminal size={16} />Change the commands</Btn>}</div>}>
    {e ? <span role="alert">{e.text}</span> : busy ? 'Another video is being made. This one starts when it is done.' : p.state === 'new' ? 'Nothing has been run yet.' : `Stopped at "${STAGES.find(([k]) => k === p.stage)?.[1]}". Nothing is lost: it picks up where it stopped.`}
    {e?.tail && <pre tabIndex={0} aria-label="Last lines of output">{e.tail}</pre>}
  </Empty>;
}

// ---------- The studio asks: may these commands run? ----------
function RunGate({ p }) {
  const [r, setR] = useState(p.app.run), [busy, setBusy] = useState(false), env = Object.entries(r.env || {});
  const f = (k, label, hint) => <Field label={label} className="mono">{(id) => <input id={id} className="inp" spellCheck={false} autoCapitalize="none" value={r[k] ?? ''} placeholder={hint} onChange={(e) => setR({ ...r, [k]: e.target.value })} />}</Field>;
  return <form className="gate" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const { envText, ...run } = r; await act(p, 'go', { from: 'start', run }); setBusy(false); }}>
    <header><Terminal size={20} aria-hidden="true" /><div><h2>{p.ask.again ? 'Try it this way?' : 'Run these commands on this computer?'}</h2><p>{p.ask.again ? p.app.why : 'They come from the project itself and run in a copy of it. Only run code you trust.'}</p></div></header>
    {p.app.missing && <Notice kind="warn">{p.app.missing}</Notice>}
    <div className="cmds">{f('install', 'Install', 'Nothing to install')}{f('build', 'Build', 'No build step')}{f('start', 'Start', 'npm start')}<Field label="Port" className="mono short">{(id) => <input id={id} className="inp" inputMode="numeric" value={r.port || ''} onChange={(e) => setR({ ...r, port: +e.target.value.replace(/\D/g, '') })} />}</Field></div>
    <Field label="Environment variables" hint="NAME=value, one per line. They are kept with this project on this computer." className="mono">{(id, hint) => <Area id={id} aria-describedby={hint} rows={2} value={env.length || r.envText != null ? r.envText ?? env.map(([k, v]) => `${k}=${v}`).join('\n') : ''} placeholder="NAME=value" spellCheck={false} onChange={(t) => setR({ ...r, envText: t, env: Object.fromEntries(t.split('\n').map((l) => l.match(/^\s*(\w+)\s*=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()])) })} />}</Field>
    <footer className="acts"><Btn kind="pri" type="submit" busy={busy} disabled={!r.start?.trim()}><Play size={16} />Run it</Btn><Btn onClick={() => act(p, 'stop')}>Not now</Btn></footer>
  </form>;
}

// ---------- The person goes first: the app, live, under their own hands ----------
const NAMED = new Set(['Enter', 'Tab', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'F5']);
function SetupGate({ p }) {
  const box = useRef(null), [seen, setSeen] = useState(0), [text, setText] = useState(''), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [held, setHeld] = useState(false), view = p.ask.view || [1440, 810];
  // Everything goes to the app in the order it happened. Of many pointer moves only the last one matters.
  const line = useRef(Promise.resolve()), move = useRef(null);
  const send = (e) => { line.current = line.current.then(() => post(e)).catch(() => {}); return line.current; };
  const at = (e) => { const r = e.currentTarget.getBoundingClientRect(); return { x: Math.round(((e.clientX - r.left) / r.width) * view[0]), y: Math.round(((e.clientY - r.top) / r.height) * view[1]) }; };
  const post = (e) => call(`/api/projects/${p.id}/hand`, 'POST', e);
  const moved = (m) => { const first = !move.current; move.current = m; if (first) line.current = line.current.then(() => { const x = move.current; move.current = null; return x && post(x); }).catch(() => {}); };
  // A finger scrolls the app when it drags and clicks when it taps. A mouse does what a mouse does.
  const touch = useRef(null);
  const down = (e) => { e.currentTarget.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId); if (e.pointerType === 'touch') touch.current = { ...at(e), cx: e.clientX, cy: e.clientY, far: false }; else send({ type: 'down', ...at(e) }); };
  const drag = (e) => { const t = touch.current; if (e.pointerType !== 'touch') return moved({ type: 'move', ...at(e) }); if (!t) return; const dx = t.cx - e.clientX, dy = t.cy - e.clientY; if (!t.far && Math.hypot(dx, dy) < 8) return; t.far = true; t.cx = e.clientX; t.cy = e.clientY; send({ type: 'move', x: t.x, y: t.y }); send({ type: 'wheel', dx: dx * 2, dy: dy * 2 }); };
  const up = (e) => { const t = touch.current; touch.current = null; if (e.pointerType !== 'touch') return send({ type: 'up' }); if (t && !t.far) { send({ type: 'down', x: t.x, y: t.y }); send({ type: 'up' }); } };
  const key = (e) => {
    if (e.key === 'Escape') { e.currentTarget.blur(); box.current?.querySelector('.hands-t button')?.focus(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return; // the paste event brings the text
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.metaKey && 'Meta', e.shiftKey && e.key.length > 1 && 'Shift'].filter(Boolean), name = e.key === ' ' ? 'Space' : e.key;
    if (e.key.length !== 1 && !NAMED.has(e.key)) return; e.preventDefault(); send({ type: 'key', key: [...mods, name].join('+') });
  };
  useEffect(() => { const c = box.current?.querySelector('canvas'); if (!c) return; const wheel = (e) => { e.preventDefault(); send({ type: 'wheel', dx: e.deltaX, dy: e.deltaY }); }; c.addEventListener('wheel', wheel, { passive: false }); return () => c.removeEventListener('wheel', wheel); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const type = async (e) => { e.preventDefault(); if (!text) return; const t = text; setText(''); await send({ type: 'text', text: t }); };
  const done = async () => { setBusy(true); await line.current; if (p.ask.scene) await act(p, `scene/${p.ask.scene}/again`, { note: p.ask.note || '', ready: true }); else await act(p, 'go', { ready: true }); setBusy(false); };
  return <div className="gate hands" ref={box}>
    <header><Lock size={20} aria-hidden="true" /><div><h2>Set up the app, then continue</h2><p>This is the app, live. Sign in, enter API keys, load your data. Nothing is being filmed. What you type into key and password fields is never saved or logged, and it is blurred if it shows up in the video.</p></div></header>
    <div className="hands-t" role="toolbar" aria-label="App window"><Btn size="sm" onClick={() => send({ type: 'back' })}><ArrowLeft size={15} />Back</Btn><Btn size="sm" onClick={() => send({ type: 'reload' })}><RotateCw size={15} />Reload</Btn><Btn size="sm" onClick={() => send({ type: 'home' })}><HomeIcon size={15} />Start page</Btn><span className="sp" /><small>{held ? 'Typing goes to the app. Esc returns to the studio.' : 'Click the app to use it'}</small></div>
    <div className="now-s" style={{ '--a': seen || view[0] / view[1] }}>
      <Live onSeen={setSeen} tabIndex={0} role="application" aria-label="The app. Keys you press here go to the app. Press Escape to leave it." onFocus={() => setHeld(true)} onBlur={() => setHeld(false)} onKeyDown={key} onPaste={(e) => { e.preventDefault(); const t = e.clipboardData.getData('text'); if (t) send({ type: 'text', text: t }); }}
        onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      {!seen && <div className="now-w"><Spinner label="Opening the app" /></div>}
    </div>
    <form className="hands-k" onSubmit={type}>
      <Field label="Type into the app" hint="Goes to the field that has the cursor in the app. Handy on a phone, for pasting, or without a mouse.">{(id, hint) => <div className="with-btn"><input id={id} aria-describedby={hint} className="inp" type={show ? 'text' : 'password'} autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} /><Btn type="submit" disabled={!text}><Keyboard size={16} />Send</Btn></div>}</Field>
      <div className="acts"><label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show what I type</label><span className="sp" /><Btn size="sm" onClick={() => send({ type: 'key', key: 'Tab' })}>Tab</Btn><Btn size="sm" onClick={() => send({ type: 'key', key: 'Enter' })}><CornerDownLeft size={14} />Enter</Btn><IconBtn label="Backspace" onClick={() => send({ type: 'key', key: 'Backspace' })}><Delete size={16} /></IconBtn></div>
    </form>
    <footer className="acts"><Btn kind="pri" busy={busy} onClick={done}><Check size={16} />{p.ask.scene ? 'Done, film the scene' : 'Done, carry on'}</Btn><Btn onClick={() => act(p, 'stop')}>Cancel</Btn></footer>
  </div>;
}

// ---------- The studio asks: is this the video you meant? ----------
function PlanGate({ p }) {
  const [list, setList] = useState(p.scenes), [busy, setBusy] = useState(''), [said, setSaid] = useState(''), box = useRef(null), k = p.know, steps = p.brief.outline || [];
  const put = (i, x) => setList(list.map((s, n) => (n === i ? { ...s, ...x } : s)));
  const move = (i, d) => { const n = [...list], [s] = n.splice(i, 1); n.splice(i + d, 0, s); setList(n); setSaid(`Scene ${i + 1} is now scene ${i + d + 1}`); requestAnimationFrame(() => box.current?.querySelectorAll('.scenes > li')[i + d]?.querySelector(d < 0 ? '[data-up]' : '[data-down]')?.focus()); };
  const add = () => { setList([...list, { id: `new${Date.now()}`, title: 'New scene', goal: '' }]); requestAnimationFrame(() => box.current?.querySelector('.scenes > li:last-child textarea')?.focus()); };
  const missing = steps.map((_, i) => i + 1).filter((n) => !list.some((s) => s.covers?.includes(n)));
  return <div className="gate plan" ref={box}>
    <header><ListChecks size={20} aria-hidden="true" /><div><h2>Review the plan</h2><p>Nothing has been filmed yet. Change a scene, reorder them, add your own or drop one. The goal is what the AI will do on screen.</p></div></header>
    {k?.summary && <details className="know" open><summary><BookOpen size={16} aria-hidden="true" /><b>What the studio learned about {p.name}</b></summary>
      <p>{k.summary}</p>
      {k.flows.length > 0 && <ul>{k.flows.map((f) => <li key={f.name}><b>{f.name}</b><span>{f.steps.join(' → ')}</span></li>)}</ul>}
      {(k.sources?.length > 0 || k.missed?.length > 0) && <p className="src">{k.sources.map((s) => <Chip key={s.url} kind="ok">{s.title || s.url}</Chip>)}{k.missed.map((s) => <Chip key={s.url} kind="bad">Could not read {s.url}</Chip>)}</p>}
    </details>}
    <ol className="scenes">{list.map((s, i) => <li key={s.id}>
      <span className="num" aria-hidden="true">{i + 1}</span>
      <div className="scenes-t">
        <input className="inp ti" aria-label={`Title of scene ${i + 1}`} value={s.title} onChange={(e) => put(i, { title: e.target.value })} />
        <Area aria-label={`What happens in scene ${i + 1}`} placeholder="What should happen on screen" value={s.goal} onChange={(v) => put(i, { goal: v })} />
        {(s.why || s.covers?.length > 0) && <p className="scenes-w">{s.covers?.map((n) => <Chip key={n} kind="ok">Outline step {n}</Chip>)}{s.why}</p>}
      </div>
      <span className="tools"><IconBtn label={`Move scene ${i + 1} up`} data-up disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconBtn><IconBtn label={`Move scene ${i + 1} down`} data-down disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconBtn><IconBtn label={`Remove scene ${i + 1}, ${s.title}`} disabled={list.length < 2} onClick={() => { setList(list.filter((_, n) => n !== i)); setSaid(`Scene ${i + 1} removed`); }}><Trash2 size={16} /></IconBtn></span>
    </li>)}</ol>
    <span className="sr" role="status">{said}</span>
    {missing.length > 0 && <Notice kind="info">{missing.length === 1 ? `Step ${missing[0]} of your outline is` : `Steps ${missing.join(', ')} of your outline are`} not in a scene of its own. The outline is a guide, so the AI may have merged or left out what the app could not show. Add a scene if you want it in.</Notice>}
    <footer className="acts"><Btn kind="pri" busy={busy === 'go'} disabled={!!busy || list.some((s) => !s.goal.trim())} onClick={async () => { setBusy('go'); await act(p, 'go', { from: 'shoot', scenes: list }); setBusy(''); }}><Play size={16} />Film {list.length} {list.length === 1 ? 'scene' : 'scenes'}</Btn><Btn onClick={add}><Plus size={16} />Add a scene</Btn><Btn busy={busy === 'plan'} disabled={!!busy} onClick={async () => { setBusy('plan'); await act(p, 'go', { from: 'plan' }); setBusy(''); }}><RotateCcw size={15} />Plan again</Btn></footer>
  </div>;
}
function Diary({ log }) {
  const box = useRef(null); useEffect(() => { const el = box.current; if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 240) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }, [log.length]);
  useLayoutEffect(() => { box.current.scrollTop = box.current.scrollHeight; }, []);
  return <div className="diary" ref={box} role="log" aria-label="What happened so far" tabIndex={0}>{log.length ? <ol>{log.map((l, i) => <li key={`${l.at}${i}`} className={l.kind}>{l.text}</li>)}</ol> : <p className="dim">Nothing yet.</p>}</div>;
}
