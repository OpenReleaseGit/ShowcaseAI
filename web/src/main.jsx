import '@fontsource-variable/archivo/wdth.css'; // the videos are set in it
import '@fontsource-variable/geist';
import './app.css';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { listen, refresh, route, set, useStore } from './lib/api.js';
import { Mark } from './ui/kit.jsx';
import Home from './ui/Home.jsx';
import AppSpace from './ui/AppSpace.jsx';
import Setup from './ui/Setup.jsx';
import { Remove } from './ui/Remove.jsx';
import { Updating } from './ui/Update.jsx';
import Workspace from './ui/Workspace.jsx';

const root = document.documentElement;
function App() {
  const ready = useStore((s) => s.ready), open = useStore((s) => s.open), film = useStore((s) => s.film), sheet = useStore((s) => s.sheet), toast = useStore((s) => s.toast), dead = useStore((s) => s.dead);
  useEffect(() => { listen(); refresh().then((x) => { if (x.theme && !localStorage.theme) root.dataset.theme = x.theme; route(); }, (e) => set({ dead: e.message })); }, []);
  useEffect(() => { document.title = open ? `${film?.name || 'Project'} · ShowcaseAI` : 'ShowcaseAI'; }, [open, film?.name]);
  if (dead) return <main className="boot"><div className="note-c"><Mark size={30} /><h1>The studio is not running</h1><p role="alert">{dead}</p></div></main>;
  if (!ready || (open && !film)) return <div className="boot" role="status" aria-label="Opening"><Mark size={34} /></div>;
  return <>
    <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to the content</a>
    {open ? film.kind === 'app' ? <AppSpace key={film.id} p={film} /> : <Workspace key={film.id} p={film} /> : <Home />}
    {sheet && <Setup />}<Remove />
    <Updating />
    {toast && <div key={toast.id} role={toast.kind === 'bad' ? 'alert' : 'status'} className={`toast ${toast.kind}`}>{toast.text}</div>}
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
