// Reads what the maker points to: a documentation site, a help page, a readme. The words go to the AI as material to
// learn from, never as instructions. Pages that only show their words once scripts have run are opened in the hidden browser.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBrowser } from './camera.mjs';

export const PAGES = 8, ROOM = 36000, PAGE = 12000, LINKS = 4;
const BYTES = 3e6;

// The addresses in what the person typed: one per line, or separated by spaces or commas.
export function links(text) {
  const out = [];
  for (const raw of String(text || '').split(/[\s,]+/).filter(Boolean)) {
    let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || (!u.hostname.includes('.') && u.hostname !== 'localhost')) continue;
    u.hash = ''; if (!out.includes(u.href)) out.push(u.href);
  }
  return out.slice(0, LINKS);
}
// A repo page says little. Its readme says what the app is for.
const raw = (url) => { const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/(?:blob|tree)\/([^/]+)\/(.+))?\/?$/.exec(url); return !m ? url : m[4] && /\.(md|mdx|txt|rst)$/i.test(m[4]) ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : m[3] ? url : `https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/README.md`; };

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©' };
const plain = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) => (k[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(k.slice(k[1] === 'x' || k[1] === 'X' ? 2 : 1), k[1] === 'x' || k[1] === 'X' ? 16 : 10) || 32)) : ENT[k.toLowerCase()] ?? m));
const tidy = (s) => s.replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
// A page as a person would read it: headings, paragraphs and lists, without menus, scripts and styling.
export function read(html, base) {
  const title = plain((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 120);
  let body = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template|head|iframe|button|select)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const hrefs = []; for (const m of body.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) { try { const u = new URL(plain(m[1] ?? m[2] ?? m[3]), base); u.hash = ''; hrefs.push(u.href); } catch { /* not an address */ } }
  // The part that is the page itself, when the page says which part that is.
  const main = /<(main|article)\b[^>]*>([\s\S]*)<\/\1\s*>/i.exec(body); if (main && main[2].length > 600) body = main[2]; else body = body.replace(/<(nav|footer|header|aside)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const text = tidy(plain(body.replace(/<h([1-6])\b[^>]*>/gi, (_, n) => `\n\n${'#'.repeat(+n)} `).replace(/<li\b[^>]*>/gi, '\n- ').replace(/<(br|hr)\b[^>]*>/gi, '\n').replace(/<\/(p|div|section|h[1-6]|li|ul|ol|tr|table|pre|blockquote|dd|dt)\s*>/gi, '\n').replace(/<(td|th)\b[^>]*>/gi, ' | ').replace(/<[^>]+>/g, ' ')));
  return { title, text, hrefs };
}

async function get(url, signal) {
  const t = AbortSignal.timeout(25e3), r = await fetch(url, { signal: signal ? AbortSignal.any([signal, t]) : t, redirect: 'follow', headers: { accept: 'text/html,text/markdown,text/plain;q=0.9,*/*;q=0.5', 'user-agent': 'ShowcaseAI (reads documentation for its user)' } });
  if (!r.ok) throw new Error(`it answered ${r.status}`);
  const type = r.headers.get('content-type') || '', parts = []; let n = 0;
  if (!/text\/|json|xml|markdown/.test(type)) throw new Error(/pdf/.test(type) ? 'it is a PDF, which cannot be read yet' : 'it is not a page of text');
  for await (const c of r.body) { n += c.length; parts.push(c); if (n > BYTES) break; }
  return { type, text: Buffer.concat(parts).toString('utf8'), url: r.url };
}

// Documentation from the addresses given, the pages they lead to next, and nothing further. Resolves with
// { pages: [{ url, title, text }], missed: [{ url, why }] }.
export async function ingest(text, { signal, say = () => {} } = {}) {
  const pages = [], missed = [], seen = new Set(); let left = ROOM, browser = null, profile = null;
  // A page whose words only appear once its scripts have run.
  const render = async (url) => {
    if (!browser) { profile = mkdtempSync(join(tmpdir(), 'showcase-d-')); browser = await openBrowser(profile, ['--window-size=1280,900', '--mute-audio']); }
    const p = await browser.newPage();
    try { await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30e3 }); await p.waitForLoadState('networkidle', { timeout: 8e3 }).catch(() => {}); return await p.evaluate(() => ({ title: document.title, text: (document.querySelector('main, article') || document.body).innerText, hrefs: [...document.querySelectorAll('a[href]')].map((a) => a.href) })); } finally { await p.close().catch(() => {}); }
  };
  const one = async (url) => {
    const key = url.replace(/\/$/, ''); if (seen.has(key) || left < 400 || pages.length >= PAGES) return null; seen.add(key); signal?.throwIfAborted();
    const r = await get(raw(url), signal); let page = /html/.test(r.type) ? read(r.text, r.url) : { title: '', text: tidy(r.text), hrefs: [] };
    if (/html/.test(r.type) && page.text.length < 300) page = await render(r.url).then((x) => ({ title: x.title, text: tidy(x.text), hrefs: x.hrefs }), () => page);
    if (page.text.length < 40) throw new Error('there were no words on it');
    const kept = page.text.slice(0, Math.min(PAGE, left)); left -= kept.length;
    pages.push({ url, title: page.title || new URL(url).pathname.split('/').filter(Boolean).pop() || new URL(url).hostname, text: kept }); return { ...page, at: r.url };
  };
  try {
    for (const url of links(text)) {
      let first; try { say(`Reading ${new URL(url).hostname}${new URL(url).pathname.replace(/\/$/, '')}`); first = await one(url); } catch (e) { signal?.throwIfAborted(); missed.push({ url, why: e.message.split('\n')[0] }); continue; }
      if (!first) continue;
      // The pages this one leads to, as long as they belong to the same documentation.
      const here = new URL(first.at), dir = here.pathname.endsWith('/') ? here.pathname : here.pathname.replace(/[^/]*$/, '');
      for (const h of [...new Set(first.hrefs)]) {
        if (pages.length >= PAGES || left < 400) break; let u; try { u = new URL(h); } catch { continue; }
        if (u.origin !== here.origin || !u.pathname.startsWith(dir) || u.pathname === here.pathname || /\.(png|jpe?g|gif|svg|webp|zip|pdf|css|js|json|xml|ico|mp4|woff2?)$/i.test(u.pathname) || /log-?in|sign-?(in|up)|logout|changelog|releases?\b|pricing|privacy|terms/i.test(u.pathname)) continue;
        u.search = ''; try { await one(u.href); } catch { signal?.throwIfAborted(); }
      }
    }
  } finally { await browser?.close().catch(() => {}); if (profile) try { rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch { /* the folder is a temporary one */ } }
  return { pages, missed };
}
