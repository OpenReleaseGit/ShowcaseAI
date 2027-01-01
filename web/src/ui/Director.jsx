// The chat with the director. What is said here changes the storyboard next to it, and each change can be taken back.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, CornerDownRight, Square, Undo2 } from 'lucide-react';
import { call, canThink, go, set, take, useStore } from '../lib/api.js';
import { act } from './Gates.jsx';
import { Btn, IconBtn, Spinner } from './kit.jsx';

const drafts = new Map(); // what was written and not sent yet, for as long as the studio is open
const IDEAS = ['Make it shorter and quicker', 'Show more of the app', 'Start with something stronger'];
export default function Director({ p, scene, pickScene, locked }) {
  const thinks = canThink(useStore((s) => s.account)), [text, setText] = useState(drafts.get(p.id) || ''), [sent, setSent] = useState(null), box = useRef(null), input = useRef(null);
  const list = useMemo(() => p.chat || [], [p.chat]), busy = p.talking || sent != null, last = list.at(-1), i = p.scenes.findIndex((s) => s.id === scene?.id), put = (v) => { setText(v); drafts.set(p.id, v); };
  useLayoutEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [list.length, busy]);
  useLayoutEffect(() => { const el = input.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(160, el.scrollHeight + 2)}px`; } }, [text]);
  useEffect(() => { if (sent != null && list.some((m) => m.who === 'you' && m.text === sent && m.at > Date.now() - 6e5)) setSent(null); }, [list, sent]);
  const say = async (words) => { const t = String(words).trim(); if (!t || busy || locked) return; setSent(t); if (t === text.trim()) put(''); const r = await go(async () => take(await call(`/api/projects/${p.id}/talk`, 'POST', { text: t, scene: scene?.id }))); setSent(null); if (!r) setText((v) => v || t); input.current?.focus(); };
  const see = (did) => { const name = /“(.+)”/.exec(did)?.[1], s = name && p.scenes.find((x) => x.title === name); return s ? () => pickScene(s.id) : null; };
  return <div className="talk">
    <ol ref={box} role="log" aria-label="Talk with the director" tabIndex={0}>
      {!list.length && <li className="you-n"><p>Tell the director what you want in your own words. For example “make the search scene shorter” or “don't cover the settings”.</p></li>}
      {list.map((m) => <li key={m.id} className={`${m.who} ${m.bad ? 'bad' : ''}`}><p>{m.text}</p>
        {m.did && <ul className={m.undone ? 'undone' : ''}>{m.did.map((d, k) => { const to = !m.undone && see(d); return <li key={k}><CornerDownRight size={12} aria-hidden="true" />{to ? <button type="button" onClick={to}>{d}</button> : <span>{d}</span>}</li>; })}</ul>}
        {m.undone ? <small>Taken back</small> : m.did && p.history?.last === `talk ${m.id}` && !locked && !busy && <Btn size="sm" onClick={() => act(p, 'undo', {})}><Undo2 size={12} />Take it back</Btn>}
        {m === last && m.options && !busy && <div className="answers">{m.options.map((o) => <Btn key={o} size="sm" disabled={locked} onClick={() => say(o)}>{o}</Btn>)}</div>}</li>)}
      {sent != null && <li className="you"><p>{sent}</p></li>}
      {busy && <li className="director wait"><p><Spinner label="The director is thinking" />Looking at the storyboard and the app</p></li>}
    </ol>
    {!thinks ? <div className="say-b"><Btn kind="pri" onClick={() => set({ sheet: 'setup' })}>Connect an AI to talk</Btn></div> : <form className="say-b" onSubmit={(e) => { e.preventDefault(); say(text); }}>
      {!busy && !locked && !list.some((m) => m.who === 'you') && !last?.options && <div className="answers">{IDEAS.map((o) => <Btn key={o} size="sm" onClick={() => say(o)}>{o}</Btn>)}</div>}
      <div className="say-i"><textarea ref={input} className="inp" rows={1} maxLength={3000} value={text} disabled={locked} aria-label="Say something to the director" placeholder={locked ? 'Wait until this step is done' : i >= 0 ? `About scene ${i + 1}, or the whole video` : 'What should be different?'} onChange={(e) => put(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(text); } }} />
        {busy ? <IconBtn label="Stop" onClick={() => act(p, 'talk/stop')}><Square size={12} fill="currentColor" /></IconBtn> : <button type="submit" className="icon send" aria-label="Send" title="Send" disabled={locked || !text.trim()}><ArrowUp size={15} /></button>}</div>
    </form>}
  </div>;
}
