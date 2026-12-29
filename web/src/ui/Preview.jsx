// What the video will look like with the choices made so far, on sample footage, drawn by the code that draws the film.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { frameSize } from '../../../shared/options.js';
import { draw, lookKey } from '../../../shared/compose.js';
import { assetUrl } from '../lib/api.js';
import { artOf } from '../lib/player.js';
import { sample } from '../lib/sample.js';
import { quiet } from './kit.jsx';

const STILL = 4300; // a moment with a caption, the pointer and typed keys all in view
export default function Preview({ brief, id = null }) {
  const cv = useRef(null), [play, setPlay] = useState(!quiet), [fonts, setFonts] = useState(0), [W, H] = frameSize(brief.aspect, 540);
  const key = JSON.stringify([lookKey(brief), brief.aspect, brief.viewport, brief.style, brief.follow, brief.zoom, brief.intensity, brief.transition]);
  const made = useMemo(() => sample(brief), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.fonts.ready.then(() => setFonts(1)); }, []);
  useEffect(() => {
    const c = cv.current.getContext('2d', { alpha: false }), { film, tl, pic } = made; let raf = 0, on = true; const t0 = performance.now();
    const paint = (T) => draw(c, cv.current.width, cv.current.height, film, Math.min(T, tl.dur - 1), pic);
    if (film.bg.kind === 'image' && film.bg.image) artOf(assetUrl(id, film.bg.image)).then((a) => { film.art = a; if (on && !play) paint(STILL); });
    if (!play) { paint(STILL); return () => { on = false; }; }
    const loop = (now) => { paint((now - t0) % (tl.dur + 700)); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
    return () => { on = false; cancelAnimationFrame(raf); };
  }, [made, play, fonts, id]);
  return <figure className="preview">
    <div className="preview-c" style={{ '--a': W / H }}><canvas ref={cv} width={W * 2} height={H * 2} role="img" aria-label={`Sample of the video at ${brief.aspect}`} /></div>
    <figcaption><span>Sample footage. Your app takes its place.</span><button type="button" className="icon" aria-label={play ? 'Pause the sample' : 'Play the sample'} title={play ? 'Pause' : 'Play'} onClick={() => setPlay(!play)}>{play ? <Pause size={16} /> : <Play size={16} />}</button></figcaption>
  </figure>;
}
