// What the person hands over as files: pictures for the outline and the backdrop, a project as a zip, a folder they
// point to. Everything is checked for what it really is before it is kept.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, normalize, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { read } from './docs.mjs';
import { secretFile } from './source.mjs';
import { STATE, dirOf } from './store.mjs';

const oops = (m, status = 400) => Object.assign(new Error(m), { status });
const id = () => randomBytes(6).toString('hex');
export const INBOX = join(STATE, 'inbox'), UPLOADS = join(STATE, 'uploads');
for (const d of [INBOX, UPLOADS]) mkdirSync(d, { recursive: true });
// What was handed over and never used is cleared out after a week.
for (const d of [INBOX, UPLOADS]) for (const f of readdirSync(d)) { try { if (Date.now() - statSync(join(d, f)).mtimeMs > 7 * 864e5) rmSync(join(d, f), { recursive: true, force: true }); } catch { /* in use */ } }

// ---------- Pictures ----------
export const IMAGE_MOST = 8e6, ASSET = /^[0-9a-f]{12}\.(jpg|png|webp)$/, GIVEN = /^[0-9a-f]{12}\.(jpg|png|webp|txt)$/;
// A picture is what its first bytes say it is, whatever it is called.
const kindOf = (b) => (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : '');
export function keepImage(buf, dir = INBOX) {
  const kind = kindOf(buf); if (!kind) throw oops('That is not a picture this can use. Use a JPEG, PNG or WebP.');
  mkdirSync(dir, { recursive: true }); const file = `${id()}.${kind}`; writeFileSync(join(dir, file), buf, { mode: 0o600 }); return file;
}
// Something that goes with the instructions: a picture, or notes of any kind that are plain text inside.
export function keepFile(buf, name = '', dir = INBOX) {
  const label = basename(String(name)).slice(0, 80) || 'File'; if (kindOf(buf)) return { file: keepImage(buf, dir), name: label };
  let text = ''; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* not text */ } if (!text.trim() || text.includes('\0') || text.startsWith('%PDF')) throw oops('This can use pictures (JPEG, PNG, WebP) and text files, such as .txt, .md, .csv or .html. Copy the text out of other files, such as a PDF or a Word file, into the instructions.');
  if (/\.html?$/i.test(label)) text = read(text, 'http://localhost/').text; mkdirSync(dir, { recursive: true }); const file = `${id()}.txt`; writeFileSync(join(dir, file), text.slice(0, 200e3), { mode: 0o600 }); return { file, name: label };
}
export const assetsOf = (project) => join(dirOf(project), 'asset');
// Pictures a new project names come out of the inbox into the project's own folder. Names that lead nowhere are dropped.
export function adopt(project, brief) {
  const dir = assetsOf(project), take = (f) => { if (!GIVEN.test(f || '')) return ''; const to = join(dir, f); if (existsSync(to)) return f; const from = join(INBOX, f); if (!existsSync(from)) return ''; mkdirSync(dir, { recursive: true }); copyFileSync(from, to); rmSync(from, { force: true }); return f; };
  brief.bgImage = take(brief.bgImage); if (brief.bg === 'image' && !brief.bgImage) brief.bg = 'auto';
  brief.outline = (brief.outline || []).map((s) => { const image = take(s.image); return { text: s.text, ...(s.page ? { page: s.page } : {}), ...(image ? { image } : {}) }; }).filter((s) => s.text || s.image || s.page);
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
