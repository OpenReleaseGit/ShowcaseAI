// The storyboard, gone through on paper before anything is filmed. Every press is looked up in the index, the screen it
// leads to is known from there, and so the next one can be looked up too. What is missing on the way is put in, and what
// is on no screen at all goes back to the planner, who then knows it before the camera runs and not after.
import { reach, route } from './atlas.mjs';
import { find } from './recorder.mjs';

const plain = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), said = (on) => /["“](.*)["”]/.exec(on || '')?.[1] ?? String(on || ''), SHUTS = /^(save|create|add|ok|done|apply|submit|confirm|close|cancel|dismiss|×|x|x icon)\b/i, kindOf = (on) => /^(\w+)\s+["“]/.exec(on || '')?.[1] || '';
// The control of a screen that is meant by a name, or nothing. Close enough in words, and of a kind that fits.
export function useOn(s, on) {
  if (!s || !on) return null; const same = s.uses.find((u) => u.on === on); if (same) return same; const all = s.uses.filter((u) => u.name).map((u, i) => ({ ref: i + 1, role: u.role, name: u.name, u })), x = find(all, on, 0.75); return x?.u || null;
}
const wordsOn = (s, on) => { const w = plain(said(on)); return !!w && [s.name, ...s.words, ...s.rows.flatMap((r) => r.eg), ...s.uses.flatMap((u) => [u.name, ...(u.options || [])])].some((t) => { const k = plain(t); return k && (k.includes(w) || (k.length > 5 && w.includes(k))); }); };
// Words that stand on a screen just so, which is enough to go there for them.
const reads = (s, on) => { const w = plain(said(on)); return w.length > 1 && [s.name, ...s.words, ...s.rows.flatMap((r) => r.eg)].some((t) => { const k = plain(t); return k === w || (w.length > 4 && k.includes(w)); }); };
const edgeOf = (atlas, s, on) => reach(atlas, s.id).ways[s.id]?.find((e) => e.on === on);
const parent = (atlas, s) => { const e = s.kind !== 'page' && atlas.edges.find((x) => x.from === s.id && x.how === 'escape'); return atlas.screens.find((x) => x.id === (e ? e.to : s.on)) || null; };
// The steps from one screen to another, as moves of a hand.
export const steps = (way) => way.map((e) => { const key = e.how === 'escape' ? 'Escape' : /^key "(.+)"$/.exec(e.on)?.[1]; return key ? { do: 'press', key, at: e.from, label: '' } : { do: 'click', on: e.on, at: e.from, label: `Open ${said(e.on)}`.slice(0, 90) }; });
// The nearest screen that has a control, and the way there.
export function wayTo(atlas, from, on, most = 4, words = false) {
  let best = null; for (const s of atlas.screens) { if (s.id === from.id) continue; const u = useOn(s, on) || (words && reads(s, on) ? { on, role: 'text' } : null); if (!u) continue; const way = route(atlas, from.id, s.id); if (way && way.length <= most && (!best || way.length < best.way.length)) best = { s, u, way }; } return best;
}
// Goes through the moves of one scene. start: where it begins when the scene does not say. bridge: whether missing steps are
// put in. typed: what was typed earlier in the film, which is on the screen by then though no index can know it.
export function rehearse(atlas, scene, { start = null, bridge = true, typed = new Set() } = {}) {
  const by = (id) => atlas.screens.find((s) => s.id === id), out = [], gaps = []; let at = by(scene.at) || start || by(atlas.home) || atlas.screens[0], blind = false, shut = false; if (!at) return { moves: scene.moves || [], gaps, end: null };
  const go = (id, x = false) => { at = by(id) || at; blind = x; };
  for (const m of scene.moves || []) {
    const { at: _a, lost: _l, ...own } = m; if (m.text && m.do === 'type') typed.add(plain(m.text));
    if (!m.on) { out.push({ ...own, ...(blind ? {} : { at: at.id }) }); if (m.do === 'press') { const e = m.key === 'Escape' ? parent(atlas, at) && { to: parent(atlas, at).id } : edgeOf(atlas, at, `key "${m.key}"`); if (e) go(e.to); else if (m.key === 'Enter') shut = true; } continue; }
    let u = useOn(at, m.on); const words = /^(show|hover|wait)$/.test(m.do) || /^(text|heading|image)$/.test(kindOf(m.on));
    // A dialog that was just confirmed is gone by now. Its page is where things go on.
    if (!u && shut && parent(atlas, at) && useOn(parent(atlas, at), m.on)) { at = parent(atlas, at); u = useOn(at, m.on); }
    if (!u && !blind) {
      const mine = [...typed].some((t) => t && (plain(said(m.on)).includes(t) || t.includes(plain(said(m.on))))), here = words && wordsOn(at, m.on); if (mine && shut) at = parent(atlas, at) || at; if (!mine && !here) {
        const w = wayTo(atlas, at, m.on, 4, words); if (w && bridge) { out.push(...steps(w.way)); at = w.s; u = w.u; } else if (w) { at = w.s; u = w.u; } else if (!words) gaps.push({ on: m.on, at }); }
    }
    const known = !!u; out.push({ ...own, ...(known && bridge ? { on: u.on } : {}), ...(blind && !known ? {} : { at: at.id }), ...(gaps.at(-1)?.on === m.on && !known ? { lost: true } : {}) }); shut = false; if (!/^(click|double|right|choose|type)$/.test(m.do)) continue;
    if (m.do === 'type') { shut = !!m.enter; continue; } const e = known && edgeOf(atlas, at, u.on); if (e) { go(e.to); continue; }
    if (at.kind === 'menu') { const p = parent(atlas, at); if (p) { const was = blind; go(p.id, was || !u?.done); } continue; }
    shut = at.kind !== 'page' && SHUTS.test(said(m.on)); if (!shut && known && !u.done && !u.gives && !u.current && !/^(checkbox|switch|radio|select|textbox)$/.test(u.role)) blind = true;
  }
  return { moves: out, gaps, end: shut ? parent(atlas, at) || at : at };
}
// A whole film. What is wrong is said in words the planner can act on.
export function rehearseAll(atlas, scenes, opts = {}) {
  let start = null; const wrong = [], typed = new Set(), all = scenes.map((s, i) => {
    const r = rehearse(atlas, s, { ...opts, start, typed }); start = r.end; for (const g of r.gaps) { const has = g.at.uses.filter((u) => u.name && !u.row && !/^icon at/.test(u.name)).map((u) => u.on).slice(0, 24).join(', '); wrong.push(`scene ${i + 1} uses ${g.on}, which is on no screen of the map. At that moment ${g.at.id} "${g.at.name}" is open, with: ${has}`); } return { ...s, moves: r.moves };
  }); return { scenes: all, wrong };
}
// The steps of the instructions in which the person wrote down every press. Their scene does exactly those, in that order.
export const same = (a, b) => a.do === b.do && plain(said(a.on || a.key || a.for)) === plain(said(b.on || b.key || b.for));
export function obey(scenes, outline = []) {
  const out = scenes.map((s) => ({ ...s })); outline.forEach((step, k) => {
    if (!step.moves?.length) return; let s = out.find((x) => x.covers?.includes(k + 1)); const at = step.moves[0].at || step.page?.id || '';
    if (!s) { const before = out.findLastIndex((x) => x.covers?.some((c) => c < k + 1)); s = { title: (step.text || step.page?.name || `Step ${k + 1}`).split(/\s+/).slice(0, 4).join(' ').slice(0, 48), goal: step.text || `Do this, press by press: ${step.moves.map((m) => m.label || `${m.do} ${m.on || m.key || ''}`).join(', ')}`.slice(0, 900), why: '', because: '', open: '', end: '', moves: [], covers: [k + 1] }; out.splice(before + 1, 0, s); }
    const was = s.moves || [], mine = step.moves.map((m) => { const o = was.find((x) => same(x, m)); return { ...m, label: m.label || o?.label || '', mine: true }; }), first = !s.exact; s.moves = first ? mine : [...s.moves, ...mine]; if (first) { s.exact = true; if (at) s.at = at; s.end = ''; }
  }); return out;
}
// In words, for an AI that is at the controls and looks for a control that is somewhere else.
export function directions(atlas, here, wants) {
  const out = []; for (const on of wants) { if (!on || useOn(here, on)) continue; const w = wayTo(atlas, here, on, 6); if (w) out.push(`${w.u.on} is on ${w.s.id} "${w.s.name}". The way there: ${steps(w.way).map((m) => (m.key ? `press ${m.key}` : `click ${m.on}`)).join(', then ')}.`); } return out.join('\n');
}
