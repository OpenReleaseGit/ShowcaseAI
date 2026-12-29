// The hidden browser and the recorder. Nothing opens on the desktop: the app is drawn off screen at twice its size, so
// there are no notifications, no other windows and no address bar, and a close-up is still sharp.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const VIEW = [1440, 810], SCALE = 2;
const EYES = readFileSync(fileURLToPath(new URL('./eyes.js', import.meta.url)), 'utf8');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const LINUX = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
export async function openBrowser(profile, args = []) {
  const base = { headless: true, viewport: null, args: ['--force-color-profile=srgb', '--no-first-run', '--no-default-browser-check', '--disable-features=Translate,msEdgeSidebarV2', '--font-render-hinting=none', ...args], ignoreDefaultArgs: ['--mute-audio'], acceptDownloads: false, locale: 'en-US' };
  const own = process.env.SHOWCASE_BROWSER || (process.platform === 'linux' && LINUX.find(existsSync)), tries = own ? [{ executablePath: own }] : [{ channel: 'msedge' }, { channel: 'chrome' }];
  let why; for (const t of tries) try { return await chromium.launchPersistentContext(profile, { ...base, ...t }); } catch (e) { why = e; }
  throw new Error(/not found|doesn't exist|ENOENT/i.test(why.message) ? 'ShowcaseAI needs Microsoft Edge or Google Chrome on this computer.' : `The hidden browser could not start: ${why.message.split('\n')[0]}`);
}

// What looks like a key or a token. The same list guards the page, in eyes.js.
const SECRET = /\b(sk-[\w-]{16,}|sk_(live|test)_\w{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abprs]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+|glpat-[\w-]{16,})/;

export class Camera {
  // view: the size of the window the app is shown in. typing: how long a keystroke takes, as a share of the natural time.
  static async open(url, { signal, view = VIEW, typing = 1 } = {}) {
    const c = new Camera(); c.profile = mkdtempSync(join(tmpdir(), 'showcase-')); c.signal = signal; c.view = [...view]; c.typing = typing;
    // What the person typed into fields that hold keys and passwords while setting the app up. It lives in memory only, for
    // as long as this browser does, and is there so the page can blur it wherever it shows up again.
    c.fields = new Map(); c.hands = false;
    c.ctx = await openBrowser(c.profile, [`--force-device-scale-factor=${SCALE}`, `--window-size=${c.view}`, '--hide-scrollbars', '--mute-audio']);
    try {
      await c.ctx.exposeBinding('__scVault', (_, op, id, value) => { if (op === 'put' && c.hands) { if (value) c.fields.set(String(id), String(value).slice(0, 4000)); else c.fields.delete(String(id)); } return { hands: c.hands, secrets: c.secrets() }; });
      await c.ctx.addInitScript({ content: EYES });
      c.home = new URL(url); c.busy = new Set(); c.mouse = [c.view[0] * 0.62, c.view[1] * 0.7]; c.errors = [];
      c.page = c.ctx.pages()[0] || (await c.ctx.newPage()); c.cdp = await c.ctx.newCDPSession(c.page);
      const { windowId } = await c.cdp.send('Browser.getWindowForTarget');
      for (let i = 0; i < 3; i++) { const [w, h] = await c.page.evaluate(() => [innerWidth, innerHeight]); if (w === c.view[0] && h === c.view[1]) break; const { bounds } = await c.cdp.send('Browser.getWindowBounds', { windowId }); await c.cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: bounds.width + c.view[0] - w, height: bounds.height + c.view[1] - h } }); await pause(150); }
      const slow = (r) => /^(xhr|fetch|document|script)$/.test(r.resourceType());
      c.page.on('request', (r) => { if (slow(r)) c.busy.add(r); }); for (const e of ['requestfinished', 'requestfailed']) c.page.on(e, (r) => c.busy.delete(r));
      c.page.on('pageerror', (e) => c.errors.push(String(e.message).slice(0, 200)));
      c.page.on('dialog', (d) => d.accept().catch(() => {}));
      // A link that wants a new tab opens in the filmed one. Links that leave the app go nowhere.
      c.ctx.on('page', async (p) => { if (p === c.page) return; const to = p.url() !== 'about:blank' ? p.url() : await p.waitForURL((u) => String(u) !== 'about:blank', { timeout: 3000, waitUntil: 'commit' }).then(() => p.url(), () => ''); await p.close().catch(() => {}); if (to && c.stays(to)) c.page.goto(to).catch(() => {}); });
      await c.page.route('**/*', (r) => { const q = r.request(); return q.isNavigationRequest() && q.frame() === c.page.mainFrame() && !c.stays(q.url()) ? r.abort('aborted') : r.continue(); });
      c.cdp.on('Page.screencastFrame', (f) => { c.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); c.frame(Buffer.from(f.data, 'base64'), f.metadata.timestamp * 1000); });
      await c.go(url);
      await c.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: c.view[0] * SCALE, maxHeight: c.view[1] * SCALE, everyNthFrame: 1 });
      await pause(400); if (!c.last) c.frame(Buffer.from((await c.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data, 'base64'), Date.now()); // a page that stands still sends nothing by itself
      return c;
    } catch (e) { await c.close(); throw e; }
  }
  stays(url) { try { const u = new URL(url); return u.protocol === 'about:' || u.protocol === 'blob:' || u.host === this.home.host || (/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^(localhost|127\.0\.0\.1)$/.test(this.home.hostname)) || (this.home.hostname.includes('.') && u.hostname.split('.').slice(-2).join('.') === this.home.hostname.split('.').slice(-2).join('.')); } catch { return false; } }
  secrets() { return [...new Set(this.fields.values())].filter((v) => v.length >= 6); }
  async close() { await this.ctx?.close().catch(() => {}); try { rmSync(this.profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch {} }

  // ---------- Recording ----------
  frame(buf, at) {
    this.last = buf; this.onLive?.(buf);
    const k = this.take; if (!k || k.off) return;
    if (k.frames.length && at <= k.frames.at(-1)) at = k.frames.at(-1) + 1;
    writeFileSync(join(k.dir, `${k.frames.length}.jpg`), buf); k.frames.push(at);
  }
  begin(dir) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    this.take = { dir, frames: [], cursor: [[Date.now(), ...this.mouse]], steps: [], off: false };
    if (this.last) this.frame(this.last, Date.now());
  }
  // While the AI thinks nothing worth keeping happens, so nothing is written.
  rest(off) { const k = this.take; if (!k || k.off === off) return; k.off = off; if (!off && this.last) this.frame(this.last, Date.now()); }
  // Times count from the first frame, in milliseconds.
  end() {
    const k = this.take; this.take = null; if (!k) return null; const t0 = k.frames[0] ?? Date.now(), t = (x) => Math.max(0, Math.round(x - t0)), size = [...this.view];
    return { size, frames: k.frames.map(t), cursor: k.cursor.map(([a, x, y]) => [t(a), Math.round(x), Math.round(y)]), steps: k.steps.map((s) => ({ ...s, t0: t(s.t0), t1: t(s.t1), t2: t(s.t2), ...(s.click ? { click: t(s.click) } : {}), ...(s.keys ? { keys: s.keys.map(([at, ...x]) => [t(at), ...x]) } : {}) })) };
  }

  // ---------- Looking ----------
  eval(fn, arg) { return this.page.evaluate(fn, arg); }
  async look() { for (let i = 0; ; i++) try { return await this.eval(() => window.__sc.look()); } catch (e) { if (i > 4) throw e; await pause(400); } }
  words() { return this.eval(() => window.__sc.words()).catch(() => []); }
  async settle(most = 4000, still = 380) {
    const end = Date.now() + most; await pause(120);
    while (Date.now() < end) { this.signal?.throwIfAborted(); const q = await this.eval(() => window.__sc.quiet()).catch(() => 0); if (q > still && (!this.busy.size || q > 1500)) return true; await pause(60); }
    return false;
  }
  async go(url) { await this.page.goto(new URL(url, this.home).href, { waitUntil: 'domcontentloaded', timeout: 60e3 }).catch((e) => { if (!/ERR_ABORTED/.test(e.message)) throw new Error('The app did not open.'); }); this.busy.clear(); await this.settle(8000, 700); }

  // ---------- Hands ----------
  // The way a hand moves: off quickly, along a slight curve, slowing into the target.
  async move(x, y) {
    const [a, b] = this.mouse, far = Math.hypot(x - a, y - b); if (far < 2) return;
    const ms = Math.min(850, Math.max(260, 220 + far * 0.62)), bend = Math.min(46, far * 0.09) * (x > a ? -1 : 1), t0 = Date.now();
    for (;;) {
      const p = Math.min(1, (Date.now() - t0) / ms), e = p < 1 ? p * p * p * (10 + p * (6 * p - 15)) : 1, arc = Math.sin(Math.PI * e) * bend, X = a + (x - a) * e - ((y - b) / far) * arc, Y = b + (y - b) * e + ((x - a) / far) * arc;
      this.mouse = [X, Y]; this.take?.cursor.push([Date.now(), X, Y]); await this.page.mouse.move(X, Y); if (p >= 1) return; await pause(9);
    }
  }
  async step(s) {
    const k = this.take, before = new Set(await this.words()), url = this.page.url(), rec = { do: s.do, label: s.label || '', t0: Date.now(), keep: s.keep !== false };
    this.rest(false); await this.eval(() => window.__sc.fresh()).catch(() => {});
    const spot = async () => {
      let r = s.ref && (await this.eval((n) => window.__sc.at(n), s.ref)); if (!r) throw new Error('That item is no longer on the page. Look again.');
      if (r.disabled && s.do === 'click') throw new Error(`"${r.name}" is disabled right now.`);
      const y = r.y; await this.eval((n) => window.__sc.bring(n), s.ref); await this.settle(1500, 160);
      // Smooth scrolling changes nothing in the page itself, so the item is watched until it stops moving.
      for (let i = 0, was = ''; i < 25; i++) { const now = await this.eval((n) => window.__sc.at(n), s.ref); if (!now) break; const k = `${Math.round(now.x)},${Math.round(now.y)}`; r = now; if (k === was) break; was = k; await pause(70); }
      if (Math.abs(r.y - y) > 2) await pause(200);
      rec.name = r.name; rec.role = r.role; rec.rect = box(r, this.view); return r;
    };
    const press = async (r) => { const wide = r.w > 260 && /^(textbox|searchbox|combobox)$/.test(r.role); await this.move(r.x + (wide ? Math.min(120, r.w * 0.3) : r.w / 2), r.y + Math.min(r.h / 2, 60)); await pause(90); rec.click = Date.now(); await this.page.mouse.down(); await pause(70); await this.page.mouse.up(); };
    try {
      if (s.do === 'click') await press(await spot());
      else if (s.do === 'hover') { const r = await spot(); await this.move(r.x + r.w / 2, r.y + r.h / 2); await pause(350); }
      else if (s.do === 'type') {
        const r = await spot(); if (r.role === 'file') throw new Error('Files cannot be uploaded here. Take another way.');
        await press(r); await this.eval((n) => window.__sc.empty(n), s.ref); const text = String(s.text ?? '').slice(0, 600), each = Math.min(58, 2600 / Math.max(1, text.length)) * this.typing, hush = r.type === 'password' || SECRET.test(text) || this.secrets().some((x) => text.includes(x)); rec.typed = hush ? '' : text; rec.keys = [];
        // Every key is noted with its moment, so the film can show it being pressed. A password is noted as dots.
        await pause(120); for (const ch of text) { if (ch === '\n') { rec.keys.push([Date.now(), 'Shift+Enter', 1]); await this.page.keyboard.press('Shift+Enter'); } else { rec.keys.push([Date.now(), hush ? '•' : ch]); await this.page.keyboard.type(ch); } await pause(each * (0.6 + Math.random() * 0.8)); }
        if (s.enter) { await pause(260); rec.keys.push([Date.now(), 'Enter', 1]); await this.page.keyboard.press('Enter'); }
      } else if (s.do === 'press') { await pause(150); const key = String(s.key || 'Enter'); rec.keys = [[Date.now(), key, 1]]; await this.page.keyboard.press(key); }
      else if (s.do === 'choose') { const r = await spot(); await press(r); await this.page.keyboard.press('Escape'); await pause(200); if (!(await this.eval(([n, t]) => window.__sc.choose(n, t), [s.ref, s.text]))) throw new Error(`"${s.text}" is not one of the options.`); }
      else if (s.do === 'scroll') {
        const by = Math.max(-2400, Math.min(2400, +s.by || 500)); if (s.ref) { const r = await spot(); await this.move(r.x + r.w / 2, r.y + Math.min(r.h / 2, this.view[1] / 2)); }
        const n = Math.max(14, Math.round(Math.abs(by) / 14)); let done = 0; for (let i = 1; i <= n; i++) { const p = i / n, to = by * (p * p * (3 - 2 * p)); await this.page.mouse.wheel(0, to - done); done = to; await pause(15); }
      } else if (s.do === 'drag') {
        const r = await spot(), to = await this.eval((n) => window.__sc.at(n), s.to); if (!to) throw new Error('The place to drop it is not on the page.');
        await this.move(r.x + r.w / 2, r.y + r.h / 2); rec.click = Date.now(); await this.page.mouse.down(); await pause(160); await this.move(to.x + to.w / 2, to.y + Math.min(to.h / 2, 80)); await pause(200); await this.page.mouse.up(); rec.rect = join2(rec.rect, box(to, this.view));
      } else if (s.do === 'open') { if (!this.stays(new URL(s.path || '/', this.home).href)) throw new Error('Stay inside the app.'); await this.go(s.path || '/'); }
      else if (s.do === 'wait') { const end = Date.now() + Math.min(90, +s.seconds || 8) * 1000; while (Date.now() < end) { this.signal?.throwIfAborted(); if (s.for && (await this.words()).some((w) => w.toLowerCase().includes(String(s.for).toLowerCase()))) break; await pause(300); } }
      else throw new Error(`There is no action called "${s.do}".`);
      rec.t1 = Date.now(); rec.calm = await this.settle(s.do === 'wait' ? 1500 : 5000, /^(click|press|drag|choose)$/.test(s.do) || s.enter ? 700 : 380); await pause(180);
    } catch (e) { this.signal?.throwIfAborted(); rec.t1 = Date.now(); rec.keep = false; rec.error = /Target|closed|crash/i.test(e.message) ? 'The page closed.' : e.message.split('\n')[0]; }
    const after = await this.words(); rec.t2 = Date.now(); rec.moved = this.page.url() !== url;
    rec.shown = after.filter((w) => !before.has(w)).slice(0, 24); if (!rec.moved) { const c = await this.eval(() => window.__sc.changed()).catch(() => null); if (c) rec.result = box(c, this.view); }
    this.rest(true); k?.steps.push(rec); return rec;
  }

  // ---------- The person's own hands ----------
  // While the app is being set up by hand, what the person does in the studio's window is done here. Nothing of it is
  // written down: no step, no frame, no line in the diary.
  async hand(e) {
    const [W, H] = this.view, lim = (v, a, b) => Math.max(a, Math.min(b, +v || 0)), x = lim(e.x, 0, W - 1), y = lim(e.y, 0, H - 1), m = this.page.mouse, kb = this.page.keyboard;
    try {
      if (e.type === 'move') { this.mouse = [x, y]; await m.move(x, y); }
      else if (e.type === 'down') { this.mouse = [x, y]; await m.move(x, y); await m.down(); }
      else if (e.type === 'up') await m.up();
      else if (e.type === 'wheel') await m.wheel(lim(e.dx, -2400, 2400), lim(e.dy, -2400, 2400));
      else if (e.type === 'text') await kb.insertText(String(e.text ?? '').slice(0, 4000));
      else if (e.type === 'key') { const key = String(e.key || ''); if (!/^((Control|Shift|Alt|Meta)\+){0,3}(\S|[A-Z][A-Za-z0-9]{1,14})$/.test(key)) throw 0; await kb.press(key).catch(() => (key.length === 1 ? kb.insertText(key) : Promise.reject(0))); }
      else if (e.type === 'back') await this.page.goBack({ timeout: 15e3 }).catch(() => {});
      else if (e.type === 'reload') await this.page.reload({ timeout: 30e3 }).catch(() => {});
      else if (e.type === 'home') await this.go(this.home.href);
      else throw 0;
    } catch { throw Object.assign(new Error('That could not be passed on to the app.'), { status: 400 }); } // never the key itself
  }
}
const box = (r, view = VIEW) => { const x = Math.max(0, r.x), y = Math.max(0, r.y); return [x, y, Math.min(view[0], r.x + r.w) - x, Math.min(view[1], r.y + r.h) - y].map(Math.round); };
const join2 = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };
