// The storyboard. In the middle: the screen a scene starts on, with every move marked where it happens. On the right:
// the scene itself, move by move. What is written here is what is carried out, word for word.
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, MousePointerClick, Plus, Trash2 } from 'lucide-react';
import { PRESS } from '../../../shared/options.js';
import { Area, Btn, Field, IconBtn, Notice, Select, Switch } from './kit.jsx';
import { shotOf } from './Map.jsx';
import Presses from './Presses.jsx';

const DO = PRESS, ON = /^(click|double|right|type|choose|hover|show)$/;
// Which screen each move happens on, by following the ways on the map.
export function trail(scene, atlas) {
  let at = atlas?.screens.find((s) => s.id === scene.at) || atlas?.screens.find((s) => s.id === atlas.home) || atlas?.screens[0]; if (!at) return [];
  return (scene.moves || []).map((m) => { const there = m.at && atlas.screens.find((s) => s.id === m.at); if (there) at = there; const here = at, use = m.on && here.uses.find((u) => u.on === m.on) || m.on && here.uses.find((u) => u.name && m.on.toLowerCase().includes(u.name.toLowerCase())), e = use && atlas.edges.find((x) => x.from === here.id && x.on === use.on); if (e) at = atlas.screens.find((s) => s.id === e.to) || at; else if (here.kind !== 'page' && m.do === 'click') at = atlas.screens.find((s) => s.id === here.on) || at; return { m, at: here, use }; });
}
export function BoardView({ p, atlas, scene, step, pickStep }) {
  if (!scene) return <div className="insp-0"><p>Pick a scene in the timeline below.</p></div>;
  const path = trail(scene, atlas), shots = []; path.forEach((x, i) => { const last = shots.at(-1); if (last && last.at.id === x.at.id) last.marks.push({ ...x, i }); else shots.push({ at: x.at, marks: [{ ...x, i }] }); }); if (!shots.length && atlas) { const at = atlas.screens.find((s) => s.id === scene.at) || atlas.screens[0]; if (at) shots.push({ at, marks: [] }); }
  return <div className="board"><header><h2>{scene.title}</h2><p>{scene.goal}</p></header>
    <ol className="strip">{shots.map((s, k) => <li key={k}><div className="panel-s"><img src={shotOf(p, s.at.id)} alt={`The screen ${s.at.name}`} />{s.marks.map(({ m, use, i }) => { const [W, H] = s.at.size || [1440, 810]; return use?.rect && <button type="button" key={i} className={`hot ${step === i ? 'on' : ''}`} style={{ left: `${(use.rect[0] / W) * 100}%`, top: `${(use.rect[1] / H) * 100}%`, width: `${(use.rect[2] / W) * 100}%`, height: `${(use.rect[3] / H) * 100}%` }} aria-label={`Move ${i + 1}: ${m.label || DO[m.do]}`} onClick={() => pickStep(i)}><i>{i + 1}</i></button>; })}</div>
      <p><b>{s.at.name}</b></p><ol>{s.marks.map(({ m, i }) => <li key={i} className={step === i ? 'on' : ''}><button type="button" onClick={() => pickStep(i)}><i>{i + 1}</i><span>{m.label || `${DO[m.do]} ${m.on || m.key || m.for || ''}`}{m.text && <small>“{m.text}”</small>}</span></button></li>)}</ol></li>)}</ol>
    {!scene.moves?.length && <p className="dim">This scene has no moves written down. The AI works out how to reach its goal while it records.</p>}
  </div>;
}
export function SceneForm({ p, atlas, scene, step, pickStep, save, remove, locked }) {
  const [pick, setPick] = useState(false), [s, setS] = useState(scene), dirty = useRef(false), box = useRef(null); useEffect(() => { if (!dirty.current) setS(scene); }, [scene]);
  const put = (x, now) => { dirty.current = true; setS((was) => { const n = { ...was, ...x }; if (now) queueMicrotask(() => { dirty.current = false; save(n); }); return n; }); }, done = () => { if (dirty.current) { dirty.current = false; save(s); } };
  const move = (i, x, now) => put({ moves: s.moves.map((m, k) => (k === i ? { ...m, ...x, mine: true, lost: undefined, ...(x.on != null ? { at: undefined } : {}) } : m)) }, now), moves = s.moves || [], path = trail(s, atlas);
  useEffect(() => { if (step != null) box.current?.querySelector(`[data-m="${step}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [step]);
  const swap = (i, d) => { const n = [...moves], [m] = n.splice(i, 1); n.splice(i + d, 0, m); put({ moves: n }, true); pickStep(i + d); };
  return <fieldset className="insp" disabled={locked} ref={box} onBlur={(e) => { if (!/^(SELECT|BUTTON)$/.test(e.target.tagName)) done(); }}>
    <Field label="Scene title">{(id) => <input id={id} className="inp" value={s.title} onChange={(e) => put({ title: e.target.value })} />}</Field>
    <Field label="What it shows">{(id) => <Area id={id} value={s.goal} onChange={(v) => put({ goal: v })} />}</Field>
    {atlas && <Field label="Starts on">{(id) => <Select id={id} value={s.at || ''} onChange={(v) => put({ at: v }, true)} options={[['', 'Where the scene before ended'], ...atlas.screens.map((x) => [x.id, x.name])]} />}</Field>}
    <h4>Moves</h4>
    <ol className="moves">{moves.map((m, i) => { const list = path[i]?.at; return <li key={i} data-m={i} className={`${step === i ? 'on' : ''} ${m.lost ? 'lost' : ''}`} title={m.lost ? 'This is on no screen of the index yet, so the AI looks for it while it records.' : undefined} onFocus={() => step !== i && pickStep(i)}><span className="num">{i + 1}</span><div>
      <Select aria-label={`What move ${i + 1} does`} value={m.do} onChange={(v) => move(i, { do: v }, true)} options={Object.entries(DO)} />
      {ON.test(m.do) && <><input className="inp" aria-label={`What move ${i + 1} is done to`} list={`m${s.id}${i}`} value={m.on || ''} placeholder='button "Save"' onChange={(e) => move(i, { on: e.target.value })} />{list && <datalist id={`m${s.id}${i}`}>{list.uses.map((u) => <option key={u.on} value={u.on} />)}</datalist>}</>}
      {/^(type|choose)$/.test(m.do) && <input className="inp" aria-label={`Text of move ${i + 1}`} value={m.text || ''} placeholder={m.do === 'type' ? 'What to type' : 'Which option'} onChange={(e) => move(i, { text: e.target.value })} />}
      {m.do === 'press' && <input className="inp" aria-label={`Key of move ${i + 1}`} value={m.key || ''} placeholder="Enter" onChange={(e) => move(i, { key: e.target.value })} />}
      {m.do === 'wait' && <input className="inp" aria-label={`What move ${i + 1} waits for`} value={m.for || ''} placeholder="Words that will appear" onChange={(e) => move(i, { for: e.target.value })} />}
      {m.do === 'scroll' && <input className="inp" type="number" step="100" aria-label={`How far move ${i + 1} scrolls`} value={m.by || 400} onChange={(e) => move(i, { by: +e.target.value })} />}
      <input className="inp lab" aria-label={`What the viewer sees in move ${i + 1}`} value={m.label || ''} placeholder="What the viewer sees" onChange={(e) => move(i, { label: e.target.value })} /></div>
      <span className="tools"><IconBtn label={`Move ${i + 1} earlier`} disabled={!i} onClick={() => swap(i, -1)}><ArrowUp size={13} /></IconBtn><IconBtn label={`Move ${i + 1} later`} disabled={i === moves.length - 1} onClick={() => swap(i, 1)}><ArrowDown size={13} /></IconBtn><IconBtn label={`Remove move ${i + 1}`} onClick={() => put({ moves: moves.filter((_, k) => k !== i) }, true)}><Trash2 size={13} /></IconBtn></span></li>; })}</ol>
    <div className="acts"><Btn size="sm" onClick={() => { put({ moves: [...moves, { do: 'click', on: '', label: '', mine: true }] }); pickStep(moves.length); }}><Plus size={13} />Add a move</Btn>{atlas && <Btn size="sm" onClick={() => setPick(true)}><MousePointerClick size={13} />Click through the screens</Btn>}</div>
    {pick && <Presses p={p} atlas={atlas} start={s.at} moves={moves} onClose={() => setPick(false)} onDone={(list) => put({ moves: list, at: list[0]?.at || s.at }, true)} />}
    <Field label="It worked when this is on screen" hint="Optional. Without it the scene ends after the last move.">{(id, hint) => <input id={id} aria-describedby={hint} className="inp" value={s.end || ''} onChange={(e) => put({ end: e.target.value })} />}</Field>
    {s.take && <Notice kind="info">{s.stale ? 'This scene changed. It is recorded again next time you record.' : 'Recorded. Changing its moves means recording it again.'}</Notice>}
    <Switch on={!s.off} onChange={(v) => put({ off: !v }, true)}>In the film</Switch>
    <Btn size="sm" disabled={p.scenes.length < 2} onClick={remove}><Trash2 size={13} />Remove this scene</Btn>
  </fieldset>;
}
