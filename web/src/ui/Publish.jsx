// Where a finished video leaves the studio: the file, the text and the picture that go with it, and other versions of it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CopyPlus, Copy, Download, Image as ImageIcon, RefreshCw } from 'lucide-react';
import { PRESETS, STYLES, frameSize, isShort, presetOf, viewportOf } from '../../../shared/options.js';
import { chapters, srt, timeline, vtt } from '../../../shared/timeline.js';
import { filmOf, poster } from '../../../shared/compose.js';
import { call, clock, go, openFilm, take, toast, upload, useStore } from '../lib/api.js';
import { artOf } from '../lib/player.js';
import { Line } from './Cut.jsx';
import { act, put } from './Gates.jsx';
import { Btn, Field, IconBtn, Select, Sure, Switch } from './kit.jsx';

export const copyText = (text, what) => navigator.clipboard.writeText(text).then(() => toast(`${what} copied`), () => toast('Copying is blocked here.', 'bad'));
const saveAs = (blob, name) => { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
const plain = (s) => s.replace(/[<>:"/\\|?*]/g, '').trim() || 'Showcase';

// The thumbnail, drawn by the same code that saves it next to the film.
function Thumbnail({ p, tl, locked }) {
  const cv = useRef(null), k = p.kit, [W, H] = frameSize(p.brief.aspect, 1080), scenes = p.scenes.filter((s) => s.take && !s.off), scene = scenes.find((s) => s.id === k.thumb?.scene) || scenes.at(-1), text = k.thumb?.text || '', film = useMemo(() => filmOf(p, tl, STYLES), [p, tl]), drawn = useRef('');
  const take0 = scene?.take, src = take0 && `/media/${p.id}/take/${take0.id}/${take0.frames.length - 1}.jpg?v=1`, bg = p.brief.bg === 'image' && p.brief.bgImage ? `/media/${p.id}/asset/${p.brief.bgImage}` : '';
  useEffect(() => {
    let on = true; (async () => {
      const [shot, art] = await Promise.all([src && fetch(src).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b)), artOf(bg), document.fonts.load('800 40px "Archivo Variable"'), document.fonts.load('640 40px "Archivo Variable"')]); if (!on || !cv.current) return;
      poster(cv.current.getContext('2d', { alpha: false }), W, H, { ...film, art, look: undefined }, { text, shot, size: take0?.size }); shot?.close();
      // The file next to the video follows what was changed here.
      const key = `${text}|${scene?.id}`; if (drawn.current && drawn.current !== key && p.film) cv.current.toBlob((b) => b && upload(`/api/projects/${p.id}/thumb`, b).then(take, () => {}), 'image/jpeg', 0.9); drawn.current = key;
    })().catch(() => {}); return () => { on = false; };
  }, [film, text, src, bg, W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (x) => put(p, 'kit', { thumb: { text, scene: scene?.id, ...x } });
  return <><h4><ImageIcon size={13} aria-hidden="true" />Thumbnail</h4><canvas ref={cv} width={W} height={H} className={`thumb ${H > W ? 'tall' : ''}`} role="img" aria-label={`Thumbnail: ${text}`} />
    <fieldset disabled={locked}><Field label="Words on it">{(id) => <Line as="input" id={id} maxLength={60} value={text} save={(v) => set({ text: v })} />}</Field>{scenes.length > 1 && <Field label="Picture">{(id) => <Select id={id} value={scene?.id} onChange={(v) => set({ scene: v })} options={scenes.map((s) => [s.id, `End of “${s.title}”`])} />}</Field>}</fieldset>
    <div className="acts"><Btn size="sm" onClick={() => cv.current.toBlob((b) => saveAs(b, `${plain(p.name)}.jpg`), 'image/jpeg', 0.92)}><Download size={13} />Download the thumbnail</Btn></div></>;
}

function Kit({ p, tl, locked }) {
  const [busy, setBusy] = useState(false), k = p.kit, write = async () => { setBusy(true); await act(p, 'kit'); setBusy(false); }, all = async () => { const r = await go(() => call(`/api/projects/${p.id}/kit`)); if (r) copyText(r.text, 'Everything'); };
  if (!k) return <><h4>Title and description</h4><p className="dim">{p.film ? 'Not written yet.' : 'Written when the video is rendered.'}</p>{p.film && <div className="acts"><Btn size="sm" busy={busy} disabled={locked} onClick={write}>Write them now</Btn></div>}</>;
  const others = (k.titles || []).filter((t) => t !== k.title);
  return <><fieldset disabled={locked}><Field label="Title" hint={`${(k.title || '').length} characters`}>{(id, h) => <span className="with-b"><Line as="input" id={id} aria-describedby={h} maxLength={120} value={k.title} save={(title) => put(p, 'kit', { title })} /><IconBtn label="Copy the title" onClick={() => copyText(k.title, 'Title')}><Copy size={13} /></IconBtn></span>}</Field>
    {others.length > 0 && <ul className="or" aria-label="Other titles">{others.map((t) => <li key={t}><button type="button" title="Use this title" onClick={() => put(p, 'kit', { title: t })}>{t}</button></li>)}</ul>}
    <Field label="Description">{(id) => <About id={id} value={k.about} save={(about) => put(p, 'kit', { about })} />}</Field>
    <Field label="Tags" hint="With commas between them">{(id, h) => <Line id={id} aria-describedby={h} value={(k.tags || []).join(', ')} save={(tags) => put(p, 'kit', { tags })} />}</Field></fieldset>
    <div className="acts"><Btn size="sm" onClick={all}><Copy size={13} />Copy everything</Btn><Sure size="sm" ask="Replace the text?" busy={busy} disabled={locked} run={write}><RefreshCw size={13} />Write it again</Sure></div>
    <Thumbnail p={p} tl={tl} locked={locked} /></>;
}
// A description has paragraphs, so Enter makes one instead of saving.
function About({ value, save, ...p }) { const [v, setV] = useState(value || ''), r = useRef(null); useEffect(() => { if (document.activeElement !== r.current) setV(value || ''); }, [value]); return <textarea ref={r} {...p} className="inp area about-t" rows={8} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== (value || '').trim() && save(v)} />; }

function Another({ p }) {
  const here = p.brief.preset, all = Object.entries(PRESETS).filter(([k]) => k !== here && k !== 'custom'), other = all.find(([, v]) => v.aspect && v.aspect !== p.brief.aspect)?.[0] || all[0][0], [to, setTo] = useState(other), [again, setAgain] = useState(true), [busy, setBusy] = useState(false), brief = { ...p.brief, ...presetOf(to, p.brief) }, anew = isShort(brief) !== isShort(p.brief);
  const reshape = !anew && p.source.kind !== 'program' && String(viewportOf(brief)) !== String(viewportOf(p.brief)), make = async () => { setBusy(true); const r = await go(() => call(`/api/projects/${p.id}/copy`, 'POST', { preset: to, again: reshape && again, name: `${p.name}, ${PRESETS[to].name}`.slice(0, 60) })); setBusy(false); if (r) { openFilm(r.id); toast(anew ? 'It has everything the app is known for. Now it gets an idea and scenes of its own.' : r.ask ? 'The storyboard is ready. Record it to fill the new shape.' : 'A copy to change as you like. The first video stays as it is.'); } };
  return <><h4><CopyPlus size={13} aria-hidden="true" />Another version</h4><Field label="For" hint={anew ? `${isShort(brief) ? 'A short is' : 'A longer video is'} a film of its own: a new idea, new scenes and new words, from the app as it is known. This video stays as it is.` : 'The same story and look, in the shape and size that place wants. This video stays as it is.'}>{(id, h) => <Select id={id} aria-describedby={h} value={to} onChange={setTo} options={all.map(([k, v]) => [k, `${v.name}${v.aspect ? ` (${v.aspect})` : ''}`])} />}</Field>
    {reshape && <Switch on={again} onChange={setAgain} note="The app fills the picture. Off, the footage you have is used, with more backdrop around it.">Record the app again in that shape</Switch>}<div className="acts"><Btn size="sm" busy={busy} onClick={make}><CopyPlus size={13} />Make it</Btn></div></>;
}

export function Export({ p, tl, size }) {
  const locked = useStore((s) => s.busy) === p.id, name = plain(p.name), words = useMemo(() => timeline(p), [p]);
  return <div className="insp"><dl className="facts"><div><dt>File</dt><dd title={p.film?.file}>{p.film?.file?.split(/[\\/]/).pop() || 'Not rendered yet'}</dd></div><div><dt>Picture</dt><dd>{size[0]} × {size[1]}, {p.brief.fps} fps</dd></div><div><dt>Length</dt><dd>{clock(tl.dur)}, aimed for about {clock(p.brief.length * 1000)}</dd></div><div><dt>Captions</dt><dd>{p.brief.captions ? 'In the picture, and as a file' : 'As a file'}</dd></div></dl>
    <div className="acts">{p.film && <a className="btn sm" href={`/film/${p.id}`} download={`${name}.mp4`}><Download size={13} />Video</a>}<Btn size="sm" onClick={() => saveAs(new Blob([srt(words)], { type: 'text/plain' }), `${name}.srt`)}><Download size={13} />Captions .srt</Btn><Btn size="sm" onClick={() => saveAs(new Blob([vtt(words)], { type: 'text/vtt' }), `${name}.vtt`)}><Download size={13} />.vtt for the web</Btn><Btn size="sm" onClick={() => copyText(chapters(tl), 'Chapters')}><Copy size={13} />Copy chapters</Btn></div>
    {p.film && !p.fresh && <p className="dim">The cut has changed since this file was made. Render it to bring the file up to date.</p>}
    <Kit p={p} tl={tl} locked={locked} /><Another key={p.id} p={p} /></div>;
}
