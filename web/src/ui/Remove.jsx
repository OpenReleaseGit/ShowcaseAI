// Deleting a project: says exactly what goes and what stays, and asks once. Opened with set({ gone: [projects] }).
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { call, get, home, refresh, set, toast, useStore } from '../lib/api.js';
import { Btn, Notice, Sheet } from './kit.jsx';

const some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const remove = (...items) => set({ gone: items });
export function Remove() {
  const items = useStore((s) => s.gone), apps = useStore((s) => s.apps); if (!items?.length) return null;
  return <Ask key={items.map((x) => x.id).join()} items={items.map((x) => (x.kind === 'app' || apps.some((a) => a.id === x.id) ? { ...x, app: true } : x))} />;
}
function Ask({ items }) {
  const [films, setFilms] = useState(false), [videos, setVideos] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const one = items.length === 1 && items[0], app = one?.app, count = app ? (Array.isArray(one.videos) ? one.videos.length : one.videos || 0) : 0, made = app ? (videos ? count : 0) : items.filter((x) => x.film).length, live = items.some((x) => x.state === 'working'), close = () => !busy && set({ gone: null });
  const run = async () => {
    setBusy(true); setErr(''); const bad = []; let n = 0;
    for (const x of items) try { await call(`/api/projects/${x.id}?${new URLSearchParams({ ...(films ? { film: 1 } : {}), ...(videos ? { videos: 1 } : {}) })}`, 'DELETE'); n++; } catch (e) { if (e.status === 404) n++; else bad.push(`${x.name}: ${e.message}`); }
    await refresh().catch(() => {}); setBusy(false); if (bad.length) return setErr(bad.join(' '));
    set({ gone: null }); toast(one ? `${one.name} is deleted` : `${some(n, 'video')} deleted`); if (items.some((x) => x.id === get().open)) home();
  };
  return <Sheet title={one ? `Delete ${one.name}?` : `Delete ${some(items.length, 'video')}?`} onClose={close}><div className="removing">
    {!one && <ul>{items.map((x) => <li key={x.id}>{x.name}</li>)}</ul>}
    <p>{app ? 'This deletes the index of its screens, its recipes and your settings for it. The app itself is not touched.' : `This deletes the storyboard, the footage and the narration of ${one ? 'this video' : 'these videos'}. It can’t be undone.`}</p>
    {live && <Notice kind="warn">It is being worked on right now. Deleting stops that first.</Notice>}
    {app && count > 0 && <label className="check"><input type="checkbox" checked={videos} onChange={(e) => { setVideos(e.target.checked); if (!e.target.checked) setFilms(false); }} />Also delete its {some(count, 'video')}</label>}
    {made > 0 && <label className="check"><input type="checkbox" checked={films} onChange={(e) => setFilms(e.target.checked)} />Also delete the finished MP4 {made === 1 ? 'file' : 'files'} from the Videos folder</label>}
    {err && <Notice kind="bad">{err}</Notice>}
    <div className="acts"><Btn kind="danger" busy={busy} onClick={run}><Trash2 size={14} />{one ? 'Delete it' : `Delete ${items.length}`}</Btn><Btn disabled={busy} onClick={close}>Keep {one ? 'it' : 'them'}</Btn></div></div></Sheet>;
}
