// The narrator that comes with the app: Kokoro, an open voice model small enough to run on any processor. It needs no
// other program, no account and no internet. The portable app carries the model; from source it is downloaded once.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { closeSync, createWriteStream, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATE } from '../store.mjs';

const FROM = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/';
export const FILES = {
  model: { name: 'kokoro-v1.0.int8.onnx', size: 92361271, sha256: '6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb' },
  voices: { name: 'voices-v1.0.bin', size: 28214398, sha256: 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d' },
};
const NEAR = fileURLToPath(new URL('../../runtime/voice', import.meta.url)), OWN = join(STATE, 'voice-model');
const RATE = 24000, MOST = 500; // the model reads at most 510 sounds at a time

const whole = (dir, f) => { try { return statSync(join(dir, f.name)).size === f.size; } catch { return false; } };
const place = () => [process.env.SHOWCASE_VOICE_MODEL, NEAR, OWN].filter(Boolean).find((d) => Object.values(FILES).every((f) => whole(d, f)));
export const status = () => ({ ready: !!place(), size: FILES.model.size + FILES.voices.size, busy: !!fetching });

let fetching = null;
export const setup = (args) => (fetching ||= download(args).finally(() => { fetching = null; }));
async function download({ note = () => {}, signal } = {}) {
  if (place()) return note('Ready', 1);
  mkdirSync(OWN, { recursive: true });
  const total = status().size; let done = 0;
  for (const f of Object.values(FILES)) {
    if (whole(OWN, f)) { done += f.size; continue; }
    const part = join(OWN, `${f.name}.part`), r = await fetch(FROM + f.name, { signal }); if (!r.ok) throw new Error(`The voice could not be downloaded (${r.status}). Check the internet connection and try again.`);
    const out = createWriteStream(part), hash = createHash('sha256'); let bad; out.on('error', (e) => { bad = e; });
    for await (const b of r.body) { if (bad) throw bad; hash.update(b); done += b.length; note(`Downloading the voice, ${Math.round(done / 1e6)} of ${Math.round(total / 1e6)} MB`, done / total); if (!out.write(b)) await once(out, 'drain'); }
    await new Promise((ok, no) => { out.once('error', no); out.end(ok); });
    if (hash.digest('hex') !== f.sha256) { rmSync(part, { force: true }); throw new Error('The voice download was damaged. Try again.'); }
    renameSync(part, join(OWN, f.name));
  }
  note('Ready', 1);
}

// ---------- From words to sounds ----------
const VOCAB = JSON.parse(readFileSync(new URL('./vocab.json', import.meta.url), 'utf8'));
const PUNCT = /(\s*[;:,.!?—…"“”()]+\s*)+/g;
const ONES = { '%': ' percent', '&': ' and ', '+': ' plus ', '=': ' equals ', '@': ' at ', '#': ' number ', '/': ' ', '\\': ' ', '→': ' to ', '•': ', ', '×': ' by ', '~': ' about ', '_': ' ' };
// What the reader would say for signs that are not words.
export const plain = (t) => t.replace(/[‘’]/g, "'").replace(/[«»]/g, '"').replace(/ [–-] /g, ' — ').replace(/–/g, '-')
  .replace(/\b(Dr|Mr|Mrs|Ms)\. /g, (m, x) => ({ Dr: 'Doctor ', Mr: 'Mister ', Mrs: 'Missus ', Ms: 'Miz ' })[x]).replace(/\be\.g\./gi, 'for example').replace(/\bi\.e\./gi, 'that is').replace(/\betc\./gi, 'et cetera')
  .replace(/([$£€])(\d[\d,]*)(?:\.(\d{2}))?/g, (m, s, a, b) => { const [one, many] = { $: ['dollar', 'dollars'], '£': ['pound', 'pounds'], '€': ['euro', 'euros'] }[s]; return `${a} ${a === '1' ? one : many}${b && +b ? ` ${+b}` : ''}`; })
  .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d+)\.(\d+)/g, (m, a, b) => `${a} point ${[...b].join(' ')}`).replace(/(\w)\.(?=\w)/g, '$1 dot ').replace(/(\d)-(\d)/g, '$1 to $2')
  .replace(/[%&+=@#/\\→•×~_]/g, (c) => ONES[c]).replace(/\s+/g, ' ').trim();

let speaker; const sounds = async (text, lang) => (await (speaker ||= import('phonemizer'))).phonemize(text, lang);
export async function phonemes(text, british) {
  const t = plain(text), out = []; let at = 0;
  const say = async (w) => { if (/[\p{L}\p{N}]/u.test(w)) out.push((await sounds(w, british ? 'en' : 'en-us')).join(' ')); };
  for (const m of t.matchAll(PUNCT)) { await say(t.slice(at, m.index)); out.push(m[0]); at = m.index + m[0].length; }
  await say(t.slice(at));
  let s = out.join('').replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g, ' ').replace(/ z(?=[;:,.!?—…"“” ]|$)/g, 'z');
  if (!british) s = s.replace(/(?<=nˈaɪn)ti(?!ː)/g, 'di');
  return [...s].filter((c) => c in VOCAB).join('').replace(/\s+/g, ' ').trim();
}
// Too long for one breath: cut at the end of a sentence, or at a comma, or between words.
export function breaths(s, most = MOST) {
  const out = [];
  while (s.length > most) { const head = s.slice(0, most), cut = [/[.!?…][^.!?…]*$/, /[;:,—][^;:,—]*$/, / [^ ]*$/].map((re) => head.search(re)).find((i) => i > most * 0.4) ?? most - 1; out.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim(); }
  if (s) out.push(s); return out;
}

// ---------- From sounds to a voice ----------
// voices-v1.0.bin is a zip of plain tables, one per voice: 510 rows, one for each length of text, of 256 numbers.
const styles = new Map();
function styleOf(id, dir) {
  if (styles.has(id)) return styles.get(id);
  const fd = openSync(join(dir, FILES.voices.name), 'r');
  try {
    const { size } = statSync(join(dir, FILES.voices.name)), read = (n, at) => { const b = Buffer.alloc(n); readSync(fd, b, 0, n, at); return b; };
    const tail = read(Math.min(size, 66000), Math.max(0, size - 66000)), end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), cd = read(tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16));
    for (let o = 0; o + 46 <= cd.length;) {
      const n = cd.readUInt16LE(o + 28), name = cd.subarray(o + 46, o + 46 + n).toString(), local = cd.readUInt32LE(o + 42), len = 510 * 256 * 4;
      if (name === `${id}.npy`) { const h = read(30, local), from = local + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), head = read(10, from), b = read(len, from + 10 + head.readUInt16LE(8)); const f = new Float32Array(510 * 256); for (let i = 0; i < f.length; i++) f[i] = b.readFloatLE(i * 4); styles.set(id, f); return f; }
      o += 46 + n + cd.readUInt16LE(o + 30) + cd.readUInt16LE(o + 32);
    }
  } finally { closeSync(fd); }
  throw new Error('That voice is not in the voice file. Pick another one.');
}
let engine = null, idle;
const load = () => (engine ||= (async () => {
  const dir = place(); if (!dir) throw Object.assign(new Error('The built-in voice is not on this computer yet.'), { code: 'no_voice' });
  const ort = (await import('onnxruntime-node')).default, session = await ort.InferenceSession.create(join(dir, FILES.model.name), { intraOpNumThreads: Math.max(1, Math.min(8, availableParallelism() - 1)), graphOptimizationLevel: 'all' });
  return { ort, session, dir };
})().catch((e) => { engine = null; throw e; }));
export async function stop() { clearTimeout(idle); const e = await engine?.catch(() => null); engine = null; await e?.session.release().catch(() => {}); }

let turn = Promise.resolve();
// One line at a time: two would only fight for the processor. Resolves with { rate, data }.
export function speak(args) { const mine = turn.then(() => read(args)); turn = mine.catch(() => {}); return mine; }
async function read({ text, voice, speed = 1, signal }) {
  signal?.throwIfAborted(); clearTimeout(idle); const { ort, session, dir } = await load(), style = styleOf(voice, dir), parts = [];
  for (const s of breaths(await phonemes(text, /^b/.test(voice)))) {
    signal?.throwIfAborted(); const ids = [...s].map((c) => BigInt(VOCAB[c])), row = Math.min(509, ids.length) * 256;
    const { audio } = await session.run({ tokens: new ort.Tensor('int64', BigInt64Array.from([0n, ...ids, 0n]), [1, ids.length + 2]), style: new ort.Tensor('float32', style.slice(row, row + 256), [1, 256]), speed: new ort.Tensor('float32', [speed], [1]) });
    parts.push(audio.data);
  }
  idle = setTimeout(stop, 5 * 60e3); idle.unref(); if (!parts.length) throw new Error('There is nothing to read in that line.');
  const data = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { data.set(p, o); o += p.length; } return { rate: RATE, data };
}
