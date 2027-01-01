// The hidden browser and the recorder. Nothing opens on the desktop: the app is drawn off screen at twice its size, so
// there are no notifications, no other windows and no address bar, and a close-up is still sharp.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { Recorder, VIEW, around, box, pause } from './recorder.mjs';
import { SECRET } from './source.mjs';

export { VIEW };
export const SCALE = 2;
const EYES = readFileSync(fileURLToPath(new URL('./eyes.js', import.meta.url)), 'utf8');

const SLOW = /^(xhr|fetch|document|script)$/;
// How long each kind of unfinished is waited for, at most. Some apps always have something that turns.
const PATIENCE = { load: 9000, turn: 2500, hollow: 1800, move: 2600, image: 4000, font: 2000 };
const LINUX = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const LOOKS = ['--force-color-profile=srgb', '--no-first-run', '--no-default-browser-check', '--disable-features=Translate,msEdgeSidebarV2', '--font-render-hinting=none'];
// Browsers like to open a connection ahead of time and leave it silent. A small server that talks to one caller at a time,
// such as Python's own, then waits for that one for ever, and the app never opens again.
function plainly(profile) { const f = join(profile, 'Default', 'Preferences'); if (existsSync(f)) return; mkdirSync(join(profile, 'Default'), { recursive: true }); writeFileSync(f, JSON.stringify({ net: { network_prediction_options: 2 } })); }
export async function openBrowser(profile, args = []) {
  plainly(profile);
  const base = { headless: true, viewport: null, args: [...LOOKS, ...args], ignoreDefaultArgs: ['--mute-audio'], acceptDownloads: false, locale: 'en-US' };
  const own = process.env.SHOWCASE_BROWSER || (process.platform === 'linux' && LINUX.find(existsSync)), tries = own ? [{ executablePath: own }] : [{ channel: 'msedge' }, { channel: 'chrome' }];
  let why; for (const t of tries) try { return await chromium.launchPersistentContext(profile, { ...base, ...t }); } catch (e) { why = e; }
  throw new Error(/not found|doesn't exist|ENOENT/i.test(why.message) ? 'ShowcaseAI needs Microsoft Edge or Google Chrome on this computer.' : `The hidden browser could not start: ${why.message.split('\n')[0]}`);
}


export class Camera extends Recorder {
  // view: the size of the window the app is shown in. typing: how long a keystroke takes, as a share of the natural time.
  static async open(url, { signal, view = VIEW, typing = 1, vm = null } = {}) {
    const c = new Camera({ signal, view, typing }); c.vm = vm; c.home = new URL(url); const args = [`--force-device-scale-factor=${SCALE}`, `--window-size=${c.view}`, '--hide-scrollbars', '--mute-audio'];
    // In a virtual machine the browser runs in there too, and only its pictures come out.
    if (vm) { c.browser = await chromium.connectOverCDP(await vm.browser([...LOOKS, ...args])); c.ctx = c.browser.contexts()[0]; } else { c.profile = mkdtempSync(join(tmpdir(), 'showcase-')); c.ctx = await openBrowser(c.profile, args); }
    try {
      await c.bind(); await c.film(c.ctx.pages()[0] || (await c.ctx.newPage()));
      const { windowId } = await c.cdp.send('Browser.getWindowForTarget');
      for (let i = 0; i < 3; i++) { const [w, h] = await c.page.evaluate(() => [innerWidth, innerHeight]); if (w === c.view[0] && h === c.view[1]) break; const { bounds } = await c.cdp.send('Browser.getWindowBounds', { windowId }); await c.cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: bounds.width + c.view[0] - w, height: bounds.height + c.view[1] - h } }); await pause(150); }
      // A link that wants a new tab opens in the filmed one. Links that leave the app go nowhere.
      c.ctx.on('page', async (p) => { if (p === c.page || c.side) return; const to = p.url() !== 'about:blank' ? p.url() : await p.waitForURL((u) => String(u) !== 'about:blank', { timeout: 3000, waitUntil: 'commit' }).then(() => p.url(), () => ''); await p.close().catch(() => {}); if (to && c.stays(to)) c.page.goto(to).catch(() => {}); });
      await c.page.route('**/*', (r) => { const q = r.request(); return q.isNavigationRequest() && q.frame() === c.page.mainFrame() && !c.stays(q.url()) ? r.abort('aborted') : r.continue(); });
      await c.go(url); await c.roll(); return c;
    } catch (e) { await c.close(); throw e; }
  }
  // An app that is a page inside a program of its own, such as one made with Electron or WebView2, and already runs.
  static async attach(port, { signal, typing = 1, vm = null } = {}) {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`), ctx = browser.contexts()[0], c = new Camera({ signal, typing }); c.ctx = ctx; c.browser = browser; c.guest = true; c.vm = vm;
    try {
      const real = (p) => !/^(devtools|chrome-extension|about):/.test(p.url()); let page; for (let i = 0; i < 40 && !page; i++) { page = ctx.pages().filter(real).at(-1); if (!page) await pause(250); } if (!page) throw new Error('The program has no window with a page in it.');
      // The biggest window is the app. A splash screen is small and soon gone.
      let most = 0; for (const p of ctx.pages().filter(real)) { const n = await p.evaluate(() => innerWidth * innerHeight).catch(() => 0); if (n > most) { most = n; page = p; } }
      c.home = new URL(page.url()); await c.bind(); await c.film(page); await page.evaluate(EYES); c.view = await page.evaluate(() => [innerWidth, innerHeight]); c.mouse = [c.view[0] * 0.62, c.view[1] * 0.7]; await c.roll(); return c;
    } catch (e) { await c.close(); throw e; }
  }
  // What the person typed into fields that hold keys and passwords while setting the app up. It lives in memory only, for
  // as long as this browser does, and is there so the page can blur it wherever it shows up again.
  async bind() {
    await this.ctx.exposeBinding('__scVault', (_, op, id, value) => { if (op === 'put' && this.hands) { if (value) this.fields.set(String(id), String(value).slice(0, 4000)); else this.fields.delete(String(id)); } return { hands: this.hands, secrets: this.secrets() }; });
    await this.ctx.addInitScript({ content: EYES });
  }
  async film(page) {
    this.page = page; this.busy = new Map(); this.cdp = await this.ctx.newCDPSession(page); const slow = (r) => SLOW.test(r.resourceType());
    page.on('request', (r) => { if (slow(r)) this.busy.set(r, Date.now()); }); for (const e of ['requestfinished', 'requestfailed']) page.on(e, (r) => this.busy.delete(r));
    // Whether anybody answers the app's own questions. An interface without its back end looks fine and stays empty.
    this.calls = new Map(); const own = (r) => /^(xhr|fetch|eventsource)$/.test(r.resourceType()) && this.stays(r.url()), heard = (r, code, kind = '') => { if (!own(r)) return; const path = new URL(r.url()).pathname, c = this.calls.get(path) || { how: r.method(), ok: 0, bad: 0 }, named = /(^|\/)(api|rpc|trpc|graphql|v\d+)(\/|$)/i.test(path); if (named && code === 200 && /text\/html/.test(kind)) { c.bad++; c.code = 'answered with a page instead of data'; } else if (code && (code < 400 || /^(400|401|403|409|422|429)$/.test(String(code)))) c.ok++; else { c.bad++; c.code = code; } c.api = named || r.method() !== 'GET' || (/json|event-stream/.test(kind) && !/\.\w{2,5}$/.test(path)); this.calls.set(path, c); };
    page.on('response', (r) => heard(r.request(), r.status(), r.headers()['content-type'] || '')); page.on('requestfailed', (r) => { if (!/ABORTED/.test(r.failure()?.errorText || '')) heard(r, 0); });
    page.on('pageerror', (e) => this.errors.push(String(e.message).slice(0, 200))); page.on('dialog', (d) => d.accept().catch(() => {}));
    this.cdp.on('Page.screencastFrame', (f) => { this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); this.frame(Buffer.from(f.data, 'base64'), f.metadata.timestamp * 1000 + (this.vm?.skew || 0)); });
  }
  async roll() {
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: this.view[0] * SCALE, maxHeight: this.view[1] * SCALE, everyNthFrame: 1 });
    await pause(400); if (!this.last) this.frame(Buffer.from((await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data, 'base64'), Date.now()); // a page that stands still sends nothing by itself
  }
  stays(url) { try { const u = new URL(url); return u.protocol === 'about:' || u.protocol === 'blob:' || (this.guest && u.protocol === this.home.protocol && !/^https?:$/.test(u.protocol)) || u.host === this.home.host || (/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^(localhost|127\.0\.0\.1)$/.test(this.home.hostname)) || (this.home.hostname.includes('.') && u.hostname.split('.').slice(-2).join('.') === this.home.hostname.split('.').slice(-2).join('.')); } catch { return false; } }
  get gone() { return this.page.isClosed(); }
  async ended() { return this.gone; }
  async close() { if (this.browser) await this.browser.close().catch(() => {}); else await this.ctx?.close().catch(() => {}); if (this.profile) try { rmSync(this.profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch {} }

  // ---------- Looking ----------
  eval(fn, arg) { return this.page.evaluate(fn, arg); }
  // deep: everything on the page, also what is far below the fold.
  async look(deep = this.deep) { for (let i = 0; ; i++) try { return await this.eval((d) => window.__sc.look(d), deep); } catch (e) { if (i > 4) throw e; await pause(400); } }
  // Reads several pages at once, each in a tab of its own next to the filmed one, and hands over what is on them. Nothing is
  // pressed. An app that lives inside a program of its own has only its own window, so there this does nothing.
  async peek(urls, each) {
    if (this.guest || !urls.length) return false; const line = [...urls], one = async () => {
      const tab = await this.ctx.newPage(), busy = new Map(); tab.on('request', (r) => { if (SLOW.test(r.resourceType())) busy.set(r, Date.now()); }); for (const e of ['requestfinished', 'requestfailed']) tab.on(e, (r) => busy.delete(r)); try {
        await tab.route('**/*', (r) => { const q = r.request(); return q.isNavigationRequest() && !this.stays(q.url()) ? r.abort('aborted') : r.continue(); }); tab.on('dialog', (d) => d.dismiss().catch(() => {}));
        for (let u; (u = line.shift());) {
          this.signal?.throwIfAborted(); try {
            const r = await tab.goto(new URL(u.href, this.home).href, { waitUntil: 'domcontentloaded', timeout: 15e3 }); if (r && r.status() >= 400) { await each(u, null); continue; }
            await pause(120); const hazy = await this.ready(tab, busy); await each(u, await tab.evaluate(() => window.__sc.look(true)), await tab.screenshot({ type: 'jpeg', quality: 80, timeout: 5000 }).catch(() => null), hazy); busy.clear();
          } catch (e) { this.signal?.throwIfAborted(); console.error('peek:', String(e.message).split('\n')[0]); }
        }
      } finally { await tab.close().catch(() => {}); }
    };
    this.side = true; try { await Promise.all(Array.from({ length: Math.min(5, line.length) }, one)); } finally { this.side = false; await this.page.bringToFront().catch(() => {}); } return true;
  }
  // Waits until the screen has really finished: rows instead of grey bars, panels filled, dialogs in their place, pictures
  // loaded. True when something was still loading after all that time, so that the screen is worth a second look later. What
  // turned out to be there always is not waited for again.
  async ready(page = this.page, busy = this.busy) {
    const t0 = Date.now(), usual = (this.usual ||= new Set()), late = (this.lateness ||= new Map()); let was = null, r;
    for (;;) {
      this.signal?.throwIfAborted(); r = await page.evaluate((u) => window.__sc.rests(u), [...usual]).catch(() => null); const gone = Date.now() - t0; if (!r) { if (gone > 9000) return true; await pause(150); continue; }
      // A screen that has stood still for a while needs no second look to be sure of it. What only glides is among the marks.
      const alike = was ? was.length === r.pose.length && r.pose.filter((x, i) => x !== was[i]).length <= r.pose.length * 0.1 : r.quiet > 300, net = [...busy.values()].some((at) => Date.now() - at < 2500); was = r.pose;
      if (!(r.marks.some(([k]) => gone < PATIENCE[k]) || (!alike && gone < 2200) || (net && gone < 5000) || (r.quiet < 220 && gone < 3000))) break; await pause(110);
    }
    // A wheel that never stops, or a surface that is meant to be empty, is part of the app.
    let hazy = false; for (const [k, id] of r.marks) { if (k === 'load') { hazy = true; late.set(id, (late.get(id) || 0) + 1); if (late.get(id) > 1) usual.add(id); } else if (k === 'turn' || k === 'hollow') usual.add(id); } return hazy;
  }
  // A picture of the screen as it is now, taken for the purpose: the last frame of the recording can be a moment old. The
  // pointer steps aside first, so that no tooltip lies over it. Over an open menu it stays, because some close without it.
  async shot(popup) {
    if (popup?.kind !== 'menu') { const r = popup?.rect, inside = r && this.mouse[0] > r[0] && this.mouse[0] < r[0] + r[2] && this.mouse[1] > r[1] && this.mouse[1] < r[1] + r[3]; if (inside || !r) { this.mouse = inside ? [r[0] + 4, r[1] + 4] : [this.view[0] - 3, this.view[1] * 0.5]; await this.point(...this.mouse).catch(() => {}); await pause(50); if (await this.page.evaluate(() => document.getAnimations().some((a) => a.playState === 'running') || window.__sc.quiet() < 60).catch(() => false)) await pause(170); } }
    const b = await Promise.race([this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86 }).then((x) => Buffer.from(x.data, 'base64')), pause(5000)]).catch(() => null); return b || this.last;
  }
  // The questions of the app that nobody answers, when that is all of them.
  deaf() { const all = [...this.calls].filter(([, c]) => c.api); return all.length && all.every(([, c]) => !c.ok) ? all.slice(0, 8).map(([path, c]) => `${c.how} ${path} ${c.code || 'no answer'}`) : []; }
  // One picture of the page as it is, for an AI that can see.
  picture() { return this.last; }
  // An error page a developer's server puts over the app, in its own words.
  ill() { return this.eval(() => { const o = document.querySelector('vite-error-overlay'), n = document.querySelector('nextjs-portal'), w = document.querySelector('#webpack-dev-server-client-overlay'), t = (r) => (r?.textContent || '').replace(/\s+/g, ' ').trim(); const a = o ? t(o.shadowRoot?.querySelector('.message-body') || o.shadowRoot) : ''; if (a) return a.slice(0, 1500); const d = n?.shadowRoot?.querySelector('[role=dialog], [data-nextjs-dialog]'); if (d) return t(d).slice(0, 1500); if (w) { try { return t(w.contentDocument?.body).slice(0, 1500) || 'The build failed.'; } catch { return 'The build failed.'; } } return ''; }).catch(() => ''); }
  fresh() { return this.eval(() => window.__sc.fresh()).catch(() => {}); }
  changed() { return this.eval(() => window.__sc.changed()); }
  colors() { return this.eval(() => window.__sc.colors()); }
  // Whether what the person does right now is theirs alone, or the film's.
  async arm(on) { this.hands = on; await this.eval((x) => { window.__sc.hands = x; }, on).catch(() => {}); }
  async settle(most = 4000, still = 380) {
    const end = Date.now() + most; await pause(this.quick ? 60 : 120);
    while (Date.now() < end) { this.signal?.throwIfAborted(); const q = await this.eval(() => window.__sc.quiet()).catch(() => 0); if (q > still && (!this.busy.size || q > 1500)) return true; await pause(60); }
    return false;
  }
  async go(url) { await this.page.goto(new URL(url, this.home).href, { waitUntil: 'domcontentloaded', timeout: 60e3 }).catch((e) => { if (!/ERR_ABORTED/.test(e.message)) throw new Error('The app did not open.'); }); this.busy.clear(); await this.settle(8000, this.quick ? 420 : 700); }

  // ---------- Hands ----------
  point(x, y) { return this.page.mouse.move(x, y); }
  async perform(s, rec) {
    const wait = (ms) => pause(this.quick ? ms / 6 : ms), acts = /^(click|double|right|press|drag|choose)$/.test(s.do) || s.enter;
    const point = !s.ref && s.x > 0 && s.y > 0 && s.x < this.view[0] && s.y < this.view[1];
    const spot = async () => {
      if (point) { rec.name = ''; rec.rect = box({ x: s.x - 14, y: s.y - 14, w: 28, h: 28 }, this.win || this.view); return { x: s.x, y: s.y, w: 0, h: 0, role: '' }; }
      let r = s.ref && (await this.eval((n) => window.__sc.at(n), s.ref)); if (!r) throw new Error('That item is no longer on the page. Look again.');
      if (r.disabled && s.do === 'click') throw new Error(`"${r.name}" is disabled right now.`);
      const y = r.y; await this.eval(([n, q]) => window.__sc.bring(n, q), [s.ref, this.quick]); await this.settle(1500, 160);
      // Smooth scrolling changes nothing in the page itself, so the item is watched until it stops moving.
      for (let i = 0, was = ''; i < 25; i++) { const now = await this.eval((n) => window.__sc.at(n), s.ref); if (!now) break; const k = `${Math.round(now.x)},${Math.round(now.y)}`; r = now; if (k === was) break; was = k; await pause(70); }
      if (Math.abs(r.y - y) > 2) await wait(200);
      rec.name = r.name; rec.role = r.role; rec.rect = box(r, this.win || this.view); return r;
    };
    const press = async (r) => { const wide = r.w > 260 && /^(textbox|searchbox|combobox)$/.test(r.role); await this.move(r.x + (wide ? Math.min(120, r.w * 0.3) : r.w / 2), r.y + Math.min(r.h / 2, 60)); await wait(90); rec.click = Date.now(); await this.page.mouse.down(); await pause(this.quick ? 15 : 70); await this.page.mouse.up(); };
    if (s.do === 'click') await press(await spot());
    else if (s.do === 'right') { const r = await spot(); await this.move(r.x + r.w / 2, r.y + Math.min(r.h / 2, 60)); await wait(90); rec.click = Date.now(); await this.page.mouse.click(...this.mouse, { button: 'right' }); }
    else if (s.do === 'double') { const r = await spot(); await press(r); await this.page.mouse.down({ clickCount: 2 }); await this.page.mouse.up({ clickCount: 2 }); }
    else if (s.do === 'hover') { const r = await spot(); await this.move(r.x + r.w / 2, r.y + r.h / 2); await wait(350); }
    // Brings something into the picture to talk about. The pointer keeps out of it.
    else if (s.do === 'show') { const r = await spot(); rec.show = true; if (r.w * r.h < this.view[0] * this.view[1] * 0.4) { const [x, y] = this.mouse; if (x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h) await this.move(Math.min(this.view[0] - 30, r.x + r.w + 24), Math.min(this.view[1] - 30, r.y + r.h + 24)); } await wait(500); }
    else if (s.do === 'type') {
      const r = await spot(); if (r.role === 'file') throw new Error('Files cannot be uploaded here. Take another way.');
      await press(r); if (point) await this.page.keyboard.press('Control+A'); else await this.eval((n) => window.__sc.empty(n), s.ref); const text = String(s.text ?? '').slice(0, 600), each = Math.min(58, 2600 / Math.max(1, text.length)) * this.typing, hush = r.type === 'password' || SECRET.test(text) || this.secrets().some((x) => text.includes(x)); rec.typed = hush ? '' : text; rec.keys = [];
      // Every key is noted with its moment, so the film can show it being pressed. A password is noted as dots.
      await pause(120); for (const ch of text) { if (ch === '\n') { rec.keys.push([Date.now(), 'Shift+Enter', 1]); await this.page.keyboard.press('Shift+Enter'); } else { rec.keys.push([Date.now(), hush ? '•' : ch]); await this.page.keyboard.type(ch); } await pause(each * (0.6 + Math.random() * 0.8)); }
      if (s.enter) { await pause(260); rec.keys.push([Date.now(), 'Enter', 1]); await this.page.keyboard.press('Enter'); }
    } else if (s.do === 'press') { await wait(150); const key = String(s.key || 'Enter'); rec.keys = [[Date.now(), key, 1]]; await this.page.keyboard.press(key).catch(() => { throw new Error(`There is no key called "${key}".`); }); }
    else if (s.do === 'choose') { const r = await spot(); await press(r); await this.page.keyboard.press('Escape'); await pause(200); if (!(await this.eval(([n, t]) => window.__sc.choose(n, t), [s.ref, s.text]))) throw new Error(`"${s.text}" is not one of the options.`); }
    else if (s.do === 'scroll') {
      const by = Math.max(-2400, Math.min(2400, +s.by || 500)); if (s.ref) { const r = await spot(); await this.move(r.x + r.w / 2, r.y + Math.min(r.h / 2, this.view[1] / 2)); }
      const n = Math.max(14, Math.round(Math.abs(by) / 14)); let done = 0; for (let i = 1; i <= n; i++) { const p = i / n, to = by * (p * p * (3 - 2 * p)); await this.page.mouse.wheel(0, to - done); done = to; await pause(15); }
    } else if (s.do === 'drag') {
      const r = await spot(), to = s.to ? await this.eval((n) => window.__sc.at(n), s.to) : s.tox > 0 ? { x: s.tox, y: s.toy, w: 0, h: 0 } : null; if (!to) throw new Error('The place to drop it is not on the page.');
      await this.move(r.x + r.w / 2, r.y + r.h / 2); rec.click = Date.now(); await this.page.mouse.down(); await pause(160); await this.move(to.x + to.w / 2, to.y + Math.min(to.h / 2, 80)); await pause(200); await this.page.mouse.up(); rec.rect = around(rec.rect, box(to, this.win || this.view));
    } else if (s.do === 'open') { if (!this.stays(new URL(s.path || '/', this.home).href)) throw new Error('Stay inside the app.'); await this.go(s.path || '/'); }
    else if (s.do === 'wait') await this.until(s, rec);
    else throw new Error(`There is no action called "${s.do}".`);
    rec.t1 = Date.now(); rec.calm = await this.settle(this.quick ? 2600 : s.do === 'wait' ? 1500 : 5000, this.quick ? (acts ? 320 : 160) : acts ? 700 : 380); await wait(180);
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
