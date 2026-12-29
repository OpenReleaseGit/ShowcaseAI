// A new video, in four steps: the app, the story, the format and the look. Every step can be reached at any time, the
// defaults are good enough to go straight to "Create video", and the sample on the side shows what each choice does.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, FolderOpen, FolderUp, Github, Globe, Laptop, Sparkles } from 'lucide-react';
import { INTENTS, PRESETS, STYLES, frameSize } from '../../../shared/options.js';
import { call, canThink, go, home, openFilm, set, upload, useStore } from '../lib/api.js';
import { Advanced, Area, Btn, Chip, Field, Group, Notice, Seg, Spinner, Switch } from './kit.jsx';
import { BackdropPanel, CameraPanel, CaptionsPanel, FormatPanel, Outline, PointerPanel, StoryPanel, WindowPanel, lengthOf } from './controls.jsx';
import Preview from './Preview.jsx';

const STEPS = [['app', 'App', 'What to film'], ['story', 'Story', 'What to show'], ['format', 'Format', 'Where it goes'], ['look', 'Look', 'How it feels']];
const KINDS = {
  url: { name: 'Web address', icon: Globe, label: 'Address of the app', hint: 'A site that is already online, or one running on this computer', eg: 'https://your-app.com', type: 'url' },
  repo: { name: 'GitHub repo', icon: Github, label: 'Repository', hint: 'It is cloned, installed and started on this computer, then opened in the studio\'s own hidden browser', eg: 'github.com/you/your-app', type: 'text' },
  folder: { name: 'This computer', icon: Laptop, label: 'Project folder', hint: 'A project on this computer. It is installed and started the same way, and your files are not changed', eg: 'C:\\Projects\\my-app', type: 'text' },
};
const FOUND = { repo: 'GitHub repo', folder: 'Project folder', url: 'Web app' };

export default function Compose() {
  const last = useStore((s) => s.last), account = useStore((s) => s.account), voice = useStore((s) => s.voice), busy = useStore((s) => s.busy);
  const [b, setB] = useState(() => ({ ...last, context: '', audience: '', must: '', signin: '', docs: '', story: '', outline: [], intent: 'full', setup: false, bgImage: '', bg: last.bg === 'image' ? 'auto' : last.bg }));
  const [step, setStep] = useState(0), [kind, setKind] = useState('url'), [text, setText] = useState(''), [src, setSrc] = useState(null), [sending, setSending] = useState(false), [err, setErr] = useState({}), [picking, setPicking] = useState('');
  const put = (x) => setB((was) => ({ ...was, ...x })), head = useRef(null), first = useRef(true), zip = useRef(null), field = useRef(null);
  // The address is checked as it is typed, a moment after the last key.
  useEffect(() => { setSrc(null); if (text.trim().length < 4) return; let on = true; const t = setTimeout(() => call('/api/source', 'POST', { text }).then((r) => on && setSrc(r), (e) => on && setSrc({ error: e.message })), 250); return () => { on = false; clearTimeout(t); }; }, [text]);
  useEffect(() => { if (first.current) { first.current = false; return; } head.current?.focus(); scrollTo({ top: 0 }); }, [step]);
  const ok = !!src && !src.error, need = [!canThink(account) && 'an AI', !voice?.ready && 'a narrator'].filter(Boolean);
  // A quick hand presses Next before the address has been looked at: look at it now instead of calling it wrong.
  const sure = async () => { if (src || text.trim().length < 4) return src; const r = await call('/api/source', 'POST', { text }).catch((e) => ({ error: e.message })); setSrc(r); return r; };
  useEffect(() => { if (ok) setErr((e) => (e.source ? { ...e, source: undefined } : e)); }, [ok]);
  const check = async () => { const e = {}, src = await sure(); if (!src || src.error) e.source = src?.error || (text.trim() ? 'The studio does not recognise this yet. Check the spelling.' : 'Tell the studio which app to film.'); if (b.intent === 'feature' && !b.story.trim() && !b.outline.some((s) => s.text.trim())) e.story = 'Say which feature to show, or outline it in steps below.'; setErr(e); return e; };
  const to = async (n) => { if (n > step && step === 0 && (await check()).source) return field.current?.focus(); setStep(n); };
  const make = async () => {
    const e = await check(); if (e.source) { setStep(0); return requestAnimationFrame(() => field.current?.focus()); } if (e.story) return setStep(1);
    if (need.length) return set({ sheet: 'setup' });
    setSending(true); const p = await go(() => call('/api/projects', 'POST', { source: text, brief: b })); setSending(false); if (p) openFilm(p.id);
  };
  const browse = async () => { setPicking('folder'); const r = await go(() => call('/api/folder', 'POST', {})); setPicking(''); if (r?.path) setText(r.path); };
  const unzip = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; setPicking('zip'); const r = await go(() => upload(`/api/upload?name=${encodeURIComponent(f.name)}`, f)); setPicking(''); if (r?.path) setText(r.path); };
  const K = KINDS[kind], [W, H] = frameSize(b.aspect, b.size), id = STEPS[step][0];
  return <div className="page compose" data-step={id}>
    <header className="page-h"><div><h1>New video</h1><p>Four short steps. Only the first one is required.</p></div><Btn onClick={home}>Cancel</Btn></header>
    <nav aria-label="Steps"><ol className="steps">{STEPS.map(([k, name, line], i) => <li key={k}><button type="button" aria-current={i === step ? 'step' : undefined} className={i < step ? 'did' : ''} onClick={() => to(i)}><span className="steps-n" aria-hidden="true">{i < step ? <Check size={14} /> : i + 1}</span><span><b>{name}</b><small>{line}</small></span></button></li>)}</ol></nav>
    <div className="compose-b">
      <form className="compose-f" noValidate onSubmit={(e) => { e.preventDefault(); if (step < 3) to(step + 1); else make(); }}>
        <h2 tabIndex={-1} ref={head} className="compose-h">{['Which app is the video about?', 'What should the video show?', 'Where will the video be posted?', 'How should it look?'][step]}</h2>
        {id === 'app' && <>
          <Group title="App" note="Where the studio finds the app">
            <Seg label="Where the app is" className="wide" value={kind} onChange={(k) => { setKind(k); setText(''); setErr({}); }} options={Object.entries(KINDS).map(([k, x]) => [k, <><x.icon size={16} aria-hidden="true" />{x.name}</>])} />
            <Field label={K.label} hint={K.hint} error={err.source}>{(fid, hint) => <div className="with-btn"><input ref={field} id={fid} aria-describedby={hint} aria-invalid={!!err.source || undefined} className="inp" type={K.type} inputMode={K.type === 'url' ? 'url' : undefined} spellCheck={false} autoComplete="off" autoCapitalize="none" placeholder={K.eg} value={text} onChange={(e) => { setText(e.target.value); setErr({}); }} />
              {kind === 'folder' && <><Btn onClick={browse} busy={picking === 'folder'}><FolderOpen size={16} />Browse</Btn><Btn onClick={() => zip.current.click()} busy={picking === 'zip'}><FolderUp size={16} />Upload a .zip</Btn><input ref={zip} type="file" accept=".zip,application/zip" hidden tabIndex={-1} onChange={unzip} /></>}</div>}</Field>
            <p className="found" aria-live="polite">{ok ? <><Check size={16} aria-hidden="true" /><b>{src.name}</b><Chip>{FOUND[src.kind]}</Chip></> : text.trim().length >= 4 && !src ? <><Spinner label="Checking" />Checking</> : null}</p>
          </Group>
          <Group title="Help the studio understand it" note="Before it plans, the studio opens the app, reads its code if it has it, and reads what you give it here">
            <Field label="Documentation links" hint="Optional. Up to four links: docs, a help centre, a README. The studio reads them and the pages next to them.">{(fid, hint) => <Area id={fid} aria-describedby={hint} rows={2} spellCheck={false} placeholder={'https://docs.your-app.com/getting-started'} value={b.docs} onChange={(v) => put({ docs: v })} />}</Field>
            <Field label="About the app" hint="Optional. What it is for, in your own words.">{(fid, hint) => <Area id={fid} aria-describedby={hint} rows={2} placeholder="A planning board for small teams. The calendar view is new." value={b.context} onChange={(v) => put({ context: v })} />}</Field>
            <Switch on={b.setup} onChange={(v) => put({ setup: v })} note="The app opens for you first, so you can sign in or enter API keys yourself. What you type into key and password fields is never saved or logged, and it is blurred in the video.">Let me set up the app before it is filmed</Switch>
          </Group>
        </>}
        {id === 'story' && <>
          <StoryPanel b={b} put={(x) => { put(x); setErr({}); }} />
          {err.story && <Notice kind="bad">{err.story}</Notice>}
          <Group title="Rough outline" note="Optional. Steps in the order you want them, each with a picture if it helps. The AI treats them as a guide, not a script: it fills the gaps and works around what the app really does.">
            <Outline list={b.outline} onChange={(outline) => { put({ outline }); setErr({}); }} />
          </Group>
        </>}
        {id === 'format' && <FormatPanel b={b} put={put} />}
        {id === 'look' && <><CameraPanel b={b} put={put} adv="hide" /><CaptionsPanel b={b} put={put} /><BackdropPanel b={b} put={put} adv="hide" /><PointerPanel b={b} put={put} adv="hide" /></>}
        <Advanced>
          <Group title="Before filming">
            <Field label="Demo sign-in" hint="The AI reads this and types it. Use a demo account, or switch on setting the app up yourself in step 1.">{(fid, hint) => <Area id={fid} aria-describedby={hint} placeholder="demo@example.com / demo1234" spellCheck={false} value={b.signin} onChange={(v) => put({ signin: v })} />}</Field>
            <Switch on={b.ask} onChange={(v) => put({ ask: v })} note="Shows the commands before they run and the scenes before they are filmed">Ask me before running and before filming</Switch>
          </Group>
          <Group title="Audience">
            <Field label="Who is watching">{(fid) => <Area id={fid} placeholder="Freelance designers" value={b.audience} onChange={(v) => put({ audience: v })} />}</Field>
            <Field label="Must be shown">{(fid) => <Area id={fid} placeholder="Drag and drop on the board, the dark theme" value={b.must} onChange={(v) => put({ must: v })} />}</Field>
          </Group>
          <WindowPanel b={b} put={put} /><CameraPanel b={b} put={put} adv="only" /><BackdropPanel b={b} put={put} adv="only" /><PointerPanel b={b} put={put} adv="only" />
        </Advanced>
        <footer className="compose-n">
          {step > 0 && <Btn onClick={() => to(step - 1)}><ArrowLeft size={16} />Back</Btn>}<span className="sp" />
          {step < 3 && <Btn onClick={make} busy={sending} title="Skip the remaining steps and use the defaults">Create now</Btn>}
          {step < 3 ? <Btn kind="pri" type="submit"><span>Next<span className="lg-only">: {STEPS[step + 1][1]}</span></span><ArrowRight size={16} /></Btn> : <Btn kind="pri" type="submit" busy={sending}><Sparkles size={16} />{need.length ? `Connect ${need.join(' and ')}` : 'Create video'}</Btn>}
        </footer>
        {busy && <p className="dim">Another video is being made. This one starts when it is done.</p>}
      </form>
      <aside className="compose-p" aria-label="Preview and summary">
        <Preview brief={b} />
        <dl className="sum">
          <div><dt>App</dt><dd>{ok ? src.name : 'Not chosen yet'}</dd></div>
          <div><dt>Video</dt><dd>{INTENTS[b.intent].name}, {STYLES[b.style].name.toLowerCase()}{b.outline.length ? `, ${b.outline.length}-step outline` : ''}</dd></div>
          <div><dt>Format</dt><dd>{PRESETS[b.preset].name} · {W} × {H} · {b.fps} fps · {lengthOf(b.length)}</dd></div>
          <div><dt>Look</dt><dd>{b.zoom ? 'Auto zoom' : 'Still camera'}, captions {b.captions ? 'on' : 'off'}, {b.keyFx ? 'keys shown' : 'keys hidden'}</dd></div>
        </dl>
      </aside>
    </div>
  </div>;
}
