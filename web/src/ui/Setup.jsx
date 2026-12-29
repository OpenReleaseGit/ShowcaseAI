// Settings: the AI that plans and writes, and the voice that narrates.
import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Play, Square } from 'lucide-react';
import { call, go, set, toast, useStore } from '../lib/api.js';
import { Area, Btn, Cards, Field, Select, Sheet } from './kit.jsx';

export default function Setup() {
  const a = useStore((s) => s.account), v = useStore((s) => s.voice), close = () => set({ sheet: null });
  return <Sheet title="Settings" onClose={close}><div className="setup"><Brain a={a} /><Voice v={v} a={a} /></div></Sheet>;
}
const visit = (to) => go(() => call(`/api/visit/${to}`, 'POST', {}));
const Plug = ({ on, name, line, children, extra }) => <div className={`plug ${on ? 'on' : ''}`}><span className="plug-t"><b>{name}{on && <Check size={15} aria-label="Connected" />}</b><small>{line}</small></span><span className="acts">{children}</span>{extra}</div>;
function Brain({ a }) {
  const [busy, setBusy] = useState(''), [key, setKey] = useState(''), [paste, setPaste] = useState(false), [models, setModels] = useState(null), on = a.chatgpt.on || a.openrouter.on;
  useEffect(() => { if (on) call('/api/models').then(setModels, () => {}); else setModels(null); }, [on, a.chatgpt.on, a.openrouter.on]);
  const act = async (id, method, body) => { setBusy(id); const r = await go(() => call(`/api/${id}`, method, body)); setBusy(''); if (r) { set({ account: r }); setPaste(false); setKey(''); } };
  const pick = async (val) => { const [provider, ...m] = val.split('|'), r = await go(() => call('/api/brain', 'PUT', { provider, model: m.join('|') })); if (r) set({ account: r }); };
  return <section><h3>AI</h3><p className="dim">Learns the app, plans the video, films it and writes the script. One of these is enough. Pictures in an outline are only looked at by an OpenRouter model that can see.</p>
    <Plug on={a.chatgpt.on} name="ChatGPT" line={a.chatgpt.on ? a.chatgpt.who || 'Connected' : 'Uses the plan you already have'}>{a.chatgpt.on ? <Btn size="sm" onClick={() => act('chatgpt', 'DELETE')}>Sign out</Btn> : busy === 'chatgpt' ? <Btn size="sm" onClick={() => call('/api/chatgpt/cancel', 'POST', {})}>Cancel</Btn> : <Btn size="sm" kind="pri" onClick={() => act('chatgpt', 'POST', {})}>Sign in</Btn>}</Plug>
    <Plug on={a.openrouter.on} name="OpenRouter" line={a.openrouter.on ? 'Connected' : 'Any model, pay for what you use'} extra={paste && !a.openrouter.on && <form className="paste" onSubmit={(e) => { e.preventDefault(); act('openrouter', 'POST', { key }); }}><Field label="OpenRouter key" hint="Kept on this computer only">{(id, hint) => <div className="with-btn"><input id={id} aria-describedby={hint} className="inp" type="password" autoComplete="off" autoFocus placeholder="sk-or-…" value={key} onChange={(e) => setKey(e.target.value)} /><Btn kind="pri" type="submit" disabled={!key.trim()}>Save</Btn></div>}</Field></form>}>{a.openrouter.on ? <Btn size="sm" onClick={() => act('openrouter', 'DELETE')}>Disconnect</Btn> : busy === 'openrouter' ? <Btn size="sm" onClick={() => call('/api/openrouter/cancel', 'POST', {})}>Cancel</Btn> : <><Btn size="sm" aria-expanded={paste} onClick={() => setPaste(!paste)}>Paste a key</Btn><Btn size="sm" kind="pri" onClick={() => act('openrouter', 'POST', {})}>Connect</Btn></>}</Plug>
    {busy && !paste && <p className="dim" role="status">Finish signing in in your browser</p>}
    {models && <Field label="Model">{(id) => <span className="select"><select id={id} className="inp" value={a.brain.provider ? `${a.brain.provider}|${a.brain.model || ''}` : ''} onChange={(e) => pick(e.target.value)}><option value="">Best available</option>{['chatgpt', 'openrouter'].map((k) => models[k].length > 0 && <optgroup key={k} label={k === 'chatgpt' ? 'ChatGPT' : 'OpenRouter'}>{models[k].map((m) => <option key={m.id} value={`${k}|${m.id}`}>{m.name}</option>)}</optgroup>)}</select></span>}</Field>}
  </section>;
}
function Voice({ v, a }) {
  const note = useStore((s) => s.voiceNote), [all, setAll] = useState(null), [busy, setBusy] = useState(false), [play, setPlay] = useState(''), [say, setSay] = useState(null), sound = useRef(null), box = v.voicebox;
  useEffect(() => { call('/api/voice').then((r) => { setAll(r.choices); setSay(r.sayings); set({ voice: r }); }, () => {}); return () => sound.current?.pause(); }, [a.openrouter.on, v.voicebox.ready]);
  const use = async (b) => { const r = await go(() => call('/api/voice', 'PUT', b)); if (r) set({ voice: r }); return r; };
  const setup = async () => { setBusy(true); const r = await go(() => call('/api/voice/setup', 'POST', {})); setBusy(false); set({ voiceNote: null }); if (r) { set({ voice: r }); toast('The narrator is ready'); } };
  const hear = async () => { if (play === 'on') { sound.current?.pause(); return setPlay(''); } setPlay('wait'); try { const r = await fetch('/api/voice/sample'); if (!r.ok) throw new Error((await r.json()).error); const s = new Audio(URL.createObjectURL(await r.blob())); sound.current = s; s.onended = () => setPlay(''); await s.play(); setPlay('on'); } catch (e) { setPlay(''); toast(e.message, 'bad'); } };
  const or = all?.openrouter || [], model = or.find((m) => m.id === v.model), isOr = v.provider === 'openrouter';
  return <section><h3>Narrator</h3><p className="dim">Voicebox is free and speaks on this computer.</p>
    <Plug on={!isOr && box.ready} name="Voicebox" line={busy && note ? note.text : box.app ? 'Using the Voicebox app' : box.ready ? 'Ready' : box.can ? 'One download, 0.6 GB' : 'Open the Voicebox app and it connects by itself'} extra={busy && <div className="bar" role="progressbar" aria-label="Downloading the voice" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((note?.part || 0) * 100)}><i style={{ width: `${(note?.part || 0) * 100}%` }} /></div>}>{box.ready ? (isOr && <Btn size="sm" onClick={() => use({ provider: 'voicebox', voice: all?.voicebox[0].id })}>Use</Btn>) : box.can ? <Btn size="sm" kind="pri" busy={busy} onClick={setup}>Set up</Btn> : <Btn size="sm" onClick={() => visit('voicebox')}>Get it<ExternalLink size={14} /></Btn>}</Plug>
    <Plug on={isOr} name="OpenRouter voices" line={a.openrouter.on ? (or.length ? `${or.length} voice ${or.length === 1 ? 'model' : 'models'}` : 'Looking for voices') : 'Connect OpenRouter to use them'}>{!isOr && <Btn size="sm" disabled={!or.length} onClick={() => use({ provider: 'openrouter', model: or[0].id, voice: or[0].voices[0] || '' })}>Use</Btn>}</Plug>
    {all && (isOr ? <><Field label="Voice model">{(id) => <Select id={id} value={v.model} onChange={(x) => { const m = or.find((k) => k.id === x); use({ provider: 'openrouter', model: m.id, voice: m.voices[0] || '' }); }} options={or.map((m) => [m.id, m.name])} />}</Field>{model?.voices.length > 0 && <Field label="Voice">{(id) => <Select id={id} value={v.voice} onChange={(x) => use({ provider: 'openrouter', model: v.model, voice: x })} options={model.voices.map((x) => [x, x])} />}</Field>}</> : box.ready && <Cards label="Voice" className="two" value={v.voice} onChange={(x) => use({ provider: 'voicebox', voice: x })} options={all.voicebox.map((x) => [x.id, x.name, x.note])} />)}
    {v.ready && <Btn busy={play === 'wait'} onClick={hear}>{play === 'on' ? <><Square size={14} />Stop</> : <><Play size={14} />Hear the voice</>}</Btn>}
    {say != null && <Field label="Pronunciation" hint="One per line: the word, an equals sign, how to say it">{(id, hint) => <Area id={id} aria-describedby={hint} rows={2} placeholder={'Kubernetes = koo-ber-net-eez\nSQLite = sequel light'} value={say} onChange={setSay} onBlur={() => use({ sayings: say })} />}</Field>}
  </section>;
}
