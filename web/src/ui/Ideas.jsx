// What the head writer came up with, and what the same hard-nosed viewer said about the finished cut.
import { Lightbulb, RefreshCw } from 'lucide-react';
import { canThink, clock, useStore } from '../lib/api.js';
import { act } from './Gates.jsx';
import { Chip, Sure } from './kit.jsx';

const SHAPE = { bet: 'The bet', riddle: 'The riddle', doubt: 'The sceptic', rescue: 'The rescue', build: 'From nothing', secret: 'The hidden half', swap: 'The old way' };
const plain = (s) => String(s).replace(/,?\s*\(?(?:\b(?:on|at|in|of)\s+)?\bS\d+\b\)?/g, ''); // the numbers of the map mean nothing to a person
const ASPECT = { hook: 'Opening', clear: 'Easy to follow', curious: 'Curiosity', pace: 'Pace', fun: 'Fun', ending: 'Ending' };
// The idea this video tells, and the others it could have told.
export function Ideas({ p }) {
  const x = p.ideas, thinks = canThink(useStore((s) => s.account)), busy = useStore((s) => s.busy), now = x?.list[x.pick], locked = !!busy || !thinks, tell = (idea) => act(p, 'go', { from: 'plan', idea }); if (!now) return <p className="dim">The idea of the video appears here.</p>;
  const redo = p.scenes.some((s) => s.take) ? 'Record it all again?' : 'Rewrite the storyboard?';
  return <div className="ideas"><section className="idea on"><header><Lightbulb size={15} aria-hidden="true" /><Chip>{SHAPE[now.shape]}</Chip>{now.score > 0 && <span className="dim">{now.score} of 10</span>}</header><h3>{now.title}</h3><blockquote>{now.hook}</blockquote><dl><dt>What you want to know</dt><dd>{now.question}</dd>{now.twist && <><dt>The turn</dt><dd>{plain(now.twist)}</dd></>}{now.ending && <><dt>The end</dt><dd>{plain(now.ending)}</dd></>}</dl></section>
    <h4>It could also be told like this</h4><ul>{x.list.map((i, n) => n !== x.pick && <li key={i.title} className="idea"><header><Chip>{SHAPE[i.shape]}</Chip>{i.score > 0 && <span className="dim">{i.score} of 10</span>}</header><b>{i.title}</b><p>{i.hook}</p>{i.leaves && <p className="dim">Where the test viewer would leave: {i.leaves}</p>}<Sure size="sm" ask={redo} disabled={locked} run={() => tell(n)}>Tell it this way</Sure></li>)}</ul>
    <div className="acts"><Sure size="sm" ask={redo} disabled={locked} run={() => tell('new')}><RefreshCw size={13} />Think of others</Sure></div></div>;
}
// The cut as a stranger saw it. The marks are an AI's opinion, and it says so.
export function Verdict({ p, go }) {
  const w = p.watch; if (!w) return null; const first = w.rounds?.[0];
  return <section className="verdict"><header><strong>{w.score}</strong><span>of 10<small>{first < w.score ? `It was ${first} before the dull parts were mended` : 'as a stranger would watch it'}</small></span></header><p>{w.verdict}</p>
    <ul className="marks">{Object.entries(w.marks).map(([k, v]) => <li key={k}><span>{ASPECT[k]}</span><i aria-hidden="true"><b style={{ width: `${v * 10}%` }} /></i><span>{v}</span></li>)}</ul>
    {w.curve?.length > 0 && <><h4>How it held them</h4><ol className="moments">{w.curve.map((c, i) => <li key={i}><button type="button" onClick={() => go?.(c.at * 1000)}><time>{clock(c.at * 1000)}</time><span>{c.why}</span><b className={c.feel < 5 ? 'low' : ''}>{c.feel}</b></button></li>)}</ol></>}
    <p className="dim">This is the opinion of the AI{w.saw ? ', which looked at pictures of the cut' : ', which read the cut and did not see it'}. Yours counts more.</p></section>;
}
