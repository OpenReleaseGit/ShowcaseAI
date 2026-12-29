import { canThink, useStore } from '../lib/api.js';
import Editor from './Editor.jsx';
import Room from './Room.jsx';

// The video can be edited once it has pictures and words, whatever happened to the last render.
export const editable = (p) => !!p.script && ['done', 'stopped', 'failed'].includes(p.state) && (p.state === 'done' || p.stage === 'render');
export default function Film() {
  const p = useStore((s) => s.film), account = useStore((s) => s.account);
  if (!p) return <div className="page" role="status" aria-label="Opening the project"><div className="skel h" /><div className="skel bar" /><div className="skel big" /></div>;
  return editable(p) ? <Editor key={p.id} p={p} /> : <Room key={p.id} p={p} thinks={canThink(account)} />;
}
