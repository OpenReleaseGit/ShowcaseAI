// What the person hands over as files: pictures for the outline and the backdrop, a project as a zip, a folder they
// point to. Everything is checked for what it really is before it is kept.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, normalize, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { read } from './docs.mjs';
import { ffmpeg } from './ffmpeg.mjs';
import { secretFile } from './source.mjs';
import { STATE, dirOf } from './store.mjs';

const oops = (m, status = 400) => Object.assign(new Error(m), { status });
const id = () => randomBytes(6).toString('hex');
export const INBOX = join(STATE, 'inbox'), UPLOADS = join(STATE, 'uploads');
for (const d of [INBOX, UPLOADS]) mkdirSync(d, { recursive: true });
// What was handed over and never used is cleared out after a week.
for (const d of [INBOX, UPLOADS]) for (const f of readdirSync(d)) { try { if (Date.now() - statSync(join(d, f)).mtimeMs > 7 * 864e5) rmSync(join(d, f), { recursive: true, force: true }); } catch { /* in use */ } }

// ---------- Pictures ----------
export const IMAGE_MOST = 8e6, ASSET = /^[0-9a-f]{12}\.(jpg|png|webp)$/, GIVEN = /^[0-9a-f]{12}\.(jpg|png|webp|txt)$/, SONG = /^[0-9a-f]{12}\.mp3$/;
// A picture is what its first bytes say it is, whatever it is called.
const kindOf = (b) => (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : '');
export function keepImage(buf, dir = INBOX) {
  const kind = kindOf(buf); if (!kind) throw oops('That is not a picture this can use. Use a JPEG, PNG or WebP.');
  mkdirSync(dir, { recursive: true }); const file = `${id()}.${kind}`; writeFileSync(join(dir, file), buf, { mode: 0o600 }); return file;
}
// Something that goes with the instructions: a picture, or notes of any kind. Of a PDF, a Word file or a slide deck the words are kept.
export async function keepFile(buf, name = '', dir = INBOX) {
  const label = basename(String(name)).slice(0, 80) || 'File'; if (kindOf(buf)) return { file: keepImage(buf, dir), name: label };
  let text = ''; const start = buf.subarray(0, 4).toString('latin1');
  if (start === '%PDF') text = await pdfText(buf); else if (start === 'PK\x03\x04') text = officeText(buf); else try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* not text */ }
  if (!text.trim() || text.includes('\0')) throw oops(start === '%PDF' ? 'There are no words in this PDF that can be read. It may be a scan. Upload its pages as pictures instead.' : 'This can use pictures (JPEG, PNG, WebP), PDF, Word and PowerPoint files, and text files such as .txt, .md, .csv or .html.');
  if (/\.html?$/i.test(label)) text = read(text, 'http://localhost/').text; mkdirSync(dir, { recursive: true }); const file = `${id()}.txt`; writeFileSync(join(dir, file), text.slice(0, 200e3), { mode: 0o600 }); return { file, name: label };
}
// The words of a PDF. Only the first pages: nobody writes a video brief longer than that.
async function pdfText(buf) {
  const { extractText, getDocumentProxy } = await import('unpdf');
  try { const pdf = await getDocumentProxy(new Uint8Array(buf), { maxImageSize: 4e6, verbosity: 0 }), { text } = await extractText(pdf, { pages: Array.from({ length: Math.min(80, pdf.numPages) }, (_, i) => i + 1) }); return [text].flat().join('\n\n').trim(); }
  catch (e) { throw oops(e.name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This PDF could not be read.'); }
}
// The words of a Word file or a slide deck, which are zips of XML.
const plainXml = (xml) => xml.replace(/<w:tab\/>|<w:tab [^>]*\/>/g, '\t').replace(/<(w|a):br[^>]*\/>/g, '\n').replace(/<\/(w|a):p>/g, '\n').replace(/<\/w:tc>/g, '\t').replace(/<w:(instrText|delText)[^>]*>[\s\S]*?<\/w:\1>/g, '').replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export function officeText(buf) {
  const files = new Map(), e = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); if (e < 0) return '';
  try {
    for (let o = buf.readUInt32LE(e + 16), i = 0, n = buf.readUInt16LE(e + 10); i < n && buf.readUInt32LE(o) === 0x02014b50; i++) {
      const method = buf.readUInt16LE(o + 10), packed = buf.readUInt32LE(o + 20), len = buf.readUInt16LE(o + 28), local = buf.readUInt32LE(o + 42), name = buf.subarray(o + 46, o + 46 + len).toString('utf8'); o += 46 + len + buf.readUInt16LE(o + 30) + buf.readUInt16LE(o + 32);
      if (!/^(word\/document|ppt\/slides\/slide\d+)\.xml$/.test(name)) continue; const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), data = buf.subarray(from, from + packed);
      files.set(name, (method === 8 ? inflateRawSync(data, { maxOutputLength: 40e6 }) : data).toString('utf8'));
    }
  } catch { throw oops('This file could not be read. It may be damaged.'); }
  return [...files].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([, xml]) => plainXml(xml)).filter(Boolean).join('\n\n');
}
// Music of the person's own, whatever kind of sound file it came as. It is kept at the loudness of the built-in pieces.
export const SONG_MOST = 60e6;
export async function keepSong(buf, name = '', dir = INBOX) {
  mkdirSync(dir, { recursive: true }); const key = id(), from = join(dir, `${key}.part`), file = `${key}.mp3`; writeFileSync(from, buf, { mode: 0o600 });
  try { await ffmpeg(['-i', from, '-vn', '-map', '0:a:0', '-t', '900', '-af', 'loudnorm=I=-20:TP=-2:LRA=9', '-ar', '48000', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', join(dir, file)]); }
  catch (e) { rmSync(join(dir, file), { force: true }); if (/missing/.test(e.message)) throw e; throw oops('That is not a sound file this can use. Use an MP3, WAV, M4A, OGG or FLAC.'); } finally { rmSync(from, { force: true }); }
  return { file, name: basename(String(name)).replace(/\.\w{2,5}$/, '').slice(0, 60) || 'Your music' };
}
export const assetsOf = (project) => join(dirOf(project), 'asset');
// Pictures a new project names come out of the inbox into the project's own folder. Names that lead nowhere are dropped.
export function adopt(project, brief) {
  const dir = assetsOf(project), take = (f) => { if (!GIVEN.test(f || '')) return ''; const to = join(dir, f); if (existsSync(to)) return f; const from = join(INBOX, f); if (!existsSync(from)) return ''; mkdirSync(dir, { recursive: true }); copyFileSync(from, to); rmSync(from, { force: true }); return f; };
  brief.bgImage = take(brief.bgImage); if (brief.bg === 'image' && !brief.bgImage) brief.bg = 'auto';
  if (!SONG.test(brief.musicFile || '') || !existsSync(join(dir, brief.musicFile))) brief.musicFile = ''; if (brief.music === 'own' && !brief.musicFile) brief.music = 'none';
  brief.outline = (brief.outline || []).map((s) => { const image = take(s.image); return { text: s.text, ...(s.page ? { page: s.page } : {}), ...(image ? { image } : {}), ...(s.moves ? { moves: s.moves } : {}) }; }).filter((s) => s.text || s.image || s.moves || s.page);
  brief.files = (brief.files || []).filter((f) => take(f.file));
  return brief;
}
export const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// The pictures of the instructions, for an AI that can look at them: those of the steps first, then the uploaded ones.
export const pictures = (project, { outline = [], files = [] }) => [...outline, ...files.filter((f) => ASSET.test(f.file)).map((f) => ({ image: f.file }))].filter((s) => s.image).map((s) => { try { return { type: MIME[s.image.split('.').pop()], data: readFileSync(join(assetsOf(project), s.image)).toString('base64') }; } catch { return null; } }).filter(Boolean);

// What the uploaded notes say.
export const texts = (project, files = []) => files.filter((f) => f.file.endsWith('.txt')).map((f) => { try { return { name: f.name, text: readFileSync(join(assetsOf(project), f.file), 'utf8') }; } catch { return null; } }).filter(Boolean);

// ---------- A project as a zip ----------
export const ZIP_MOST = 400e6;
const SKIP = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.next', '.nuxt', 'target', '.cache', '.turbo', '__MACOSX']);
// Unpacks a zip without its keys and without what can be installed again. Resolves with the folder the project is in.
export function unzip(file, dir) {
  const fd = openSync(file, 'r'), size = statSync(file).size, at = (n, pos) => { const b = Buffer.alloc(n); readSync(fd, b, 0, n, pos); return b; };
  try {
    const tail = at(Math.min(size, 66000), Math.max(0, size - 66000)), e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); if (e < 0) throw oops('That file is not a zip.');
    const count = tail.readUInt16LE(e + 10), len = tail.readUInt32LE(e + 12), start = tail.readUInt32LE(e + 16); if (start === 0xffffffff || count === 0xffff) throw oops('That zip is too large. Point to the folder instead.');
    const cd = at(len, start); let o = 0, total = 0, files = 0;
    for (let i = 0; i < count && o + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(o) !== 0x02014b50) break;
      const method = cd.readUInt16LE(o + 10), packed = cd.readUInt32LE(o + 20), plain = cd.readUInt32LE(o + 24), n = cd.readUInt16LE(o + 28), m = cd.readUInt16LE(o + 30), k = cd.readUInt16LE(o + 32), local = cd.readUInt32LE(o + 42), name = cd.subarray(o + 46, o + 46 + n).toString('utf8').replace(/\\/g, '/');
      o += 46 + n + m + k;
      const parts = name.split('/').filter(Boolean), to = normalize(join(dir, ...parts));
      if (name.endsWith('/') || !parts.length || parts.some((p) => p === '..' || SKIP.has(p)) || secretFile(parts.at(-1)) || !to.startsWith(dir + sep)) continue;
      if (packed === 0xffffffff || plain === 0xffffffff || (method !== 0 && method !== 8)) continue; // a file this size, or packed this way, is no source code
      total += plain; if (total > 1.5e9 || ++files > 60000) throw oops('That zip holds too much. Point to the folder instead.');
      const head = at(30, local); if (head.readUInt32LE(0) !== 0x04034b50) continue;
      const data = at(packed, local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28));
      mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, method === 8 ? inflateRawSync(data, { maxOutputLength: Math.max(plain, 1) + 1024 }) : data);
    }
    if (!files) throw oops('There is nothing in that zip that can be used.');
  } finally { closeSync(fd); }
  // A zip of one folder is that folder.
  const top = readdirSync(dir, { withFileTypes: true }); return top.length === 1 && top[0].isDirectory() ? join(dir, top[0].name) : dir;
}
// Takes a zip as it arrives and hands back the folder it was unpacked into.
export async function keepZip(req, name = '') {
  const key = id(), file = join(UPLOADS, `${key}.zip`), dir = join(UPLOADS, key), out = createWriteStream(file, { mode: 0o600 }); let n = 0;
  try {
    for await (const c of req) { n += c.length; if (n > ZIP_MOST) throw oops('That zip is too large. Point to the folder instead.', 413); if (!out.write(c)) await new Promise((r) => out.once('drain', r)); }
    await new Promise((ok, no) => { out.once('error', no); out.end(ok); });
    mkdirSync(dir, { recursive: true }); const root = unzip(file, dir), label = basename(String(name)).replace(/\.zip$/i, '').replace(/[^\w .-]+/g, ' ').trim().slice(0, 60);
    return { path: root, name: label || basename(root) };
  } catch (e) { out.destroy(); rmSync(dir, { recursive: true, force: true }); throw e; } finally { rmSync(file, { force: true }); }
}

// ---------- A folder on this computer ----------
const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 10 * 60e3 }, (e, out) => ok(e?.code === 'ENOENT' ? null : String(out || '').trim())));
// Opens the computer's own folder dialog. Resolves with the path, with '' when the person closed it, or with null when
// this computer has no such dialog to offer.
export async function pickFolder() {
  if (process.platform === 'win32') return run('powershell.exe', ['-NoProfile', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Choose the folder of the app'; $d.ShowNewFolderButton = $false; $w = New-Object System.Windows.Forms.Form; $w.TopMost = $true; if ($d.ShowDialog($w) -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }"]);
  if (process.platform === 'darwin') return run('osascript', ['-e', 'POSIX path of (choose folder with prompt "Choose the folder of the app")']);
  return (await run('zenity', ['--file-selection', '--directory', '--title=Choose the folder of the app'])) ?? run('kdialog', ['--getexistingdirectory']);
}
// The same for one program.
export async function pickProgram() {
  if (process.platform === 'win32') return run('powershell.exe', ['-NoProfile', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Choose the program'; $d.Filter = 'Programs (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd'; $d.DereferenceLinks = $false; $w = New-Object System.Windows.Forms.Form; $w.TopMost = $true; if ($d.ShowDialog($w) -eq 'OK') { [Console]::Out.Write($d.FileName) }"]);
  return run('zenity', ['--file-selection', '--title=Choose the program']);
}
