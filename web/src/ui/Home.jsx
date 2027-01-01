// Where a session starts: pick what to film on the left, or go on with something on the right.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, ArrowRight, Film as FilmIcon, FolderOpen, FolderUp, Github, Globe, Plus, Search, Settings2, Trash2, TriangleAlert } from 'lucide-react';
import { PRESETS, STAGES } from '../../../shared/options.js';
import { ago, call, canThink, clock, go, openFilm, set, toast, upload, useStore } from '../lib/api.js';
import { Btn, Chip, Mark, Notice, Spinner, Switch } from './kit.jsx';
import { remove } from './Remove.jsx';
import { UpdateButton } from './Update.jsx';
import { VmSwitch } from './Vm.jsx';
import { Theme } from './Workspace.jsx';

const FOUND = { repo: [Github, 'Repo'], folder: [FolderOpen, 'Project folder'], url: [Globe, 'Web app'], program: [AppWindow, 'Windows program'] };
export default function Home() {
  const projects = useStore((s) => s.projects), apps = useStore((s) => s.apps), account = useStore((s) => s.account), voice = useStore((s) => s.voice), missing = [!canThink(account) && 'an AI', !voice?.ready && 'a narrator'].filter(Boolean), [picked, setPicked] = useState(null), chosen = projects.filter((p) => picked?.includes(p.id));
  return <div className="start"><header className="bar-t"><Mark size={18} /><h1>ShowcaseAI</h1><span className="sp" /><UpdateButton /><Theme /><Btn onClick={() => set({ sheet: 'setup' })}><Settings2 size={14} />Settings</Btn></header>
    <main id="main" tabIndex={-1}><Open />
      <div className="recent"><section aria-label="Library"><header><h2>Library</h2><span className="dim">{apps.length || ''}</span></header>
        {missing.length > 0 && <Notice kind="warn" icon={<TriangleAlert size={15} />} action={<Btn size="sm" onClick={() => set({ sheet: 'setup' })}>Open settings</Btn>}>Connect {missing.join(' and ')} before the first film.</Notice>}
        {apps.length ? <ul>{apps.map((a) => <App key={a.id} a={a} />)}</ul> : <p className="dim none">Every app you add is kept here with an index of its screens, buttons and tasks. Add it once, then make as many videos of it as you like.</p>}</section>
        <section aria-label="Videos"><header><h2>Videos</h2><span className="dim">{projects.length || ''}</span><span className="sp" />{projects.length > 1 && (picked ? <><Btn size="sm" onClick={() => setPicked(chosen.length === projects.length ? [] : projects.map((p) => p.id))}>{chosen.length === projects.length ? 'Select none' : 'Select all'}</Btn><Btn size="sm" kind="danger" disabled={!chosen.length} onClick={() => remove(...chosen)}><Trash2 size={13} />Delete {chosen.length || ''}</Btn><Btn size="sm" onClick={() => setPicked(null)}>Done</Btn></> : <Btn size="sm" onClick={() => setPicked([])}>Select</Btn>)}</header>
        {projects.length ? <ul>{projects.map((p) => <Row key={p.id} p={p} on={!!picked?.includes(p.id)} mark={picked && (() => setPicked((x) => (x.includes(p.id) ? x.filter((i) => i !== p.id) : [...x, p.id])))} />)}</ul> : <p className="dim none">Videos are kept here with their footage and script, so you can pick any of them up again.</p>}</section></div></main></div>;
}
function Open() {
  const [text, setText] = useState(''), [src, setSrc] = useState(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [name, setName] = useState(''), field = useRef(null), zip = useRef(null), thinks = canThink(useStore((s) => s.account)), desk = useStore((s) => s.desk), [over, setOver] = useState(false), [first, setFirst] = useState(false), [vm, setVm] = useState(false);
  useEffect(() => { setSrc(null); setErr(''); if (text.trim().length < 4) return; let on = true; const t = setTimeout(() => call('/api/source', 'POST', { text }).then((r) => on && setSrc(r), (e) => on && setErr(e.message)), 250); return () => { on = false; clearTimeout(t); }; }, [text]);
  // An app is added once. It is indexed right away, and opened as it is when it is there already.
  const start = async (value = text, as = name) => { setBusy('start'); const a = await go(() => call('/api/apps', 'POST', { source: value, index: thinks, ...(as ? { name: as } : {}), brief: { ...(first ? { setup: true } : {}), ...(vm ? { vm: true } : {}) } })); setBusy(''); if (a) { if (a.known) toast(`${a.name} is in the library already`); openFilm(a.id); } };
  const pick = async (what) => { setBusy(what); const r = await go(() => call(`/api/${what}`, 'POST', {})); setBusy(''); if (r?.path) { setName(''); setText(r.path); } }, take = async (f) => { if (!f) return; setBusy('zip'); const r = await go(() => upload(`/api/upload?name=${encodeURIComponent(f.name)}`, f)); setBusy(''); if (r?.path) { setName(r.name); setText(r.path); } };
  const [Icon, kind] = FOUND[src?.kind] || [];
  return <section className="open" aria-label="Add an app"><h2>Add an app</h2>
    <form onSubmit={(e) => { e.preventDefault(); if (src) start(); else field.current.focus(); }}>
      <div className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && /\.zip$/i.test(f.name)) take(f); else if (f) setErr('Only a .zip can be dropped here. Use Browse for a program or a folder.'); else setText(e.dataTransfer.getData('text')); }}>
        <input ref={field} className="inp" aria-label="Address, repo, folder or program" aria-invalid={!!err || undefined} aria-describedby="found" autoFocus spellCheck={false} autoComplete="off" autoCapitalize="none" placeholder="Web address, GitHub repo, folder or .exe" value={text} onChange={(e) => { setText(e.target.value); setName(''); }} />
        <Btn kind="pri" type="submit" busy={busy === 'start'} disabled={!src}>Add app<ArrowRight size={14} /></Btn></div>
      <p id="found" className={`found ${err ? 'err' : ''}`} aria-live="polite">{busy === 'zip' ? <><Spinner label="Unpacking" />Unpacking</> : err || (src ? <><Icon size={14} aria-hidden="true" /><b>{name || src.name}</b>{kind}{src.kind === 'program' && !desk && ', which needs the Windows version of ShowcaseAI'}</> : 'Paste it, or browse for it.')}</p>
      <div className="acts"><Btn size="sm" busy={busy === 'program'} onClick={() => pick('program')}><AppWindow size={13} />Browse for a program</Btn><Btn size="sm" busy={busy === 'folder'} onClick={() => pick('folder')}><FolderOpen size={13} />Browse for a folder</Btn><Btn size="sm" busy={busy === 'zip'} onClick={() => zip.current.click()}><FolderUp size={13} />Open a .zip</Btn><input ref={zip} type="file" accept=".zip,application/zip" hidden tabIndex={-1} onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} /></div>
      <Switch on={first} onChange={setFirst} note="The app opens for you before it is indexed. What you type into password fields is never saved.">Let me sign in first</Switch><VmSwitch on={vm} onChange={setVm} /></form>
    {desk && <Programs start={(x) => start(x.path, x.name)} busy={!!busy} />}</section>;
}
// The programs in the Start menu.
function Programs({ start, busy }) {
  const [all, setAll] = useState(null), [q, setQ] = useState(''), list = useMemo(() => (all || []).filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())), [all, q]);
  useEffect(() => { call('/api/programs').then((r) => setAll(r.programs), () => setAll([])); }, []);
  if (!all?.length) return null;
  return <section className="programs" aria-label="Installed programs"><header><h3>On this computer</h3><label className="find"><Search size={13} aria-hidden="true" /><input aria-label="Find a program" placeholder="Find a program" value={q} onChange={(e) => setQ(e.target.value)} /></label></header>
    <ul>{list.map((x) => <li key={x.path}><button type="button" disabled={busy} onClick={() => start(x)}><AppWindow size={14} aria-hidden="true" />{x.name}</button></li>)}{!list.length && <li className="dim">Nothing by that name.</li>}</ul></section>;
}
export const newVideo = async (a) => { const v = await go(() => call(`/api/apps/${a.id}/videos`, 'POST', {})); if (v) openFilm(v.id); };
const some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
// An app in the library: what is known about it, and a video of it in one click.
function App({ a }) {
  const Icon = FOUND[a.source?.kind]?.[0] || AppWindow, known = a.atlas ? [some(a.atlas.screens, 'screen'), some(a.atlas.controls, 'control'), a.recipes > 0 && some(a.recipes, 'recipe'), a.videos > 0 && some(a.videos, 'video')].filter(Boolean).join(', ') : FOUND[a.source?.kind]?.[1], state = a.state === 'done' ? (a.atlas?.full ? '' : 'Partly indexed') : a.state === 'working' ? 'Indexing…' : a.state === 'draft' ? 'Not indexed' : SAYS[a.state];
  return <li><button type="button" className="row-o" onClick={() => openFilm(a.id)} aria-label={`Open ${a.name}, ${known}`}><span className="row-c">{a.atlas?.home ? <img src={`/media/${a.id}/map/${a.atlas.home}.jpg?${a.atlas.at}`} alt="" loading="lazy" /> : <Icon size={18} aria-hidden="true" />}</span><span className="row-t"><b>{a.name}</b><small>{known}</small></span>{state && <Chip kind={TONE[a.state] || ''}>{state}</Chip>}{a.indexed && <small className="row-a">{ago(a.indexed)}</small>}</button><Btn size="sm" disabled={!a.atlas || a.state === 'working'} aria-label={`New video of ${a.name}`} onClick={() => newVideo(a)}><Plus size={13} />Video</Btn><Btn size="sm" aria-label={`Delete ${a.name}`} onClick={() => remove(a)}><Trash2 size={13} />Delete</Btn></li>;
}
const SAYS = { working: 'Working', ask: 'Needs you', failed: 'Needs a look', stopped: 'Paused', new: 'Queued', draft: 'Not started' }, TONE = { working: 'live', ask: 'warn', failed: 'bad', done: 'ok' };
function Row({ p, on, mark }) {
  const stage = STAGES.find(([k]) => k === p.stage)?.[1], state = p.state === 'done' ? (p.film ? clock(p.film.dur) : 'Ready to render') : p.state === 'working' ? `${stage}…` : SAYS[p.state], Icon = FOUND[p.source?.kind]?.[0] || FilmIcon;
  return <li>{mark && <label className="check"><input type="checkbox" checked={on} onChange={mark} aria-label={`Select ${p.name}`} /></label>}<button type="button" className="row-o" onClick={() => (mark ? mark() : openFilm(p.id))} aria-label={mark ? `Select ${p.name}, ${state}` : `Open ${p.name}, ${state}`}><span className="row-c">{p.cover ? <img src={`/media/${p.id}/cover?t=${p.updated}`} alt="" loading="lazy" /> : <Icon size={18} aria-hidden="true" />}</span><span className="row-t"><b>{p.name}</b><small>{PRESETS[p.brief?.preset]?.name || 'Custom'}, {FOUND[p.source?.kind]?.[1] || 'App'}</small></span><Chip kind={TONE[p.state] || ''}>{state}</Chip><small className="row-a">{ago(p.updated)}</small></button>{!mark && <Btn size="sm" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><Trash2 size={13} />Delete</Btn>}</li>;
}
