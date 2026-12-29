import '@fontsource-variable/archivo/wdth.css'; // the videos are set in it
import '@fontsource-variable/geist';
import './app.css';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronRight, Moon, Plus, Settings2, Sun } from 'lucide-react';
import { call, compose, go, home, listen, refresh, route, set, useStore } from './lib/api.js';
import { Btn, Empty, IconBtn, Mark } from './ui/kit.jsx';
import Compose from './ui/Compose.jsx';
import Film from './ui/Film.jsx';
import Home from './ui/Home.jsx';
import Setup from './ui/Setup.jsx';

const root = document.documentElement;
function Theme() {
  const [t, setT] = useState(root.dataset.theme), next = t === 'dark' ? 'light' : 'dark';
  const flip = () => { root.dataset.theme = next; localStorage.theme = next; setT(next); go(() => call('/api/theme', 'PUT', { theme: next })); };
  return <IconBtn label={`Switch to the ${next} theme`} onClick={flip}>{t === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</IconBtn>;
}
function App() {
  const ready = useStore((s) => s.ready), open = useStore((s) => s.open), page = useStore((s) => s.page), film = useStore((s) => s.film), sheet = useStore((s) => s.sheet), toast = useStore((s) => s.toast), dead = useStore((s) => s.dead), main = useRef(null), first = useRef(true);
  useEffect(() => { listen(); refresh().then((x) => { if (x.theme && !localStorage.theme) root.dataset.theme = x.theme; route(); }, (e) => set({ dead: e.message })); }, []);
  const where = open ? `film ${open}` : page;
  // A new page starts at its top, and a screen reader starts reading there.
  useEffect(() => { if (!ready) return; if (first.current) { first.current = false; return; } main.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); }, [where, ready]);
  useEffect(() => { document.title = open ? `${film?.name || 'Project'} · ShowcaseAI` : page === 'new' ? 'New video · ShowcaseAI' : 'Projects · ShowcaseAI'; }, [open, page, film?.name]);
  if (dead) return <main className="page"><Empty icon={<Mark size={30} />} title="The studio is not running"><span role="alert">{dead}</span></Empty></main>;
  if (!ready) return <div className="boot" role="status" aria-label="Opening ShowcaseAI"><Mark size={40} /></div>;
  return <>
    <a className="skip" href="#main">Skip to the content</a>
    <header className="top">
      <a className="brand" href="#" onClick={(e) => { e.preventDefault(); home(); }} aria-label="ShowcaseAI, all projects"><Mark size={24} /><b>ShowcaseAI</b><span>Studio</span></a>
      <nav className="crumb" aria-label="Breadcrumb">{(open || page === 'new') && <ol><li><a href="#" onClick={(e) => { e.preventDefault(); home(); }}>Projects</a></li><li aria-current="page"><ChevronRight size={14} aria-hidden="true" /><span>{open ? film?.name || 'Opening' : 'New video'}</span></li></ol>}</nav>
      {page !== 'new' && <Btn kind="pri" size="sm" className="top-new" onClick={compose}><Plus size={16} /><span>New video</span></Btn>}
      <Theme /><IconBtn label="Settings" onClick={() => set({ sheet: 'setup' })}><Settings2 size={18} /></IconBtn>
    </header>
    <main id="main" tabIndex={-1} ref={main}>{open ? <Film /> : page === 'new' ? <Compose /> : <Home />}</main>
    {sheet && <Setup />}
    {toast && <div key={toast.id} role={toast.kind === 'bad' ? 'alert' : 'status'} className={`toast ${toast.kind}`}>{toast.text}</div>}
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
