// The studio's front page: every video, finished or on its way, and the way to a new one.
import { Clapperboard, FileSearch, Film as FilmIcon, ListChecks, Plus, Settings2, Trash2, TriangleAlert, Wand2 } from 'lucide-react';
import { useState, useEffect } from 'react';
import { PRESETS, STAGES } from '../../../shared/options.js';
import { ago, call, canThink, clock, compose, go, openFilm, refresh, set, useStore } from '../lib/api.js';
import { Btn, Chip, Empty, IconBtn, Notice } from './kit.jsx';

const KIND = { repo: 'GitHub repo', folder: 'Local project', url: 'Web app' };
export default function Home() {
  const projects = useStore((s) => s.projects), account = useStore((s) => s.account), voice = useStore((s) => s.voice);
  const missing = [!canThink(account) && 'an AI', !voice?.ready && 'a narrator voice'].filter(Boolean);
  return <div className="page home">
    <header className="page-h"><div><h1>Projects</h1><p>Demo videos of your apps, planned, filmed and narrated by AI, finished by you.</p></div>{projects.length > 0 && <Btn kind="pri" onClick={compose}><Plus size={18} />New video</Btn>}</header>
    {missing.length > 0 && <Notice kind="warn" icon={<TriangleAlert size={18} />} action={<Btn onClick={() => set({ sheet: 'setup' })}><Settings2 size={16} />Open settings</Btn>}><b>Connect {missing.join(' and ')} first.</b> The studio needs {missing.length > 1 ? 'them' : 'it'} to plan and voice a video.</Notice>}
    {projects.length ? <ul className="grid">{projects.map((p) => <Card key={p.id} p={p} />)}</ul> : <>
      <Empty icon={<Clapperboard size={28} />} title="No videos yet" action={<Btn kind="pri" size="lg" onClick={compose}><Plus size={18} />Create your first video</Btn>}>Point the studio at an app: a web address, a GitHub repo or a project on this computer. It learns how the app works, plans a demo, films it and hands you the cut to edit.</Empty>
      <ol className="how" aria-label="How it works">
        <li><FileSearch size={20} aria-hidden="true" /><b>1. Add your app</b><span>Give it the app and, if you have them, its docs. The studio reads both before it plans.</span></li>
        <li><ListChecks size={20} aria-hidden="true" /><b>2. Review the plan</b><span>Say what the video is for and where it goes. Edit the scenes before anything is filmed.</span></li>
        <li><Wand2 size={20} aria-hidden="true" /><b>3. Edit and export</b><span>Change the script, camera, captions and background, then render for your platform.</span></li>
      </ol>
    </>}
  </div>;
}
const SAYS = { working: 'In progress', ask: 'Needs you', failed: 'Needs a look', stopped: 'Paused', new: 'Queued' }, TONE = { working: 'live', ask: 'warn', failed: 'bad', done: 'ok' };
function Card({ p }) {
  const [sure, setSure] = useState(false), stage = STAGES.find(([k]) => k === p.stage)?.[1], state = p.state === 'done' ? (p.film ? clock(p.film.dur) : 'Ready to render') : p.state === 'working' ? `${stage}…` : SAYS[p.state];
  useEffect(() => { if (sure) { const t = setTimeout(() => setSure(false), 3500); return () => clearTimeout(t); } }, [sure]);
  const remove = async () => { if (!sure) return setSure(true); await go(() => call(`/api/projects/${p.id}`, 'DELETE')); go(refresh); };
  return <li className="card">
    <button type="button" className="card-o" onClick={() => openFilm(p.id)} aria-label={`Open ${p.name}, ${state}`}>
      <span className="card-c">{p.cover ? <img src={`/media/${p.id}/cover?t=${p.updated}`} alt="" loading="lazy" /> : <FilmIcon size={28} aria-hidden="true" />}<Chip kind={TONE[p.state] || ''}>{state}</Chip></span>
      <span className="card-t"><b>{p.name}</b><small>{PRESETS[p.brief?.preset]?.name || 'Custom'} · {p.brief?.aspect} · {KIND[p.source?.kind] || 'App'}</small><small>{ago(p.updated)}</small></span>
    </button>
    {sure ? <Btn kind="danger" size="sm" className="card-d" onClick={remove}>Delete for good</Btn> : <IconBtn className="card-d" label={`Delete ${p.name}`} onClick={remove}><Trash2 size={16} /></IconBtn>}
  </li>;
}
