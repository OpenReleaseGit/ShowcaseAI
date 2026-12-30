// The studio's own parts: buttons, fields and choices that look and behave the same on every screen.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

export const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
// A lens ring, open at the top, and the mark it turns under.
export const Mark = ({ size = 26 }) => <svg width={size} height={size} viewBox="0 0 48 48" className="mark" aria-hidden="true"><circle cx="24" cy="28" r="15.5" fill="none" stroke="currentColor" strokeWidth="6" strokeDasharray="83.4 14" strokeDashoffset="-7" transform="rotate(-90 24 28)" /><path d="M17.5 1h13L24 13z" /></svg>;

export const Spinner = ({ label = 'Working' }) => <span className="spin" role="status" aria-label={label} />;
export function Btn({ kind = '', size = '', className = '', busy, children, ...p }) {
  return <button type="button" className={`btn ${kind} ${size} ${className}`} {...p} disabled={p.disabled || busy} aria-busy={busy || undefined}>{busy ? <Spinner /> : children}</button>;
}
export const IconBtn = ({ label, className = '', children, ...p }) => <button type="button" className={`icon ${className}`} aria-label={label} title={label} {...p}>{children}</button>;

// One of a few, side by side.
export function Seg({ label, value, onChange, options, className = '' }) {
  const box = useRef(null), at = options.findIndex(([v]) => v === value);
  const key = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = (Math.max(0, at) + d + options.length) % options.length; onChange(options[n][0]); box.current.children[n].focus(); };
  return <div className={`seg ${className}`} role="radiogroup" aria-label={label} ref={box}>{options.map(([v, text], i) => <button type="button" key={v} role="radio" aria-checked={v === value} tabIndex={v === value || (at < 0 && !i) ? 0 : -1} onKeyDown={key} onClick={() => onChange(v)}>{text}</button>)}</div>;
}
// One of several, each with a line that says what it is. children(option) may draw something above the name.
export function Cards({ label, value, onChange, options, className = '', art }) {
  const box = useRef(null), at = options.findIndex(([v]) => v === value);
  const key = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = (Math.max(0, at) + d + options.length) % options.length; onChange(options[n][0]); box.current.children[n].focus(); };
  return <div className={`cards ${className}`} role="radiogroup" aria-label={label} ref={box}>{options.map(([v, name, line], i) => <button type="button" key={v} role="radio" aria-checked={v === value} tabIndex={v === value || (at < 0 && !i) ? 0 : -1} onKeyDown={key} onClick={() => onChange(v)}>{art?.(v)}<b>{name}</b>{line && <small>{line}</small>}</button>)}</div>;
}
export function Switch({ on, onChange, children, note, disabled, label }) {
  return <button type="button" className={`switch ${children ? '' : 'bare'}`} role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>{children && <span className="switch-t"><b>{children}</b>{note && <small>{note}</small>}</span>}<i aria-hidden="true" /></button>;
}
// A label above a field, with a line of help under it when there is something to say.
export function Field({ label, hint, error, children, className = '' }) {
  const id = useId();
  return <div className={`field ${className}`}><label htmlFor={id}>{label}</label>{children(id, hint || error ? `${id}-h` : undefined)}{(hint || error) && <small id={`${id}-h`} className={error ? 'err' : ''} role={error ? 'alert' : undefined}>{error || hint}</small>}</div>;
}
export function Area({ value, onChange, className = '', ...p }) {
  const r = useRef(null);
  useLayoutEffect(() => { const el = r.current; el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; }, [value]);
  return <textarea ref={r} rows={p.rows || 1} className={`inp area ${className}`} value={value} onChange={(e) => onChange(e.target.value)} {...p} />;
}
export function Select({ value, onChange, options, ...p }) {
  return <span className="select"><select className="inp" value={value} onChange={(e) => onChange(e.target.value)} {...p}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select><ChevronDown size={16} aria-hidden="true" /></span>;
}
// A slider that shows its value and only reports it once the hand lets go, so nothing is saved a hundred times.
export function Range({ label, value, onChange, min = 0, max = 100, step = 1, unit = '', disabled, marks }) {
  const id = useId(), [v, setV] = useState(value); useEffect(() => setV(value), [value]);
  const done = () => { if (v !== value) onChange(v); };
  return <div className={`range ${disabled ? 'off' : ''}`}><label htmlFor={id}>{label}<output>{marks ? marks(v) : `${v}${unit}`}</output></label><input id={id} type="range" min={min} max={max} step={step} value={v} disabled={disabled} style={{ '--p': `${((v - min) / (max - min)) * 100}%` }} onChange={(e) => setV(+e.target.value)} onPointerUp={done} onKeyUp={done} onBlur={done} /></div>;
}
export function Color({ label, value, onChange }) {
  const id = useId(), [v, setV] = useState(value); useEffect(() => setV(value), [value]);
  return <label className="color" htmlFor={id}><input id={id} type="color" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onChange(v)} /><span>{label}<small>{v}</small></span></label>;
}
// A group of choices that belong together, under one heading.
export const Group = ({ title, note, children, aside }) => <section className="group"><header><div><h3>{title}</h3>{note && <p>{note}</p>}</div>{aside}</header><div className="group-b">{children}</div></section>;
// The less common choices. Closed until asked for.
export function Advanced({ children, title = 'Advanced settings', note = 'The defaults work for most videos' }) {
  return <details className="adv"><summary><span><b>{title}</b><small>{note}</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="adv-b">{children}</div></details>;
}
export const Chip = ({ kind = '', children }) => <span className={`chip ${kind}`}>{children}</span>;
// What a screen shows when there is nothing to show yet.
export const Empty = ({ icon, title, children, action }) => <div className="empty">{icon && <span className="empty-i" aria-hidden="true">{icon}</span>}<h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
export const Notice = ({ kind = 'info', icon, children, action }) => <div className={`notice ${kind}`} role={kind === 'bad' ? 'alert' : 'status'}>{icon}<div>{children}</div>{action}</div>;

export function Sheet({ title, onClose, children, wide }) {
  const box = useRef(null);
  useEffect(() => {
    const was = document.activeElement; box.current.focus();
    // Focus stays inside while the sheet is open.
    const key = (e) => { if (e.key === 'Escape') return onClose(); if (e.key !== 'Tab') return; const all = [...box.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent); if (!all.length) return; const first = all[0], last = all.at(-1); if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } };
    addEventListener('keydown', key); return () => { removeEventListener('keydown', key); was?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && onClose()}><section className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}><div className="sheet-h"><h2>{title}</h2><IconBtn label="Close" onClick={onClose}><X size={18} /></IconBtn></div>{children}</section></div>;
}
// A button that throws work away asks once more, on the button itself.
export function Sure({ ask, run, children, kind = '', ...p }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (sure) { const t = setTimeout(() => setSure(false), 3500); return () => clearTimeout(t); } }, [sure]);
  return <Btn kind={sure ? 'danger' : kind} onClick={() => (sure ? (setSure(false), run()) : setSure(true))} {...p}>{sure ? ask : children}</Btn>;
}
// Tabs over one panel. The panel is <TabPanel id tab> and carries the same id.
export function Tabs({ id, label, value, onChange, options }) {
  const box = useRef(null), at = options.findIndex(([v]) => v === value);
  const key = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], n = e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1 : d ? (at + d + options.length) % options.length : -1; if (n < 0) return; e.preventDefault(); onChange(options[n][0]); box.current.children[n].focus(); box.current.children[n].scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  return <div className="tabs" role="tablist" aria-label={label} ref={box}>{options.map(([v, text, icon]) => <button type="button" key={v} role="tab" id={`${id}-t-${v}`} aria-controls={`${id}-p`} aria-selected={v === value} tabIndex={v === value ? 0 : -1} onKeyDown={key} onClick={() => onChange(v)}>{icon}{text}</button>)}</div>;
}
export const TabPanel = ({ id, tab, children, className = '' }) => <div className={`tabpanel ${className}`} role="tabpanel" id={`${id}-p`} aria-labelledby={`${id}-t-${tab}`} tabIndex={0}>{children}</div>;
