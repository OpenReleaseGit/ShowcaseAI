// A real virtual machine for apps that should not run on the person's own Windows. It is Windows Sandbox: a clean copy of
// Windows with a kernel of its own, kept apart by the processor, thrown away when it closes. Windows Pro, Enterprise and
// Education bring it along; Home does not. The app, its browser and the hidden desktop all run in there. Only pictures
// and answers come out. The other side of this file is guest.mjs.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, totalmem, uptime } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { SECRET } from './source.mjs';
import { HELPER } from './stage.mjs';
import { STATE, Settings, load, save } from './store.mjs';
import { dial, join2, line } from './wire.mjs';

const { basename, dirname, join, relative, sep } = path, pause = (ms) => new Promise((r) => setTimeout(r, ms));
// The tests run the other side as an ordinary program on this computer.
const LOCAL = process.env.SHOWCASE_VM === 'local', win = process.platform === 'win32', SYS = process.env.SYSTEMROOT || 'C:\\Windows', BOX = join(SYS, 'System32', 'WindowsSandbox.exe'), HOME = join(STATE, 'vm'), LAST = join(STATE, 'vm.json');
const run = (cmd, args, timeout = 20e3) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 4e6 }, (e, out) => ok({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, out: String(out || '') })));
const ps = (script, timeout) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue'; ${script}`, 'utf16le').toString('base64')], timeout);
const oops = (m, code) => Object.assign(new Error(m), { code });

// ---------- Whether this computer has it ----------
let edition = null;
// ready: can be used. off: this Windows has it, switched off. restart: switched on, not there yet. home, none: not here.
export async function status() {
  if (LOCAL) return { state: 'ready' }; if (!win) return { state: 'none' };
  edition ??= /EditionID\s+REG_SZ\s+(\S+)/.exec((await run('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', '/v', 'EditionID'])).out)?.[1] || '';
  return { state: stateOf(edition, existsSync(BOX), Settings.get('vmOn', 0), Date.now() - uptime() * 1000) };
}
export const stateOf = (ed, there, on, booted) => (/^Core/i.test(ed) ? 'home' : /^Server/i.test(ed) ? 'none' : on && booted < on ? 'restart' : there ? 'ready' : 'off');
// Switches the Windows feature on. Windows asks the person for permission itself.
export async function enable() {
  const { state } = await status(); if (state !== 'off') return status();
  if (/no/.test((await ps("if ((Get-CimInstance Win32_ComputerSystem).HypervisorPresent -or (Get-CimInstance Win32_Processor | Where-Object VirtualizationFirmwareEnabled)) { 'yes' } else { 'no' }")).out)) throw Object.assign(new Error("Virtualization is switched off in this computer's BIOS. Switch it on there first (Intel VT-x or AMD-V), then try again."), { status: 409 });
  const inner = Buffer.from("$ProgressPreference='SilentlyContinue'; try { $r = Enable-WindowsOptionalFeature -Online -All -NoRestart -ErrorAction Stop -FeatureName Containers-DisposableClientVM; if ($r.RestartNeeded) { exit 30 } else { exit 0 } } catch { exit 40 }", 'utf16le').toString('base64');
  const { code } = await ps(`try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop -ArgumentList '-NoProfile','-EncodedCommand','${inner}'; exit $p.ExitCode } catch { exit 50 }`, 15 * 60e3);
  if (code === 50) throw Object.assign(new Error('Windows was not given permission, so nothing was changed.'), { status: 409 }); if (code !== 30 && code !== 0) throw Object.assign(new Error('Windows could not switch it on. Look for "Windows Sandbox" under "Turn Windows features on or off".'), { status: 409 });
  Settings.set('vmOn', code === 30 ? Date.now() : null); return status();
}

// ---------- What goes in ----------
// The folder a program needs around it. A program that lies loose in Downloads or on the desktop goes in alone, so
// nothing else that is there can be read from inside.
export function packOf(file, env = process.env, home = homedir(), lib = path) {
  const low = (s) => lib.normalize(String(s)).replace(/[\\/]+$/, '').toLowerCase(), dir = lib.dirname(file), up = (d) => low(lib.dirname(d)), get = (k) => Object.entries(env).find(([n]) => n.toUpperCase() === k)?.[1];
  const roots = [get('PROGRAMFILES'), get('PROGRAMFILES(X86)'), get('PROGRAMW6432'), get('LOCALAPPDATA') && lib.join(get('LOCALAPPDATA'), 'Programs')].filter(Boolean).map(low);
  for (const r of roots) if (low(dir).startsWith(r + lib.sep)) { let d = dir; while (up(d) !== r) d = lib.dirname(d); return { dir: d, file: lib.relative(d, file) }; }
  const common = [home, get('LOCALAPPDATA'), get('APPDATA'), get('TEMP'), get('PUBLIC'), get('PROGRAMDATA'), ...roots].filter(Boolean).map(low), sys = low(get('SYSTEMROOT') || 'C:\\Windows');
  const shared = (d) => low(d) === low(lib.parse(d).root) || common.includes(low(d)) || up(d) === low(home) || (up(lib.dirname(d)) === low(home) && /onedrive/.test(up(d))) || up(d) === low(get('PUBLIC') || '|') || low(d) === sys || low(d).startsWith(sys + lib.sep) || /^(downloads?|desktop|documents)$/i.test(lib.basename(d));
  if (shared(dir)) return { dir: '', file: lib.basename(file) }; if (/^(bin|x64|x86|win64|win32|release)$/i.test(lib.basename(dir)) && !shared(lib.dirname(dir))) return { dir: lib.dirname(dir), file: lib.relative(lib.dirname(dir), file) };
  return { dir, file: lib.basename(file) };
}
// Where a shortcut leads.
async function follow(file) {
  if (!/\.lnk$/i.test(file) || !win) return { file, args: '' };
  const { out } = await ps(`[Console]::OutputEncoding=[Text.Encoding]::UTF8; $l = (New-Object -ComObject WScript.Shell).CreateShortcut('${file.replace(/'/g, "''")}'); $l.TargetPath; $l.Arguments`), [to, args = ''] = out.split(/\r?\n/);
  if (!to?.trim() || !existsSync(to.trim())) throw new Error('That shortcut leads to a Store app or nowhere. Point to the program itself.'); return { file: to.trim(), args: args.trim() };
}
function heavy(dir, most = 4e9) { let n = 0; const go = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) { if (n > most) return; const f = join(d, x.name); try { if (x.isDirectory()) go(f); else n += statSync(f).size; } catch {} } }; try { go(dir); } catch {} return n > most; }
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const wsb = (maps, command, memory) => `<Configuration>
  <Networking>Enable</Networking><ClipboardRedirection>Disable</ClipboardRedirection><AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput><PrinterRedirection>Disable</PrinterRedirection>
  <MemoryInMB>${memory}</MemoryInMB>
  <MappedFolders>
${maps.map((m) => `    <MappedFolder><HostFolder>${xml(m.host)}</HostFolder><SandboxFolder>${xml(m.guest)}</SandboxFolder><ReadOnly>${!m.write}</ReadOnly></MappedFolder>`).join('\n')}
  </MappedFolders>
  <LogonCommand><Command>${xml(command)}</Command></LogonCommand>
</Configuration>
`;
const version = (dir) => { try { return readdirSync(dir).filter((f) => /^\d+(\.\d+){3}$/.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1); } catch { return ''; } };
// What this computer has and a new Windows lacks: a browser, the parts most programs share, and for code its languages.
async function kit(m, inbox, code) {
  if (LOCAL) return { browsers: [process.env.SHOWCASE_BROWSER, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean), sandbox: win };
  const pf = process.env.PROGRAMFILES, pf86 = process.env['PROGRAMFILES(X86)'] || pf, out = { browsers: ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'], path: [] };
  for (const [dir, file] of [[join(pf86, 'Microsoft', 'Edge', 'Application'), 'msedge.exe'], [join(pf, 'Google', 'Chrome', 'Application'), 'chrome.exe'], [join(process.env.LOCALAPPDATA || pf, 'Google', 'Chrome', 'Application'), 'chrome.exe']]) if (existsSync(join(dir, file))) { out.browser = { dir: m.map(dir, 'C:\\Showcase\\lent\\browser'), file }; break; }
  const wv = join(pf86, 'Microsoft', 'EdgeWebView', 'Application'), v = version(wv); if (v) out.webview = m.map(join(wv, v), 'C:\\Showcase\\lent\\webview');
  for (const [from, to] of [['System32', 'crt'], ['SysWOW64', 'crt32']]) { mkdirSync(join(inbox, to), { recursive: true }); for (const f of ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll', 'msvcp140_2.dll', 'concrt140.dll']) try { copyFileSync(join(SYS, from, f), join(inbox, to, f)); } catch {} }
  if (existsSync(join(pf, 'dotnet'))) out.path.push(m.map(join(pf, 'dotnet'), 'C:\\Program Files\\dotnet'));
  if (code) for (const [name, up, ...subs] of [['python', 0, '', 'Scripts'], ['git', 1, 'cmd'], ['go', 1, 'bin']]) {
    const exe = (await run('where.exe', [name])).out.split(/\r?\n/).map((l) => l.trim()).find((l) => /\.exe$/i.test(l) && !/WindowsApps/i.test(l)); if (!exe) continue; const dir = up ? dirname(dirname(exe)) : dirname(exe), to = `C:\\${name[0].toUpperCase()}${name.slice(1)}`; if (dirname(dir) === dir) continue; m.map(dir, to); for (const s of subs) out.path.push(s ? `${to}\\${s}` : to);
  }
  return out;
}

// ---------- The machine ----------
const ids = async () => { const { code, out } = await run('wsb.exe', ['list', '--raw']); return code === 0 ? [...new Set(out.toLowerCase().match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g) || [])] : null; };
const old = async () => /WindowsSandbox(Client|RemoteSession)\.exe/i.test((await run('tasklist.exe', ['/FO', 'CSV', '/NH'])).out);
export class Machine {
  // source: what will run in there. code: the folder with the copy of it, for apps that come as code.
  static async boot({ source, code = '', signal, say = () => {} }) {
    const s = await status(); if (s.state !== 'ready') throw oops(NOT[s.state] || NOT.none, 'no_vm');
    if (source.kind === 'url' && /^(localhost|127\.|\[?::1)/.test(new URL(source.value).hostname) && !LOCAL) throw new Error('That address is on this computer, and the virtual machine can\'t reach it. Add the folder of the app instead, or switch the virtual machine off for it.');
    const m = new Machine(); m.maps = []; m.say = say; m.skew = 0; m.locals = []; m.dir = join(HOME, randomBytes(5).toString('hex')); const inbox = join(m.dir, 'in'), outbox = join(m.dir, 'out'); for (const d of [inbox, outbox]) mkdirSync(d, { recursive: true });
    try {
      if (!LOCAL) await m.alone(); signal?.throwIfAborted();
      const app = realpathSync(fileURLToPath(new URL('..', import.meta.url))), node = realpathSync(process.execPath), token = randomBytes(24).toString('base64url'), G = 'C:\\Showcase', base = LOCAL ? join(m.dir, 'box') : `${G}\\work`;
      const root = m.map(app, `${G}\\app`), nodeAt = m.at(node) || join(m.map(dirname(node), `${G}\\node`), basename(node)), boot = { token, root: base, in: m.map(inbox, `${G}\\in`), out: m.map(outbox, `${G}\\out`, true), prepare: !LOCAL };
      if (HELPER) { const h = realpathSync(HELPER); boot.stage = m.at(h) || join(m.map(dirname(h), `${G}\\helper`), basename(h)); }
      if (code) boot.code = m.map(code, `${G}\\code`);
      if (source.kind === 'program') {
        const { file, args } = await follow(source.value); let pack = packOf(file); if (!pack.dir) { mkdirSync(join(inbox, 'program')); copyFileSync(file, join(inbox, 'program', pack.file)); }
        const stay = !!pack.dir && heavy(pack.dir), name = basename(pack.dir || pack.file).replace(/\.\w{1,4}$/, '') || 'App'; m.args = args; m.host = file;
        boot.program = { from: pack.dir ? m.map(pack.dir, stay ? `C:\\Apps\\${name}` : `${G}\\program`) : join(boot.in, 'program'), to: LOCAL ? join(base, 'program', name) : `C:\\Program Files\\${name}`, file: pack.file, stay };
      }
      Object.assign(boot, await kit(m, inbox, !!code)); writeFileSync(join(inbox, 'boot.json'), JSON.stringify(boot), { mode: 0o600 });
      await m.start({ node: nodeAt, guest: join(root, 'server', 'guest.mjs'), boot: join(boot.in, 'boot.json'), inbox, outbox }); say('Starting Windows in a virtual machine');
      m.token = token; await m.greet(outbox, signal); if (!LOCAL) await m.place(); return m;
    } catch (e) { await m.close(); throw e; }
  }
  // Makes a folder of this computer readable in there, and says under which name.
  map(host, guest, write = false) { if (LOCAL) return host; this.maps.push({ host, guest, write }); return guest; }
  at(file) { if (LOCAL) return file; const m = this.maps.find((x) => file.toLowerCase().startsWith(`${x.host.toLowerCase().replace(/[\\/]+$/, '')}${sep}`)); return m ? join(m.guest, relative(m.host, file)) : ''; }
  // Windows runs one sandbox at a time. One that this app left behind may go; one that is the person's may not.
  async alone() {
    let l = await ids(); const mine = load(LAST, {}).id; if (mine && l?.includes(mine)) { await run('wsb.exe', ['stop', '--id', mine], 60e3); await pause(1500); l = await ids(); }
    this.new = !!l; if (l ? l.length : await old()) throw oops('Windows Sandbox is already open, and Windows runs only one at a time. Close it, then try again.', 'vm_busy');
  }
  async start({ node, guest, boot, inbox, outbox }) {
    if (LOCAL) { this.child = spawn(node, [guest, boot], { stdio: 'ignore' }); return; }
    writeFileSync(join(inbox, 'start.cmd'), `@echo off\r\n"${node}" "${guest}" "${boot}" > "C:\\Showcase\\out\\guest.log" 2>&1\r\n`);
    const file = join(this.dir, 'ShowcaseAI.wsb'); writeFileSync(file, wsb(this.maps, 'cmd.exe /c C:\\Showcase\\in\\start.cmd', Math.round(Math.min(8192, Math.max(4096, totalmem() / 2 / 1048576)))));
    this.outbox = outbox; this.opened = true; const p = spawn(BOX, [file], { stdio: 'ignore' }); p.on('error', (e) => { this.failed = e.message; });
  }
  async greet(outbox, signal, wait = LOCAL ? 30e3 : 6 * 60e3) {
    let ready = null, why = ''; for (const end = Date.now() + wait; ; await pause(500)) {
      signal?.throwIfAborted(); if (this.failed) throw oops(`The virtual machine could not start: ${this.failed}`, 'no_vm');
      if (Date.now() > end) throw Object.assign(oops(ready ? `The virtual machine is running, but ShowcaseAI can't reach it (${why}). A VPN or a firewall on this computer may be in between.` : 'The virtual machine did not start. Open Windows Sandbox from the Start menu once to see whether Windows can run it.', 'no_vm'), { tail: this.log() });
      if (!ready) { const f = join(outbox, 'ready.json'); try { if (statSync(f).size < 4000) { const r = JSON.parse(readFileSync(f, 'utf8')); if (Number.isInteger(r.port) && r.ips.every((x) => /^\d+(\.\d+){3}$/.test(x))) ready = r; } } catch {} if (ready && !LOCAL && this.new) { const id = (await ids())?.[0]; if (id) save(LAST, { id: (this.id = id) }); } continue; }
      for (const ip of ready.ips.slice(0, 6)) try { this.life = await dial(ip, ready.port, { token: this.token, to: 'life' }, 4000); this.ip = ip; this.port = ready.port; break; } catch (e) { why = e.message; } if (this.life) break;
    }
    // The line that keeps it alive. It also says what time it is in there, because the clocks can differ.
    let asked = 0, best = Infinity; const ping = () => { asked = Date.now(); this.life.write('\n'); }; const first = new Promise((r) => { createInterface({ input: this.life }).on('line', (l) => { const t = Date.now(), trip = t - asked; if (Number.isFinite(+l) && (trip <= best + 5 || trip < 40)) { best = Math.min(best, trip); this.skew = Math.round(asked + trip / 2 - +l); } r(); }); });
    this.life.on('close', () => { this.over = true; }); ping(); this.beat = setInterval(ping, 10e3); this.beat.unref(); await Promise.race([first, pause(3000)]);
  }
  log() { try { return readFileSync(join(this.outbox || '', 'guest.log'), 'utf8').slice(-3000).replace(new RegExp(SECRET, 'g'), '••••'); } catch { return ''; } }
  // Its window goes behind the person's own. It has to stay open: what is in there is only drawn as long as it does.
  async place() { if (HELPER && /\.exe$/i.test(HELPER)) { await run(HELPER, ['--back']); await pause(2500); } }

  dial(hello) { if (this.over) return Promise.reject(new Error('The virtual machine was closed.')); return dial(this.ip, this.port, { token: this.token, ...hello }); }
  // Asks for one thing to be done in there and passes on what is said meanwhile.
  async do(op, args = {}, { signal, say = this.say } = {}) {
    signal?.throwIfAborted(); const s = await this.dial({ to: 'do', op, args }), stop = () => s.destroy(); signal?.addEventListener('abort', stop, { once: true });
    try { for (;;) { const r = JSON.parse(await line(s, 4e6)); if (r.say != null) say(String(r.say).slice(0, 240)); else if (r.error != null) throw Object.assign(new Error(String(r.error).slice(0, 600)), { tail: String(r.tail || '').slice(-6000) }); else return r.done; } }
    catch (e) { signal?.throwIfAborted(); throw this.over ? new Error('The virtual machine was closed.') : e; } finally { signal?.removeEventListener('abort', stop); s.destroy(); }
  }
  // Brings a port of the machine to the same number here, for the tools that film.
  async tunnel(port) {
    const srv = createServer({ allowHalfOpen: false }, async (a) => { a.on('error', () => {}); a.pause(); try { join2(a, await this.dial({ to: 'port', port })); } catch { a.destroy(); } }); this.locals.push(srv);
    const open = (p) => new Promise((ok, no) => { srv.once('error', no); srv.listen(p, '127.0.0.1', () => ok(srv.address().port)); }); return LOCAL ? open(0) : open(port).catch(() => open(0));
  }
  // The hidden desktop in there, as if it were a program here.
  async helper() { const s = await this.dial({ to: 'stage' }), p = new EventEmitter(); Object.assign(p, { stdin: s, stdout: s, exitCode: null, kill: () => s.destroy() }); s.on('close', () => { p.exitCode ??= 0; p.emit('exit', this.over ? 'the virtual machine was closed' : 0); }); return p; }
  path(dir, sub) { return sub ? (LOCAL ? join(dir, sub) : path.win32.join(dir, sub)) : dir; }
  async browser(args) { const { port } = await this.do('browser', { args }); return `http://127.0.0.1:${await this.tunnel(port)}`; }
  // The same as Room in workspace.mjs, in there.
  room({ say = this.say } = {}) { return { run: (command, { signal, limit, cwd, env }) => this.do('run', { command, cwd, env, limit }, { signal, say }), start: async (r, { signal } = {}) => (await this.do('start', r, { signal, say })).url, equip: (tools, { signal, cwd } = {}) => this.do('equip', { tools, cwd }, { signal, say }), stop: async () => {} }; }

  async close() {
    if (this.closing) return this.closing; return (this.closing = (async () => {
      clearInterval(this.beat); for (const s of this.locals || []) s.close(); this.life?.destroy();
      if (this.child) { const c = this.child; if (c.exitCode == null) { const gone = new Promise((r) => c.once('exit', r)); await Promise.race([gone, pause(4000)]); if (c.exitCode == null) c.kill('SIGKILL'); } }
      if (this.opened) { const id = this.id || (this.new && (await ids())?.[0]); if (id) await run('wsb.exe', ['stop', '--id', id], 60e3); else for (const n of ['WindowsSandboxClient.exe', 'WindowsSandboxRemoteSession.exe']) await run('taskkill.exe', ['/IM', n, '/F']); rmSync(LAST, { force: true }); }
      this.over = true; for (let i = 0; i < 8; i++) try { rmSync(this.dir, { recursive: true, force: true }); break; } catch { await pause(500); }
    })());
  }
}
const NOT = {
  home: 'Windows Home has no virtual machine for this. It comes with Windows Pro, Enterprise and Education. Switch the virtual machine off for this app to use the hidden desktop.',
  off: 'The virtual machine is switched off in Windows. Switch it on in the settings of this app, then try again.', restart: 'Restart Windows once to finish switching the virtual machine on.', none: 'The virtual machine needs Windows 10 or 11, in the Pro, Enterprise or Education edition.',
};
// What a machine left behind when the studio was closed halfway.
export const sweep = () => { try { for (const d of readdirSync(HOME)) rmSync(join(HOME, d), { recursive: true, force: true }); } catch {} };
