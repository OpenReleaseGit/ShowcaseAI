// New versions: a button in the top bar while there is one, the same in the settings, and what is seen while it goes in.
import { useEffect } from 'react';
import { ArrowUpCircle, RefreshCw } from 'lucide-react';
import { ago, call, go, set, toast, useStore } from '../lib/api.js';
import { Btn, Mark, Spinner, Sure } from './kit.jsx';

const run = async (path, body = {}) => { const r = await go(() => call(`/api/update${path}`, 'POST', body)); if (r) set({ update: r }); };
const words = (u) => ({ downloading: `Updating ${Math.floor(u.part * 100)}%`, asking: 'Waiting for Windows', restarting: 'Restarting' })[u.state] || (u.state === 'ready' ? 'Finish the update' : 'Update');
// A video that is being made is not cut off without asking.
function Go({ u, ...p }) {
  const busy = useStore((s) => s.busy), title = `Version ${u.latest}`;
  if (u.state === 'ready' && busy) return <Sure ask="Stop the video and update?" run={() => run('', { force: true })} title={title} {...p}><ArrowUpCircle size={14} />{words(u)}</Sure>;
  return <Btn title={title} disabled={!/^(idle|ready)$/.test(u.state)} onClick={() => run('')} {...p}><ArrowUpCircle size={14} />{words(u)}</Btn>;
}
export function UpdateButton() { const u = useStore((s) => s.update); return u?.can && u.latest ? <Go u={u} /> : null; }

export function Version() {
  const u = useStore((s) => s.update); if (!u) return null;
  const line = !u.can ? 'Updates come with the installed Windows app' : u.problem ? `Couldn’t check for updates. ${u.problem}` : u.latest ? `Version ${u.latest} is available` : u.checked ? `Up to date, checked ${ago(u.checked).toLowerCase()}` : 'Checking for updates';
  return <section><h3>Version</h3><div className="plug"><span className="plug-t"><b>ShowcaseAI {u.version}</b><small role="status">{line}</small></span>
    <span className="acts"><Btn size="sm" onClick={() => go(() => call('/api/visit/news', 'POST', {}))}>What’s new</Btn>{u.can && (u.latest ? <Go u={u} size="sm" kind="pri" /> : <Btn size="sm" onClick={() => run('/check')}><RefreshCw size={13} />Check now</Btn>)}</span></div></section>;
}

export function Updating() {
  const u = useStore((s) => s.update), { state, error, updated, failed } = u || {};
  // Coming back to the window is a good moment to look.
  useEffect(() => { const look = () => call('/api/update/look', 'POST', {}).then((x) => set({ update: x }), () => {}); addEventListener('focus', look); return () => removeEventListener('focus', look); }, []);
  // Fields save when they are left, and this page is about to close.
  useEffect(() => { if (state === 'asking') document.activeElement?.blur?.(); }, [state]);
  useEffect(() => { if (error) toast(error, 'bad'); }, [error, state]);
  useEffect(() => {
    if (!updated && !failed) return;
    if (failed) toast(`Version ${failed} could not be installed. You still have ${u.version}.`, 'bad'); else toast(`Updated to ${updated}`);
    call('/api/update/seen', 'POST', {}).catch(() => {});
  }, [updated, failed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (state !== 'restarting') return null;
  return <div className="updating" role="status"><Mark size={34} /><h2>Updating ShowcaseAI</h2><p><Spinner label="" />It opens again by itself.</p></div>;
}
