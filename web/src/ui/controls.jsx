// The choices about a video, grouped the way a person thinks about them. The composer and the editor show the same panels:
// b is the brief, put(patch) changes it, id is the project the pictures belong to (none while the video is being set up).
import { useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, Upload, X } from 'lucide-react';
import { ASPECTS, BACKDROPS, CAPTION_SPOTS, CAPTION_STYLES, CLICK_STYLES, CURSORS, FRAMES, INTENTS, LENGTH, OUTLINE_MOST, PRESETS, QUALITIES, RATES, SCALE_NAMES, STYLES, TRANSITIONS, TYPING, VIEWPORTS, frameSize, matches, presetOf } from '../../../shared/options.js';
import { assetUrl, go, upload } from '../lib/api.js';
import { Area, Btn, Cards, Chip, Color, Field, Group, IconBtn, Notice, Range, Seg, Select, Switch } from './kit.jsx';

const pairs = (o) => Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : v.name, v.line]);
export const lengthOf = (s) => (s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ''}`);
// A name on the left, a choice on the right. The choice carries the same name for screen readers.
const Row = ({ label, note, children }) => <div className="row"><span className="row-l">{label}{note && <small>{note}</small>}</span>{children}</div>;
export const Shape = ({ aspect }) => { const [a, b] = ASPECTS[aspect] || [5, 4]; return <i className={`shape ${aspect ? '' : 'any'}`} style={{ '--a': a / b }} aria-hidden="true" />; };
const IMAGES = 'image/png,image/jpeg,image/webp';
// Takes a picture from the person's computer and hands back the name it is kept under.
function usePicture(id, done) {
  const input = useRef(null), [busy, setBusy] = useState(false);
  const take = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; setBusy(true); const r = await go(() => upload(id ? `/api/projects/${id}/assets` : '/api/assets', f)); setBusy(false); if (r) done(r.file); };
  return { busy, open: () => input.current.click(), field: <input ref={input} type="file" accept={IMAGES} hidden onChange={take} tabIndex={-1} /> };
}

// ---------- What the video is about ----------
export function StoryPanel({ b, put, tone = true }) {
  const kind = INTENTS[b.intent];
  return <>
    <Group title="What kind of video?" note="This decides what the AI plans to show">
      <Cards label="Kind of video" className="two" value={b.intent} onChange={(v) => put({ intent: v })} options={pairs(INTENTS)} />
      <Field label={b.intent === 'feature' ? 'The feature and its story' : 'The story to tell'} hint={kind.hint}>{(id, hint) => <Area id={id} aria-describedby={hint} rows={3} placeholder={b.intent === 'feature' ? 'The calendar view: drag a task to another day, then show how the board updates' : 'Show how a team plans a week: create a board, add tasks, invite someone'} value={b.story} onChange={(v) => put({ story: v })} />}</Field>
    </Group>
    {tone && <TonePanel b={b} put={put} />}
  </>;
}
export const TonePanel = ({ b, put }) => <Group title="Tone" note="The narrator's voice and the pace of the cut"><Cards label="Tone" value={b.style} onChange={(v) => put({ style: v })} options={pairs(STYLES)} /></Group>;
// The rough outline: a list of steps in order, each a sentence and maybe a picture. The AI follows it loosely.
export function Outline({ list, onChange, id }) {
  const [said, setSaid] = useState(''), box = useRef(null);
  const set = (i, x) => onChange(list.map((s, k) => (k === i ? { ...s, ...x } : s)));
  const move = (i, d) => { const n = [...list], [s] = n.splice(i, 1); n.splice(i + d, 0, s); onChange(n); setSaid(`Step ${i + 1} is now step ${i + d + 1}`); requestAnimationFrame(() => box.current?.querySelectorAll('li')[i + d]?.querySelector(d < 0 ? '[data-up]' : '[data-down]')?.focus()); };
  const add = () => { onChange([...list, { text: '', _k: Date.now() }]); requestAnimationFrame(() => box.current?.querySelector('li:last-child textarea')?.focus()); };
  return <div className="guide" ref={box}>
    {list.length ? <ol>{list.map((s, i) => <Step key={s._k ?? i} s={s} i={i} n={list.length} id={id} set={(x) => set(i, x)} move={(d) => move(i, d)} remove={() => { onChange(list.filter((_, k) => k !== i)); setSaid(`Step ${i + 1} removed`); }} />)}</ol> : <p className="guide-0">No outline yet. Without one the AI decides what to show. Add steps to steer it.</p>}
    <Btn onClick={add} disabled={list.length >= OUTLINE_MOST}><Plus size={16} />Add a step</Btn>
    <span className="sr" role="status">{said}</span>
  </div>;
}
function Step({ s, i, n, id, set, move, remove }) {
  const pic = usePicture(id, (file) => set({ image: file }));
  return <li>
    <span className="num" aria-hidden="true">{i + 1}</span>
    <div className="guide-t">
      <Area aria-label={`Step ${i + 1}`} placeholder={i ? 'Go to settings, explain the settings' : 'Go to the main page, explain the main page'} value={s.text} onChange={(v) => set({ text: v })} />
      {s.image && <span className="pic"><img src={assetUrl(id, s.image)} alt={`Picture for step ${i + 1}`} /><IconBtn label={`Remove the picture from step ${i + 1}`} onClick={() => set({ image: undefined })}><X size={14} /></IconBtn></span>}
    </div>
    <span className="tools">
      {pic.field}<IconBtn label={s.image ? `Replace the picture of step ${i + 1}` : `Add a picture to step ${i + 1}`} onClick={pic.open} disabled={pic.busy}><ImagePlus size={16} /></IconBtn>
      <IconBtn label={`Move step ${i + 1} up`} data-up disabled={!i} onClick={() => move(-1)}><ArrowUp size={16} /></IconBtn>
      <IconBtn label={`Move step ${i + 1} down`} data-down disabled={i === n - 1} onClick={() => move(1)}><ArrowDown size={16} /></IconBtn>
      <IconBtn label={`Remove step ${i + 1}`} onClick={remove}><Trash2 size={16} /></IconBtn>
    </span>
  </li>;
}

// ---------- Where the video goes ----------
export function FormatPanel({ b, put, filmed }) {
  const pre = PRESETS[b.preset], [W, H] = frameSize(b.aspect, b.size), most = Math.min(LENGTH.max, pre?.most || LENGTH.max), over = b.length > most;
  const shape = (v) => put({ aspect: v, ...(pre?.aspect && pre.aspect !== v ? { preset: 'custom' } : {}) });
  return <>
    <Group title="Platform" note="Sets shape, size, frame rate and length in one go">
      <Cards label="Platform" className="presets" value={b.preset} onChange={(k) => put(presetOf(k))} options={pairs(PRESETS)} art={(k) => <Shape aspect={PRESETS[k].aspect} />} />
    </Group>
    <Group title="Format" note="Change any value by hand" aside={<Chip>{W} × {H}{pre?.aspect && !matches(b) ? ', changed' : ''}</Chip>}>
      <Row label="Aspect ratio"><Seg label="Aspect ratio" value={b.aspect} onChange={shape} options={Object.keys(ASPECTS).map((k) => [k, k])} /></Row>
      <Row label="Resolution"><Seg label="Resolution" value={String(b.size)} onChange={(v) => put({ size: +v })} options={Object.entries(QUALITIES)} /></Row>
      <Row label="Frame rate"><Seg label="Frame rate" value={String(b.fps)} onChange={(v) => put({ fps: +v })} options={RATES.map((r) => [String(r), `${r} fps`])} /></Row>
      <Range label="Length" value={Math.min(b.length, LENGTH.max)} onChange={(v) => put({ length: v })} min={LENGTH.min} max={Math.max(most, 60)} step={5} marks={lengthOf} />
      {over && <Notice kind="warn">{pre.name} takes videos up to {lengthOf(most)}. This one is planned for {lengthOf(b.length)}.</Notice>}
      {filmed && <Notice kind="info">The app was filmed for another shape. It still fits, with more backdrop around it. Record the scenes again to fill this shape.</Notice>}
    </Group>
  </>;
}

// ---------- How it looks ----------
const LEVEL = (v) => (v < 20 ? 'Subtle' : v < 60 ? 'Balanced' : v < 85 ? 'Strong' : 'Dramatic');
export function CameraPanel({ b, put, adv }) {
  return <Group title="Camera" note="How the picture moves while the app is used">
    {adv !== 'only' && <>
      <Switch on={b.zoom} onChange={(v) => put({ zoom: v })} note="Goes close for pop-ups, typing, results and what is being talked about. Otherwise the whole window stays in view.">Automatic zoom</Switch>
      <Range label="Zoom intensity" value={b.intensity} onChange={(v) => put({ intensity: v })} step={5} disabled={!b.zoom} marks={LEVEL} />
      <Switch on={b.follow} onChange={(v) => put({ follow: v })} disabled={!b.zoom} note="Only while something is dragged across a close-up">Keep dragged things in view</Switch>
    </>}
    {adv !== 'hide' && <Row label="Scene transitions" note="Auto picks one to suit each cut"><Select aria-label="Scene transitions" value={b.transition} onChange={(v) => put({ transition: v })} options={Object.entries(TRANSITIONS)} /></Row>}
  </Group>;
}
export function CaptionsPanel({ b, put }) {
  return <Group title="Captions" note="The narration as words on the picture" aside={<Switch label="Captions" on={b.captions} onChange={(v) => put({ captions: v })} />}>
    {b.captions ? <>
      <Cards label="Caption style" className="caps" value={b.capStyle} onChange={(v) => put({ capStyle: v })} options={Object.entries(CAPTION_STYLES)} art={(k) => <span className={`cap-eg ${k}`} aria-hidden="true">Aa <i>Bb</i></span>} />
      <Row label="Position"><Seg label="Caption position" value={b.capPos} onChange={(v) => put({ capPos: v })} options={Object.entries(CAPTION_SPOTS)} /></Row>
      <Row label="Size"><Seg label="Caption size" value={b.capSize} onChange={(v) => put({ capSize: v })} options={Object.entries(SCALE_NAMES)} /></Row>
    </> : <p className="dim">Captions are off. The narrator still speaks.</p>}
  </Group>;
}
const swatch = (k, b) => { const x = BACKDROPS[k]; if (x.stops) return { background: `linear-gradient(135deg, ${x.stops.join(', ')})` }; if (k === 'solid') return { background: b.bgColor }; if (k === 'gradient') return { background: `linear-gradient(135deg, ${b.bgColor}, ${b.bgColor2})` }; return {}; };
export function BackdropPanel({ b, put, id, adv }) {
  const pic = usePicture(id, (file) => put({ bg: 'image', bgImage: file }));
  return <Group title="Background" note="The virtual desktop the app sits on">
    {adv !== 'only' && <>
      <Cards label="Background" className="swatches" value={b.bg} onChange={(v) => (v === 'image' && !b.bgImage ? pic.open() : put({ bg: v }))} options={pairs(BACKDROPS)} art={(k) => <i className={`swatch ${k}`} style={k === 'image' && b.bgImage ? { backgroundImage: `url(${assetUrl(id, b.bgImage)})` } : swatch(k, b)} aria-hidden="true">{k === 'image' && !b.bgImage && <Upload size={16} />}</i>} />
      {pic.field}
      {b.bg === 'solid' && <div className="colors"><Color label="Colour" value={b.bgColor} onChange={(v) => put({ bgColor: v })} /></div>}
      {b.bg === 'gradient' && <div className="colors"><Color label="From" value={b.bgColor} onChange={(v) => put({ bgColor: v })} /><Color label="To" value={b.bgColor2} onChange={(v) => put({ bgColor2: v })} /></div>}
      {b.bg === 'image' && <Btn onClick={pic.open} busy={pic.busy}><Upload size={16} />Choose another picture</Btn>}
    </>}
    {adv !== 'hide' && <Row label="Window frame" note="A title bar above the app"><Seg label="Window frame" value={b.frame} onChange={(v) => put({ frame: v })} options={Object.entries(FRAMES)} /></Row>}
  </Group>;
}
export function PointerPanel({ b, put, adv }) {
  return <Group title="Pointer and keys" note="What shows where the AI clicks and types">
    {adv !== 'only' && <>
      <Row label="Pointer"><Seg label="Pointer" value={b.cursor} onChange={(v) => put({ cursor: v })} options={Object.entries(CURSORS)} /></Row>
      <Row label="Pointer size"><Seg label="Pointer size" value={b.cursorSize} onChange={(v) => put({ cursorSize: v })} options={Object.entries(SCALE_NAMES)} /></Row>
      <Switch on={b.clickFx} onChange={(v) => put({ clickFx: v })} note="A mark on the picture at every click">Click indicator</Switch>
      <Switch on={b.keyFx} onChange={(v) => put({ keyFx: v })} note="Typed text and pressed keys, shown as they happen">Key indicator</Switch>
    </>}
    {adv !== 'hide' && <>
      <Row label="Click mark"><Seg label="Click mark" value={b.clickStyle} onChange={(v) => put({ clickStyle: v })} options={Object.entries(CLICK_STYLES)} /></Row>
      <Switch on={b.halo} onChange={(v) => put({ halo: v })} note="A soft spot of colour under the pointer">Pointer highlight</Switch>
      <div className="colors"><Color label="Effect colour" value={b.fxColor} onChange={(v) => put({ fxColor: v })} /></div>
      <Row label="Typing speed" note="Used while filming"><Seg label="Typing speed" value={b.typing} onChange={(v) => put({ typing: v })} options={Object.entries(TYPING).map(([k, v]) => [k, v[0]])} /></Row>
      <Switch on={b.clicks} onChange={(v) => put({ clicks: v })}>Click sounds</Switch>
      <Switch on={b.keySound} onChange={(v) => put({ keySound: v })}>Typing sounds</Switch>
    </>}
  </Group>;
}
// The window the app is filmed in.
export function WindowPanel({ b, put }) {
  const id = useId();
  return <Group title="App window" note="The size the app is opened at while filming">
    <div className="field"><label htmlFor={id}>Window size</label><Select id={id} value={b.viewport} onChange={(v) => put({ viewport: v })} options={Object.entries(VIEWPORTS).map(([k, v]) => [k, `${v.name} (${v.line})`])} /></div>
  </Group>;
}
