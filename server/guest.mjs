// The studio's hands inside the virtual machine. It starts there right after sign-in, does what the studio asks over one
// port, and ends the machine when the studio is gone. The app under review runs next to it, so nothing here is a secret:
// what keeps the person's computer safe is the machine around it. node guest.mjs <boot.json>
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { needed } from './provide.mjs';
import { join2, line } from './wire.mjs';
import { Room, freePort, roomEnv } from './workspace.mjs';

const boot = JSON.parse(readFileSync(process.argv[2], 'utf8')), root = boot.root, win = process.platform === 'win32', pause = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(root, { recursive: true });
const quiet = (cmd, args) => { try { execFileSync(cmd, args, { windowsHide: true, stdio: 'ignore', timeout: 60e3 }); } catch (e) { console.error(cmd, e.message.split('\n')[0]); } };
// A new Windows lacks what most programs expect to find. The computer it runs on has it, and lends it.
function prepare(port) {
  const sys = process.env.SYSTEMROOT || 'C:\\Windows'; for (const [from, to] of [['crt', 'System32'], ['crt32', 'SysWOW64']]) if (existsSync(join(boot.in, from))) for (const f of readdirSync(join(boot.in, from))) if (!existsSync(join(sys, to, f))) try { copyFileSync(join(boot.in, from, f), join(sys, to, f)); } catch (e) { console.error(e.message); }
  quiet('netsh', ['advfirewall', 'firewall', 'add', 'rule', 'name=ShowcaseAI', 'dir=in', 'action=allow', 'protocol=TCP', `localport=${port}`, 'remoteip=localsubnet']);
  // Smart App Control asks the internet about every new file and can hold a program up for minutes. The machine is thrown away anyway.
  quiet('reg', ['add', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy', '/v', 'VerifiedAndReputablePolicyState', '/t', 'REG_DWORD', '/d', '0', '/f']); quiet('CiTool.exe', ['--refresh', '--json']);
}
if (boot.path?.length) { const k = Object.keys(process.env).find((x) => x.toUpperCase() === 'PATH') || 'PATH'; process.env[k] = [...boot.path, process.env[k]].join(delimiter); }

// Browsers keep their inner processes away from shared folders, so a lent one is copied over first.
const brought = {}; function bring(from, name) { return (brought[name] ||= (() => { const to = join(root, name); cpSync(from, to, { recursive: true }); if (win) quiet('icacls', [to, '/grant', '*S-1-15-2-1:(OI)(CI)(RX)', '*S-1-15-2-2:(OI)(CI)(RX)', '/T', '/Q']); return to; })()); }
const has = (dir) => { try { return readdirSync(dir).some((f) => /^\d+\./.test(f)); } catch { return false; } };
function webview() { if (!boot.webview || has(join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'EdgeWebView', 'Application'))) return {}; return { WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: bring(boot.webview, 'webview') }; }

let room = null, browser = null, copied = false; const SKIP = new Set(['node_modules', '.venv', 'venv', '__pycache__']);
const does = {
  // The code is copied in, so whatever the app does to it stays here.
  code: () => { const to = join(root, 'room', 'code'); rmSync(to, { recursive: true, force: true }); cpSync(boot.code, to, { recursive: true, filter: (f) => f === boot.code || !SKIP.has(basename(f)) }); return {}; },
  run: ({ command, ...o }, x) => at(x).run(command, { ...o, signal: x.signal }),
  start: async (r, x) => ({ url: await at(x).start(r, { signal: x.signal }) }),
  equip: async ({ tools, cwd }, x) => { await at(x).equip(tools, { cwd, signal: x.signal }); return {}; },
  stop: async () => { await room?.stop(); },
  env: async ({ env, command, cwd }, x) => { await at(x).equip(needed(command), { cwd, signal: x.signal }); return { env: { ...webview(), ...roomEnv(join(root, 'room'), env) }, cwd: join(root, 'room', 'code') }; },
  program: ({ chromium }) => { const { from, to, file, stay } = boot.program; if (!stay && !copied) { mkdirSync(dirname(to), { recursive: true }); cpSync(from, to, { recursive: true }); copied = true; } return { path: join(stay ? from : to, file), profile: join(root, 'profile'), env: chromium ? {} : webview() }; },
  browser: async ({ args }) => {
    if (browser) { const gone = browser; browser = null; if (win) quiet('taskkill', ['/pid', String(gone.pid), '/T', '/F']); else gone.kill('SIGKILL'); }
    const own = (boot.browsers || []).find(existsSync), exe = own || (boot.browser && join(bring(boot.browser.dir, 'browser'), boot.browser.file)); if (!exe) throw new Error('There is no browser to open the app with. Install Microsoft Edge or Google Chrome on this computer.');
    const port = await freePort(), p = (browser = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, '--remote-allow-origins=*', `--user-data-dir=${mkdtempSync(join(root, 'browser-'))}`, '--lang=en-US', ...(boot.sandbox === false ? ['--no-sandbox'] : []), ...args, 'about:blank'], { stdio: 'ignore', windowsHide: true })); let over = ''; p.on('error', (e) => { over = e.message; }); p.on('exit', (c) => { over ||= `it closed (${c})`; });
    for (let i = 0; i < 200; i++, await pause(150)) { if (over) throw new Error(`The browser in the virtual machine could not start: ${over}`); if (await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.ok, () => false)) return { port }; } throw new Error('The browser in the virtual machine did not start.');
  },
};
const at = (x) => { room ||= new Room(join(root, 'room')); room.say = x.say; return room; };

let life = 0, met = false, lost = Date.now();
// Nobody is there any more: the machine ends itself. As long as the studio holds its line, it stays.
setInterval(() => { if (life || Date.now() - lost < (met ? 45e3 : 600e3)) return; leave(); }, 5000);
async function leave() { await room?.stop().catch(() => {}); if (boot.prepare) quiet('shutdown', ['/s', '/f', '/t', '0']); else { try { browser?.kill('SIGKILL'); } catch {} } process.exit(0); }

const server = createServer({ allowHalfOpen: true }, async (s) => {
  s.setNoDelay(true); s.on('error', () => {}); let q; try { q = JSON.parse(await line(s)); if (q.token !== boot.token) throw 0; } catch { return s.destroy(); }
  const yes = () => s.write('{"ok":true}\n');
  if (q.to === 'life') { yes(); life++; met = true; s.on('data', () => s.write(`${Date.now()}\n`)); s.on('end', () => s.end()); s.on('close', () => { life--; lost = Date.now(); if (!boot.prepare && !life) leave(); }); s.resume(); return; }
  if (q.to === 'port') { const t = connect({ port: q.port, host: '127.0.0.1' }); t.once('connect', () => { yes(); join2(s, t); }); t.once('error', (e) => s.end(`${JSON.stringify({ error: e.message })}\n`)); return; }
  if (q.to === 'stage') {
    const p = /\.mjs$/.test(boot.stage) ? spawn(process.execPath, [boot.stage], { stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(boot.stage, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    p.stdin.on('error', () => {}); p.once('error', () => s.destroy()); p.once('exit', () => s.end()); yes(); s.pipe(p.stdin); p.stdout.pipe(s, { end: false }); s.on('close', () => p.stdin.end()); return;
  }
  if (q.to === 'do' && Object.hasOwn(does, q.op)) {
    yes(); const stop = new AbortController(), tell = (m) => { if (s.writable) s.write(`${JSON.stringify(m)}\n`); }; for (const e of ['end', 'close']) s.on(e, () => stop.abort(new Error('Stopped'))); s.resume();
    try { tell({ done: (await does[q.op](q.args || {}, { signal: stop.signal, say: (text) => tell({ say: text }) })) || {} }); } catch (e) { console.error(q.op, e.message); tell({ error: e.message, tail: e.tail }); } s.end(); return;
  }
  s.end('{"error":"There is no such thing here."}\n');
});
server.listen(0, boot.prepare ? '0.0.0.0' : '127.0.0.1', async () => {
  const { port } = server.address(); if (boot.prepare) prepare(port);
  // The network can come up a moment after sign-in.
  const mine = () => (boot.prepare ? Object.values(networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254.')).map((x) => x.address) : ['127.0.0.1']); let ips = mine(); for (let i = 0; i < 120 && !ips.length; i++) { await pause(500); ips = mine(); }
  writeFileSync(join(boot.out, 'ready.json'), JSON.stringify({ port, ips })); console.log('ready', port, ips.join());
});
