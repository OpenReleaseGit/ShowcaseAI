// The moments the studio needs the person: may these commands run, set the app up, may the hidden desktop come to the
// front. And what the hidden screen shows while it works.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CircleAlert, CornerDownLeft, Delete, Home as HomeIcon, Keyboard, Lock, MonitorUp, Play, RotateCcw, RotateCw, Settings2, Terminal } from 'lucide-react';
import { call, go, set, take } from '../lib/api.js';
import { Area, Btn, Field, IconBtn, Notice, Spinner } from './kit.jsx';

export const act = (p, path, body) => go(async () => take(await call(`/api/projects/${p.id}/${path}`, 'POST', body || {})));
export const put = (p, path, body) => go(async () => take(await call(`/api/projects/${p.id}/${path}`, 'PUT', body || {})));

// The hidden screen, one picture after the other, each asked for once the last one is up. onSeen gets the picture's shape.
export function Live({ onSeen = () => {}, ...rest }) {
  const cv = useRef(null), [on, setOn] = useState(false);
  useEffect(() => {
    const stop = new AbortController(); let after = 0;
    (async () => { while (!stop.signal.aborted) try { const r = await fetch(`/live?after=${after}`, { signal: stop.signal }); if (r.status !== 200) { await new Promise((ok) => setTimeout(ok, r.ok ? 50 : 1500)); continue; } after = r.headers.get('x-seq'); const b = await createImageBitmap(await r.blob()); if (stop.signal.aborted) return; const c = cv.current; if (c.width !== b.width || c.height !== b.height) { c.width = b.width; c.height = b.height; } c.getContext('2d').drawImage(b, 0, 0); onSeen(b.width / b.height); setOn(true); b.close(); } catch { if (!stop.signal.aborted) await new Promise((ok) => setTimeout(ok, 1500)); } })();
    return () => stop.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={cv} className={`live ${on ? 'on' : ''}`} {...rest} />;
}
// The hidden screen in the middle of the studio while something happens on it.
export function Watch({ label, text, rec }) {
  const [seen, setSeen] = useState(0);
  return <div className="screen" style={{ '--a': seen || 16 / 9 }}><Live onSeen={setSeen} />{!seen && <div className="screen-w"><Spinner label={label} /><b>{label}</b><span>{text}</span></div>}{seen > 0 && rec && <span className="rec"><i aria-hidden="true" />REC</span>}</div>;
}

export function Halt({ p, thinks, busy }) {
  const e = p.error, fix = e?.code === 'no_voice' ? 'Set up the narrator' : !thinks || e?.code === 'no_brain' ? 'Connect an AI' : '';
  return <div className="note-c" role={e ? 'alert' : 'status'}><CircleAlert size={22} aria-hidden="true" /><h2>{e ? 'This needs a look' : busy ? 'Next in line' : 'Paused'}</h2><p>{e ? e.text : busy ? 'Another video is being made. This one starts when it is done.' : 'Nothing is lost. It picks up where it stopped.'}</p>
    {e?.tail && <pre tabIndex={0} aria-label="Last lines of output">{e.tail}</pre>}
    <div className="acts">{fix && <Btn kind="pri" onClick={() => set({ sheet: 'setup' })}><Settings2 size={14} />{fix}</Btn>}<Btn kind={fix ? '' : 'pri'} disabled={busy} onClick={() => act(p, 'go')}>{e ? <><RotateCcw size={14} />Try again</> : <><Play size={14} />Continue</>}</Btn>{e && p.stage === 'start' && p.app?.run && <Btn onClick={() => take({ ...p, state: 'ask', ask: { what: 'run', again: true } })}><Terminal size={14} />Change the commands</Btn>}</div></div>;
}

export function RunGate({ p }) {
  const [r, setR] = useState(p.app.run), [busy, setBusy] = useState(false), env = Object.entries(r.env || {});
  const f = (k, label, hint) => <Field label={label} className="mono">{(id) => <input id={id} className="inp" spellCheck={false} autoCapitalize="none" value={r[k] ?? ''} placeholder={hint} onChange={(e) => setR({ ...r, [k]: e.target.value })} />}</Field>;
  return <form className="gate" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const { envText, ...run } = r; await act(p, 'go', { run }); setBusy(false); }}>
    <header><Terminal size={18} aria-hidden="true" /><div><h2>{p.ask.again ? 'Try it this way?' : p.brief.vm ? 'Run these commands in the virtual machine?' : 'Run these commands on this computer?'}</h2><p>{p.ask.again ? p.app.why : p.brief.vm ? 'They come from the project itself. They run in a clean Windows that is thrown away afterwards, not on yours. It can use the internet and your network.' : 'They come from the project itself and run in a copy of it. Only run code you trust.'}</p></div></header>
    {p.app.missing && <Notice kind="warn">{p.app.missing}</Notice>}
    <div className="cmds">{f('install', 'Install', 'Nothing to install')}{f('build', 'Build', 'No build step')}{f('start', 'Start', 'npm start')}{p.app.ui !== 'desktop' && <Field label="Port" className="mono">{(id) => <input id={id} className="inp" inputMode="numeric" value={r.port || ''} onChange={(e) => setR({ ...r, port: +e.target.value.replace(/\D/g, '') })} />}</Field>}</div>
    <Field label="Environment variables" hint="NAME=value, one per line. They are kept with this project on this computer." className="mono">{(id, hint) => <Area id={id} aria-describedby={hint} rows={2} value={env.length || r.envText != null ? r.envText ?? env.map(([k, v]) => `${k}=${v}`).join('\n') : ''} placeholder="NAME=value" spellCheck={false} onChange={(t) => setR({ ...r, envText: t, env: Object.fromEntries(t.split('\n').map((l) => l.match(/^\s*(\w+)\s*=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()])) })} />}</Field>
    <footer className="acts"><Btn kind="pri" type="submit" busy={busy} disabled={!r.start?.trim()}><Play size={14} />Run it</Btn><Btn onClick={() => act(p, 'stop')}>Not now</Btn></footer>
  </form>;
}
// A program that can only be filmed in plain sight.
export function FrontGate({ p }) {
  const still = p.ask?.why === 'still';
  return <div className="gate"><header><MonitorUp size={18} aria-hidden="true" /><div><h2>{still ? `${p.name} only listens to a real mouse` : `${p.name} has to be on the screen to be filmed`}</h2><p>{still ? 'Every control, key and idea of the AI was tried on the hidden desktop, and nothing in it reacted. On your screen it gets a real mouse and keyboard. ShowcaseAI brings its own desktop to the front while it explores and records. Your windows stay as they are and come back afterwards.' : 'It draws straight to the graphics card, and Windows shows none of that on a hidden desktop. ShowcaseAI can bring its own desktop to the front while it explores and records. Your windows stay as they are and come back afterwards.'}</p></div></header>
    <Notice kind="warn">Your screen is taken over while it works. Press Ctrl + Shift + F12 at any time to come back.</Notice>
    <footer className="acts"><Btn kind="pri" onClick={() => act(p, 'go', { front: true })}><MonitorUp size={14} />Use my screen</Btn><Btn onClick={() => act(p, 'stop')}>Not now</Btn></footer></div>;
}

// ---------- The person goes first: the app, live, under their own hands ----------
const NAMED = new Set(['Enter', 'Tab', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'F5']);
export function SetupGate({ p }) {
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
    <header><Lock size={18} aria-hidden="true" /><div><h2>Set up the app, then continue</h2><p>This is the app, live. Sign in, enter API keys, load your data. Nothing is being filmed. What you type into key and password fields is never saved or logged, and it is blurred if it shows up in the video.</p></div></header>
    <div className="hands-t" role="toolbar" aria-label="App window"><Btn size="sm" onClick={() => send({ type: 'back' })}><ArrowLeft size={14} />Back</Btn><Btn size="sm" onClick={() => send({ type: 'reload' })}><RotateCw size={14} />Reload</Btn><Btn size="sm" onClick={() => send({ type: 'home' })}><HomeIcon size={14} />Start page</Btn><span className="sp" /><small>{held ? 'Typing goes to the app. Esc returns to the studio.' : 'Click the app to use it'}</small></div>
    <div className="screen" style={{ '--a': seen || view[0] / view[1] }}>
      <Live onSeen={setSeen} tabIndex={0} role="application" aria-label="The app. Keys you press here go to the app. Press Escape to leave it." onFocus={() => setHeld(true)} onBlur={() => setHeld(false)} onKeyDown={key} onPaste={(e) => { e.preventDefault(); const t = e.clipboardData.getData('text'); if (t) send({ type: 'text', text: t }); }}
        onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      {!seen && <div className="screen-w"><Spinner label="Opening the app" /></div>}
    </div>
    <form className="hands-k" onSubmit={type}>
      <Field label="Type into the app" hint="Goes to the field that has the cursor in the app. Handy on a phone, for pasting, or without a mouse.">{(id, hint) => <div className="with-btn"><input id={id} aria-describedby={hint} className="inp" type={show ? 'text' : 'password'} autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} /><Btn type="submit" disabled={!text}><Keyboard size={14} />Send</Btn></div>}</Field>
      <div className="acts"><label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show what I type</label><span className="sp" /><Btn size="sm" onClick={() => send({ type: 'key', key: 'Tab' })}>Tab</Btn><Btn size="sm" onClick={() => send({ type: 'key', key: 'Enter' })}><CornerDownLeft size={14} />Enter</Btn><IconBtn label="Backspace" onClick={() => send({ type: 'key', key: 'Backspace' })}><Delete size={14} /></IconBtn></div>
    </form>
    <footer className="acts"><Btn kind="pri" busy={busy} onClick={done}><Check size={14} />{p.ask.scene ? 'Done, film the scene' : 'Done, carry on'}</Btn><Btn onClick={() => act(p, 'stop')}>Cancel</Btn></footer>
  </div>;
}
