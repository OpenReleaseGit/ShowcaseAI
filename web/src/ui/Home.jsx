// Where a session starts: pick what to film on the left, or go on with something on the right.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, ArrowRight, Film as FilmIcon, FolderOpen, FolderUp, Github, Globe, Search, Settings2, Trash2, TriangleAlert } from 'lucide-react';
import { PRESETS, STAGES } from '../../../shared/options.js';
import { ago, call, canThink, clock, go, openFilm, refresh, set, upload, useStore } from '../lib/api.js';
import { Btn, Chip, IconBtn, Mark, Notice, Spinner } from './kit.jsx';
import { Theme } from './Workspace.jsx';

const FOUND = { repo: [Github, 'Repo'], folder: [FolderOpen, 'Project folder'], url: [Globe, 'Web app'], program: [AppWindow, 'Windows program'] };
export default function Home() {
  const projects = useStore((s) => s.projects), account = useStore((s) => s.account), voice = useStore((s) => s.voice), missing = [!canThink(account) && 'an AI', !voice?.ready && 'a narrator'].filter(Boolean);
  return <div className="start"><header className="bar-t"><Mark size={18} /><h1>ShowcaseAI</h1><span className="sp" /><Theme /><Btn onClick={() => set({ sheet: 'setup' })}><Settings2 size={14} />Settings</Btn></header>
    <main id="main" tabIndex={-1}><Open />
      <section className="recent" aria-label="Projects"><header><h2>Projects</h2><span className="dim">{projects.length || ''}</span></header>
        {missing.length > 0 && <Notice kind="warn" icon={<TriangleAlert size={15} />} action={<Btn size="sm" onClick={() => set({ sheet: 'setup' })}>Open settings</Btn>}>Connect {missing.join(' and ')} before the first film.</Notice>}
        {projects.length ? <ul>{projects.map((p) => <Row key={p.id} p={p} />)}</ul> : <p className="dim none">Films you make are kept here, with their footage, script and map, so you can pick any of them up again.</p>}</section></main></div>;
}
function Open() {
  const [text, setText] = useState(''), [src, setSrc] = useState(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [name, setName] = useState(''), field = useRef(null), zip = useRef(null), last = useStore((s) => s.last), desk = useStore((s) => s.desk), [over, setOver] = useState(false);
  useEffect(() => { setSrc(null); setErr(''); if (text.trim().length < 4) return; let on = true; const t = setTimeout(() => call('/api/source', 'POST', { text }).then((r) => on && setSrc(r), (e) => on && setErr(e.message)), 250); return () => { on = false; clearTimeout(t); }; }, [text]);
  const start = async (value = text, as = name) => { setBusy('start'); const p = await go(() => call('/api/projects', 'POST', { source: value, draft: true, ...(as ? { name: as } : {}), brief: { ...last, story: '', context: '', docs: '', must: '', audience: '', signin: '', outline: [], intent: 'full', setup: false, bgImage: '', bg: last.bg === 'image' ? 'auto' : last.bg } })); setBusy(''); if (p) openFilm(p.id); };
  const pick = async (what) => { setBusy(what); const r = await go(() => call(`/api/${what}`, 'POST', {})); setBusy(''); if (r?.path) { setName(''); setText(r.path); } }, take = async (f) => { if (!f) return; setBusy('zip'); const r = await go(() => upload(`/api/upload?name=${encodeURIComponent(f.name)}`, f)); setBusy(''); if (r?.path) { setName(r.name); setText(r.path); } };
  const [Icon, kind] = FOUND[src?.kind] || [];
  return <section className="open" aria-label="New project"><h2>What do you want to film?</h2>
    <form onSubmit={(e) => { e.preventDefault(); if (src) start(); else field.current.focus(); }}>
      <div className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && /\.zip$/i.test(f.name)) take(f); else if (f) setErr('Only a .zip can be dropped here. Use Browse for a program or a folder.'); else setText(e.dataTransfer.getData('text')); }}>
        <input ref={field} className="inp" aria-label="Address, repo, folder or program" aria-invalid={!!err || undefined} aria-describedby="found" autoFocus spellCheck={false} autoComplete="off" autoCapitalize="none" placeholder="Web address, GitHub repo, folder or .exe" value={text} onChange={(e) => { setText(e.target.value); setName(''); }} />
        <Btn kind="pri" type="submit" busy={busy === 'start'} disabled={!src}>New project<ArrowRight size={14} /></Btn></div>
      <p id="found" className={`found ${err ? 'err' : ''}`} aria-live="polite">{busy === 'zip' ? <><Spinner label="Unpacking" />Unpacking</> : err || (src ? <><Icon size={14} aria-hidden="true" /><b>{name || src.name}</b>{kind}{src.kind === 'program' && !desk && ', which needs the Windows version of ShowcaseAI'}</> : 'Paste it, or browse for it.')}</p>
      <div className="acts"><Btn size="sm" busy={busy === 'program'} onClick={() => pick('program')}><AppWindow size={13} />Browse for a program</Btn><Btn size="sm" busy={busy === 'folder'} onClick={() => pick('folder')}><FolderOpen size={13} />Browse for a folder</Btn><Btn size="sm" busy={busy === 'zip'} onClick={() => zip.current.click()}><FolderUp size={13} />Open a .zip</Btn><input ref={zip} type="file" accept=".zip,application/zip" hidden tabIndex={-1} onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} /></div></form>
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
const SAYS = { working: 'Working', ask: 'Needs you', failed: 'Needs a look', stopped: 'Paused', new: 'Queued', draft: 'Not started' }, TONE = { working: 'live', ask: 'warn', failed: 'bad', done: 'ok' };
function Row({ p }) {
  const [sure, setSure] = useState(false), stage = STAGES.find(([k]) => k === p.stage)?.[1], state = p.state === 'done' ? (p.film ? clock(p.film.dur) : 'Ready to render') : p.state === 'working' ? `${stage}…` : SAYS[p.state], Icon = FOUND[p.source?.kind]?.[0] || FilmIcon;
  useEffect(() => { if (sure) { const t = setTimeout(() => setSure(false), 3500); return () => clearTimeout(t); } }, [sure]);
  const remove = async () => { if (!sure) return setSure(true); await go(() => call(`/api/projects/${p.id}`, 'DELETE')); go(refresh); };
  return <li><button type="button" className="row-o" onClick={() => openFilm(p.id)} aria-label={`Open ${p.name}, ${state}`}><span className="row-c">{p.cover ? <img src={`/media/${p.id}/cover?t=${p.updated}`} alt="" loading="lazy" /> : <Icon size={18} aria-hidden="true" />}</span><span className="row-t"><b>{p.name}</b><small>{PRESETS[p.brief?.preset]?.name || 'Custom'}, {FOUND[p.source?.kind]?.[1] || 'App'}</small></span><Chip kind={TONE[p.state] || ''}>{state}</Chip><small className="row-a">{ago(p.updated)}</small></button>{sure ? <Btn kind="danger" size="sm" onClick={remove}>Delete for good</Btn> : <IconBtn label={`Delete ${p.name}`} onClick={remove}><Trash2 size={14} /></IconBtn>}</li>;
}
