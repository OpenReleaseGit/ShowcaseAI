// What the explorer found, drawn as a map: every screen it reached, how it got there, and what can be used on each.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Ban, Minus, Plus, Search, SquareStack } from 'lucide-react';
import { Chip, IconBtn } from './kit.jsx';

const W = 208, H = 158, GX = 96, GY = 30;
export const shotOf = (p, id) => `/media/${p.id}/map/${id}.jpg?${p.atlas?.at || 0}`;
// Columns by how many steps a screen is from the first one. A pop-up stands beside the screen it opens on.
function layout(a) {
  const deep = { [a.home || a.screens[0]?.id]: 0 }, line = Object.keys(deep); while (line.length) { const at = line.shift(); for (const e of a.edges) if (e.from === at && !(e.to in deep)) { deep[e.to] = deep[at] + 1; line.push(e.to); } }
  const cols = []; for (const s of a.screens) (cols[deep[s.id] ?? 0] ||= []).push(s);
  // A long column is folded into several, so a big app is a block to look at and not a ribbon to scroll.
  const most = Math.max(8, Math.ceil(Math.sqrt(a.screens.length * 1.2))), wide = cols.filter(Boolean).flatMap((c) => Array.from({ length: Math.ceil(c.length / most) }, (_, i) => c.slice(i * most, (i + 1) * most))); cols.splice(0, cols.length, ...wide); const at = {}, tall = Math.max(1, ...cols.map((c) => c?.length || 0)); cols.forEach((c, x) => c.forEach((s, y) => { at[s.id] = [x * (W + GX), (y + (tall - c.length) / 2) * (H + GY)]; })); return { at, w: cols.length * (W + GX) - GX, h: tall * (H + GY) - GY };
}
export function MapView({ p, atlas, sel, pick }) {
  const [z, setZ] = useState(0.9), box = useRef(null), { at, w, h } = useMemo(() => layout(atlas), [atlas]), seen = new Set();
  // All of it at first, as long as it can still be read.
  useLayoutEffect(() => { const r = box.current; setZ(Math.min(1.1, Math.max(0.45, Math.min((r.clientWidth - 8) / (w + 64), (r.clientHeight - 8) / (h + 64))))); }, [w, h]);
  // From one tab to the next there is always a way. It is drawn once, from the tab that opens first.
  const num = (s) => +s.id.slice(1), lead = new Map(); for (const s of atlas.screens) for (const k of Object.keys(s.spot || {})) { const o = lead.get(k); if (!o || num(s) < num(o)) lead.set(k, s); }
  const row = (e) => { const [a, b] = [e.from, e.to].map((id) => atlas.screens.find((s) => s.id === id)?.spot || {}), k = Object.keys(a).find((x) => x in b); return !k || lead.get(k).id === e.from; };
  const lines = atlas.edges.filter((e) => e.how !== 'escape' && at[e.from] && at[e.to] && row(e)).filter((e) => { const k = [e.from, e.to].sort().join(); return !seen.has(k) && seen.add(k); });
  return <div className="map"><div className="map-z"><IconBtn label="Smaller" onClick={() => setZ(Math.max(0.4, z - 0.15))}><Minus size={14} /></IconBtn><span>{Math.round(z * 100)}%</span><IconBtn label="Larger" onClick={() => setZ(Math.min(1.5, z + 0.15))}><Plus size={14} /></IconBtn></div>
    <div className="map-s" ref={box}><div style={{ width: (w + 64) * z, height: (h + 64) * z }}><div className="map-i" style={{ width: w + 64, height: h + 64, transform: `scale(${z})` }}>
      <svg width={w + 64} height={h + 64} aria-hidden="true"><g transform="translate(32 32)">{lines.map((e, i) => { const [a, b] = at[e.from], [c, d] = at[e.to], back = c <= a, x1 = a + (back ? 0 : W), x2 = c + (back ? W : 0), y1 = b + H / 2, y2 = d + H / 2, same = a === c, on = sel === e.from || sel === e.to; return <path key={i} className={on ? 'on' : ''} d={same ? `M${a + W} ${y1} C${a + W + 46} ${y1} ${a + W + 46} ${y2} ${a + W} ${y2}` : `M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`} />; })}</g></svg>
      {atlas.screens.map((s) => <button type="button" key={s.id} className={`node ${s.kind} ${sel === s.id ? 'on' : ''}`} style={{ left: at[s.id][0] + 32, top: at[s.id][1] + 32, width: W, height: H }} aria-pressed={sel === s.id} onClick={() => pick(s.id)}><img src={shotOf(p, s.id)} alt="" loading="lazy" /><span><b>{s.name}</b><small>{s.id}</small></span></button>)}
    </div></div></div></div>;
}
const CLICK = /^(button|link|tab|menuitem|option|treeitem)$/, KIND = { page: 'Screen', dialog: 'Pop-up', menu: 'Menu' }, NAMES = { textbox: 'field', searchbox: 'field', combobox: 'choice', select: 'choice', menuitem: 'menu item' };
const nice = (on) => { const m = /^(\w+) "(.*)"$/.exec(on); return m ? [NAMES[m[1]] || m[1], m[2]] : ['', on]; };
export function ScreenInfo({ p, atlas, id, pick }) {
  const s = atlas.screens.find((x) => x.id === id); if (!s) return <div className="insp-0"><SquareStack size={20} aria-hidden="true" /><p>Pick a screen on the map to see what is on it and where it leads.</p></div>;
  const known = (on) => { const all = [...new Set(atlas.edges.filter((e) => e.on === on).map((e) => e.to))]; return all.length === 1 && all[0] !== id ? all[0] : ''; }, to = Object.fromEntries(atlas.edges.filter((e) => e.from === id).map((e) => [e.on, e.to])), dead = new Set(atlas.dead.filter((d) => d.at === id).map((d) => d.on));
  return <div className="insp"><img className="insp-i" src={shotOf(p, id)} alt={`The screen ${s.name}`} /><h3>{s.name}</h3><p className="chips"><Chip>{KIND[s.kind] || s.kind}</Chip><Chip>{s.uses.length} controls</Chip>{s.rows.map((r, i) => <Chip key={i}>list of {r.n}</Chip>)}</p>{s.what && <p className="what">{s.what}</p>}
    <ul className="uses">{s.uses.map((u, i) => { const [k, n] = nice(u.on), t = to[u.on] || known(u.on), there = t && atlas.screens.find((x) => x.id === t); return <li key={i} className={dead.has(u.on) ? 'dead' : ''}><small>{k}</small><span>{n}</span>{there ? <button type="button" onClick={() => pick(t)} title={`Leads to ${there.name}`}><ArrowRight size={12} aria-hidden="true" />{there.name}</button> : dead.has(u.on) ? <i title="Does nothing, so it is never used in a film"><Ban size={12} />no effect</i> : CLICK.test(u.role) && !u.done && !u.current ? <i title="Written down, and not opened yet. A video that uses it writes down where it leads.">not opened yet</i> : u.skip ? <i title="Others of this list were tried, and they do the same">like the others</i> : null}</li>; })}</ul></div>;
}
export function ScreenList({ p, atlas, sel, pick }) {
  const [q, setQ] = useState(''), w = q.trim().toLowerCase(), list = w ? atlas.screens.filter((s) => `${s.id} ${s.name} ${s.what || ''} ${s.uses.map((u) => u.name).join(' ')}`.toLowerCase().includes(w)) : atlas.screens;
  return <>{atlas.screens.length > 8 && <label className="find in"><Search size={13} aria-hidden="true" /><input aria-label="Find a screen or a control" placeholder="Find a screen or a control" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
    <ul className="shots">{list.map((s) => <li key={s.id}><button type="button" className={sel === s.id ? 'on' : ''} aria-pressed={sel === s.id} onClick={() => pick(s.id)}><img src={shotOf(p, s.id)} alt="" loading="lazy" /><span><b>{s.name}</b><small>{s.what || `${KIND[s.kind] || s.kind}${s.kind !== 'page' && s.on ? ` on ${atlas.screens.find((x) => x.id === s.on)?.name}` : ''}`}</small></span></button></li>)}{!list.length && <li className="dim pad">Nothing by that name.</li>}</ul></>;
}
