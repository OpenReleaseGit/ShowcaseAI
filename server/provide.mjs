// What an app needs before it can start, and getting it. A clean computer has no Python, no pnpm and no packages, and an
// app that misses something says so in its own way. The first half fetches tools, into the studio's own folder and
// without touching the computer's setup. The second half reads what an app says when it fails and knows what to do about
// it, so the AI is only asked about what is really new.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const win = process.platform === 'win32', mac = process.platform === 'darwin', arm = process.arch === 'arm64', read = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
export const gearOf = (root) => { try { return JSON.parse(readFileSync(join(root, 'gear.json'), 'utf8')); } catch { return { path: [], env: {}, has: [] }; } };
// Package managers that npm can bring. Corepack picks the version a project asks for.
export const LENT = { pnpm: 'corepack pnpm', pnpx: 'corepack pnpx', yarn: 'corepack yarn', bun: 'bun', bunx: '-p bun bunx', deno: 'deno' };

const NEEDS = [['python', /\b(python3?|py|pip3?|uv|uvx|poetry|pipenv|flask|streamlit|uvicorn|gunicorn|hypercorn|django-admin|gradio|jupyter|mkdocs)\b/], ['dotnet', /\bdotnet\b/], ['go', /\bgo (run|build|install|mod|generate|get)\b/], ['java', /\b(java|javac|mvnw?|gradlew?)\b/]];
export const needed = (command) => NEEDS.filter(([, re]) => re.test(String(command || ''))).map(([t]) => t);
const onPath = (name, path) => { for (const d of String(path || '').split(delimiter)) if (d && !/WindowsApps/i.test(d)) for (const x of win ? ['.exe', '.cmd', '.bat'] : ['']) if (existsSync(join(d, name + x))) return join(d, name + x); return ''; };

async function fetchTo(url, dir, { signal, say, name }) {
  say(`Downloading ${name}`); mkdirSync(dir, { recursive: true }); const file = `${dir}.part`, r = await fetch(url, { signal }); if (!r.ok) throw new Error(`${name} could not be downloaded (${r.status}).`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(file), { signal }); await sh(win ? join(process.env.SYSTEMROOT || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', file, '-C', dir], { signal }); rmSync(file, { force: true });
}
const sh = (cmd, args, { cwd, env, signal, say = () => {} } = {}) => new Promise((ok, no) => {
  let out = ''; const p = spawn(cmd, args, { cwd, env: env || process.env, signal, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out = (out + d).slice(-4000); const l = String(d).trim().split('\n').pop(); if (l) say(l.slice(0, 200)); });
  p.on('error', no); p.on('exit', (c) => (c === 0 ? ok(out) : no(Object.assign(new Error(out.trim().split('\n').pop() || `${cmd} stopped (${c})`), { tail: out }))));
});
// A tool that is fetched once lies ready for every app after. It appears only when it is complete.
async function once(kit, name, fill) { const to = join(kit, name); if (existsSync(to)) return to; const next = `${to}.new`; rmSync(next, { recursive: true, force: true }); mkdirSync(next, { recursive: true }); await fill(next); renameSync(next, to); return to; }
const only = (d) => { const all = readdirSync(d); return all.length === 1 ? join(d, all[0]) : d; };
const FETCH = {
  // uv brings the Python a project asks for, and gives it a place of its own for its packages.
  async python({ root, kit, cwd, env, o }) {
    const sys = win ? 'x86_64-pc-windows-msvc.zip' : `${arm ? 'aarch64' : 'x86_64'}-${mac ? 'apple-darwin' : 'unknown-linux-gnu'}.tar.gz`, uv = onPath('uv', env.PATH) || join(only(await once(kit, 'uv', (d) => fetchTo(`https://github.com/astral-sh/uv/releases/latest/download/uv-${sys}`, d, { ...o, name: 'Python' }))), win ? 'uv.exe' : 'uv');
    const at = join(root, 'py'), says = existsSync(join(cwd, '.python-version')) || /requires-python/.test(read(join(cwd, 'pyproject.toml'))), own = { ...env, UV_PYTHON_INSTALL_DIR: join(kit, 'python'), UV_CACHE_DIR: join(kit, 'uv-cache') }; o.say('Setting up Python');
    if (!existsSync(join(at, 'pyvenv.cfg'))) await sh(uv, ['venv', '--seed', ...(says ? [] : ['--python', '3.12']), at], { cwd, env: own, signal: o.signal, say: o.say });
    const bin = join(at, win ? 'Scripts' : 'bin'); if (!win) return { path: [bin], env: { VIRTUAL_ENV: at, UV_CACHE_DIR: own.UV_CACHE_DIR } };
    writeFileSync(join(bin, 'python3.cmd'), '@"%~dp0python.exe" %*\r\n'); writeFileSync(join(bin, 'py.cmd'), '@"%~dp0python.exe" %*\r\n'); return { path: [bin], env: { VIRTUAL_ENV: at, UV_CACHE_DIR: own.UV_CACHE_DIR, PYTHONUTF8: '1' } };
  },
  async dotnet({ kit, env, o }) {
    if (onPath('dotnet', env.PATH) && (await sh(onPath('dotnet', env.PATH), ['--list-sdks'], { env }).catch(() => '')).trim()) return { path: [], env: { DOTNET_ROLL_FORWARD: 'Major' } };
    const at = await once(kit, 'dotnet', async (d) => { o.say('Downloading .NET'); const f = join(kit, win ? 'dotnet-install.ps1' : 'dotnet-install.sh'), r = await fetch(`https://dot.net/v1/${win ? 'dotnet-install.ps1' : 'dotnet-install.sh'}`, { signal: o.signal }); if (!r.ok) throw new Error(`.NET could not be downloaded (${r.status}).`); writeFileSync(f, await r.text()); await sh(win ? 'powershell.exe' : 'bash', win ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f, '-Channel', 'LTS', '-InstallDir', d, '-NoPath'] : [f, '--channel', 'LTS', '--install-dir', d, '--no-path'], o); });
    return { path: [at], env: { DOTNET_ROOT: at, DOTNET_ROLL_FORWARD: 'Major', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' } };
  },
  async go({ kit, env, o }) {
    if (onPath('go', env.PATH)) return { path: [], env: {} };
    const at = await once(kit, 'go', async (d) => { const all = await (await fetch('https://go.dev/dl/?mode=json', { signal: o.signal })).json(), f = all[0].files.find((x) => x.kind === 'archive' && x.os === (win ? 'windows' : mac ? 'darwin' : 'linux') && x.arch === (arm ? 'arm64' : 'amd64')); await fetchTo(`https://go.dev/dl/${f.filename}`, d, { ...o, name: 'Go' }); });
    return { path: [join(at, 'go', 'bin')], env: {} };
  },
  async java({ kit, env, o }) {
    if (onPath('java', env.PATH)) return { path: [], env: {} };
    const at = await once(kit, 'java', (d) => fetchTo(`https://api.adoptium.net/v3/binary/latest/21/ga/${win ? 'windows' : mac ? 'mac' : 'linux'}/${arm ? 'aarch64' : 'x64'}/jdk/hotspot/normal/eclipse`, d, { ...o, name: 'Java' })), home = mac ? join(only(at), 'Contents', 'Home') : only(at);
    return { path: [join(home, 'bin')], env: { JAVA_HOME: home } };
  },
};
// Makes sure the room has the tools. What it got is written down, and roomEnv puts it on the path.
export async function equip(root, tools, { kit = join(root, 'kit'), cwd = join(root, 'code'), env = process.env, say = () => {}, signal } = {}) {
  const g = gearOf(root); for (const t of tools) { if (g.has.includes(t) || !FETCH[t]) continue; mkdirSync(kit, { recursive: true }); const got = await FETCH[t]({ root, kit, cwd, env, o: { say, signal } }); g.path = [...new Set([...got.path, ...g.path])]; Object.assign(g.env, got.env); g.has.push(t); writeFileSync(join(root, 'gear.json'), JSON.stringify(g)); }
}

// ---------- Before the first start ----------
const pkgOf = (dir) => { try { return JSON.parse(read(join(dir, 'package.json'))); } catch { return null; } };
const depsOf = (pkg) => ({ ...pkg?.dependencies, ...pkg?.devDependencies, ...pkg?.optionalDependencies }), keeper = (dir) => { const pm = String(pkgOf(dir)?.packageManager || '').split('@')[0]; return /^(npm|pnpm|yarn|bun)$/.test(pm) ? pm : existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(dir, 'yarn.lock')) ? 'yarn' : ['bun.lock', 'bun.lockb'].some((f) => existsSync(join(dir, f))) ? 'bun' : 'npm'; };
// The command that installs what a folder asks for, or nothing when it asks for nothing.
export function installOf(dir) {
  const has = (f) => existsSync(join(dir, f)), pkg = pkgOf(dir); if (pkg && (Object.keys(depsOf(pkg)).length || pkg.workspaces || has('pnpm-workspace.yaml'))) { const pm = keeper(dir); return pm === 'npm' && has('package-lock.json') ? 'npm ci' : `${pm} install`; }
  if (has('requirements.txt')) return 'python -m pip install -r requirements.txt'; if (/\[(project|tool\.poetry)\]/.test(read(join(dir, 'pyproject.toml')))) return 'python -m pip install .'; return '';
}
// An app that was described without a way to get its packages gets one, and settings come from the example file that lies next to it.
export function complete(code, run) {
  const dir = join(code, run.cwd || ''), out = { ...run }, notes = []; if (!out.install && out.start !== 'static') out.install = installOf(dir) || (run.cwd && /^(npm|pnpm|yarn|bun)/.test(out.start) ? installOf(code) : '');
  for (const d of new Set([dir, code])) { if (existsSync(join(d, '.env'))) continue; const f = ['.env.example', '.env.sample', '.env.template', '.env.local.example', 'env.example'].find((x) => existsSync(join(d, x))); if (f) { writeFileSync(join(d, '.env'), read(join(d, f))); notes.push(`Took the settings from ${f}`); } }
  return { run: out, notes };
}

// ---------- After it failed ----------
const PIP = { cv2: 'opencv-python', PIL: 'pillow', yaml: 'pyyaml', dotenv: 'python-dotenv', sklearn: 'scikit-learn', bs4: 'beautifulsoup4', skimage: 'scikit-image', jwt: 'pyjwt', dateutil: 'python-dateutil', psycopg2: 'psycopg2-binary', MySQLdb: 'mysqlclient', Crypto: 'pycryptodome', serial: 'pyserial', magic: 'python-magic', slugify: 'python-slugify', OpenSSL: 'pyopenssl', fitz: 'pymupdf', docx: 'python-docx', pptx: 'python-pptx', flask_sqlalchemy: 'flask-sqlalchemy', flask_cors: 'flask-cors', flask_login: 'flask-login', rest_framework: 'djangorestframework', corsheaders: 'django-cors-headers', environ: 'django-environ', google: 'google-api-python-client', attr: 'attrs', wx: 'wxpython', multipart: 'python-multipart', pkg_resources: 'setuptools' };
const BUILTIN = /^(node:|\.|\/|[a-z]:|@\/|~|#|\$|virtual:)|^(fs|path|os|http|https|url|util|crypto|stream|events|child_process|net|tls|zlib|buffer|assert|module|process|worker_threads|perf_hooks|readline|vm|v8|dns|tty|punycode|querystring|string_decoder|timers)(\/|$)/i;
const root = (n) => (n.startsWith('@') ? n.split('/').slice(0, 2).join('/') : n.split('/')[0]), GOOD = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;
// The modules an app says it can't find.
export function missing(text) {
  const js = new Set(), py = new Set(), t = String(text || '');
  for (const re of [/Cannot find (?:module|package) ['"]([^'"\n]+)['"]/g, /Failed to resolve import ["']([^"'\n]+)["']/g, /Can(?:'|no)t resolve ['"]([^'"\n]+)['"]/g, /Could not resolve ["']([^"'\n]+)["']/g, /The following dependencies are imported but could not be resolved:\s*([^\s(]+)/g, /Rollup failed to resolve import ["']([^"'\n]+)["']/g]) for (const m of t.matchAll(re)) if (!BUILTIN.test(m[1]) && GOOD.test(root(m[1]))) js.add(root(m[1]));
  for (const m of t.matchAll(/No module named ['"]?([\w.]+)/g)) py.add(m[1].split('.')[0]); return { js: [...js], py: [...py] };
}
// The folders of a project that have packages of their own.
function parts(code) { const out = []; (function go(d, deep) { if (existsSync(join(d, 'package.json'))) out.push(d); if (deep < 3) for (const x of (() => { try { return readdirSync(d, { withFileTypes: true }); } catch { return []; } })()) if (x.isDirectory() && !/^(node_modules|dist|build|\..*)$/.test(x.name)) go(join(d, x.name), deep + 1); })(code, 0); return out; }
const add = (pm, names) => (pm === 'npm' ? `npm install --legacy-peer-deps ${names.join(' ')}` : `${pm} add ${names.join(' ')}`);

// A known cure for a failure, or nothing. did: the cures that were tried, so none is tried twice.
export function remedy({ error = '', tail = '', run, code, did = new Set() }) {
  const t = `${error}\n${tail}`, dir = join(code, run.cwd || ''), pm = keeper(dir), node = existsSync(join(dir, 'package.json')) || existsSync(join(code, 'package.json')), rel = (d) => d.slice(code.length).replace(/^[\\/]+/, '').replaceAll('\\', '/'), all = [];
  const cure = (id, why, change = {}) => all.push({ id, why, ...change }), then = (command, cwd = run.cwd) => ({ run: { ...run, also: [...(run.also || []), { command, cwd: cwd || '' }] } }), flag = (f) => ({ run: { ...run, install: `${run.install} ${f}` } });
  if (/ERR_OSSL_EVP_UNSUPPORTED|digital envelope routines/.test(t)) cure('ssl', 'It was made for an older Node. Starting it in the way that still works', { env: { NODE_OPTIONS: '--openssl-legacy-provider' } });
  if (/npm ci.{0,40}can only install|package(-lock)?\.json.{0,60}(not )?in sync|lock file.{0,40}not.{0,20}satisf|npm ci.{0,60}(existing|requires).{0,30}lock/is.test(t) && /npm ci/.test(run.install)) cure('ci', 'Its list of packages is out of date. Installing them afresh', { run: { ...run, install: run.install.replace(/npm ci/g, 'npm install') } });
  if (/ERESOLVE|conflicting peer dep|unable to resolve dependency tree/i.test(t) && /npm (ci|i|install)/.test(run.install)) cure('peer', 'Its packages disagree about versions. Installing them anyway', flag('--legacy-peer-deps'));
  if (/ERR_PNPM_(OUTDATED|NO)_LOCKFILE|frozen-lockfile|YN0028|lockfile would have been modified|lockfile had changes/i.test(t)) cure('frozen', 'Its list of packages is out of date. Bringing it up to date', { run: { ...run, install: `${pm} install${pm === 'yarn' && existsSync(join(dir, '.yarnrc.yml')) ? ' --no-immutable' : ' --no-frozen-lockfile'}` } });
  if (/EBADENGINE|Unsupported engine|engine .{0,30}is incompatible|ERR_PNPM_UNSUPPORTED_ENGINE/i.test(t)) cure('engine', 'It asks for another version of Node. Trying it with this one', { env: { npm_config_engine_strict: 'false', YARN_IGNORE_ENGINES: '1' } });
  const no = missing(t);
  if (no.js.length && node) {
    const own = parts(code), told = (n) => own.filter((d) => depsOf(pkgOf(d))[n]);
    for (const n of no.js) for (const d of told(n)) if (!existsSync(join(d, 'node_modules')) || !did.has(`again ${rel(d)}`)) { const c = installOf(d); if (c) cure(`again ${rel(d)}`, `${n} is missing. Installing the packages${rel(d) ? ` of ${rel(d)}` : ''}`, then(c === 'npm ci' ? 'npm install --include=dev --legacy-peer-deps' : c, rel(d))); }
    const rest = no.js.filter((n) => !did.has(`add ${n}`)); if (rest.length) { const d = own.includes(dir) ? dir : code; all.push({ id: `add ${rest[0]}`, ids: rest.map((n) => `add ${n}`), why: `Installing what is missing: ${rest.join(', ')}`, ...then(add(keeper(d), rest), rel(d)) }); }
  }
  if (no.py.length) { const rest = no.py.filter((n) => !did.has(`pip ${n}`)); if (rest.length) all.push({ id: `pip ${rest[0]}`, ids: rest.map((n) => `pip ${n}`), why: `Installing what is missing: ${rest.map((n) => PIP[n] || n).join(', ')}`, tools: ['python'], ...then(`python -m pip install ${rest.map((n) => PIP[n] || n.replaceAll('_', '-')).join(' ')}`) }); }
  const cmd = [/'"?([\w.@-]+?)(?:\.cmd|\.exe)?"?' is not recognized/, /(?:^|\n|: )(?:line \d+: |\d+: )?([\w.@-]+): (?:command )?not found/, /command not found: ([\w.@-]+)/, /spawn ([\w.@-]+) ENOENT/, /The term '([\w.@-]+)' is not recognized/].map((re) => t.match(re)?.[1]).find(Boolean);
  if (cmd) {
    const tool = needed(`${cmd} run`)[0]; if (tool) { cure(`tool ${tool}`, `${cmd} is not on this computer. Getting it`, { tools: [tool] }); if (tool === 'python' && !/^(python3?|py|pip3?)$/.test(cmd)) cure(`pip ${cmd}`, `Installing ${cmd}`, { tools: ['python'], ...then(`python -m pip install ${cmd}`) }); }
    else if (node) { const has = parts(code).find((d) => !existsSync(join(d, 'node_modules')) && installOf(d)); if (has) cure(`again ${rel(has)}`, `The packages${rel(has) ? ` of ${rel(has)}` : ''} are not installed yet. Installing them`, then(installOf(has), rel(has))); if (!/^(npm|npx|node|git|docker|make|sh|bash)$/.test(cmd)) cure(`add ${cmd}`, `Installing ${cmd}`, then(add(pm, [cmd === 'tsc' ? 'typescript' : cmd === 'ng' ? '@angular/cli' : cmd === 'nest' ? '@nestjs/cli' : cmd === 'vue-cli-service' ? '@vue/cli-service' : cmd]))); }
    else if (existsSync(join(dir, 'requirements.txt')) || existsSync(join(dir, 'pyproject.toml'))) cure(`pip ${cmd}`, `Installing ${cmd}`, { tools: ['python'], ...then(`python -m pip install ${cmd}`) });
  }
  if (/@prisma\/client did not initialize|run ["'`]?prisma generate|\.prisma\/client/.test(t)) cure('prisma', 'Preparing its database code', then('npx -y prisma generate'));
  if (/no such table|table .{0,80}does not exist|P2021|unapplied migration/i.test(t)) { if (existsSync(join(dir, 'manage.py'))) cure('tables', 'Setting up its database', { tools: ['python'], ...then('python manage.py migrate') }); else if (existsSync(join(dir, 'prisma'))) cure('tables', 'Setting up its database', then('npx -y prisma db push')); }
  if (/ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|network timeout|Connection (reset|aborted)/i.test(t)) cure('net', 'The internet connection dropped. Trying again');
  return all.find((c) => !(c.ids || [c.id]).every((x) => did.has(x))) || null;
}
