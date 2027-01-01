// Runs inside the filmed page, before its own code. Tells the operator what can be seen and used, notices when the page
// has settled and what a step changed, and blurs anything that looks like a key before it is ever painted.
(() => {
  if (window.__sc || window.top !== window) return;
  const KEYS = /\b(sk-[\w-]{16,}|sk_(live|test)_\w{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abprs]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+|glpat-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
  const S = (window.__sc = { slid: new Set(), top: null, refs: [], last: performance.now(), touched: new Set(), floats: new Set(), hidden: 0, secrets: [], hands: false });
  // What the person typed into key and password fields while setting the app up by hand. It is blurred wherever it shows.
  const known = (t) => S.secrets.some((x) => t.includes(x)), secret = (t) => KEYS.test(t) || (S.secrets.length > 0 && known(t));
  const mask = (s) => { s = String(s || '').replace(new RegExp(KEYS, 'g'), '••••'); for (const x of S.secrets) s = s.split(x).join('••••'); return s; };

  const hide = (n) => {
    const el = n.nodeType === 3 ? n.parentElement : n; if (!el) return;
    if (n.nodeType === 3) { if (secret(n.data)) { el.style.setProperty('filter', 'blur(7px)', 'important'); S.hidden++; } return; }
    if (/^(INPUT|TEXTAREA)$/.test(el.tagName) && secret(el.value || '')) { el.style.setProperty('-webkit-text-security', 'disc', 'important'); S.hidden++; }
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), least = S.secrets.length ? 5 : 15; while (w.nextNode()) if (w.currentNode.data.length > least && secret(w.currentNode.data)) hide(w.currentNode);
    if (S.secrets.length && el.querySelectorAll) for (const f of el.querySelectorAll('input, textarea')) if (secret(f.value || '')) { f.style.setProperty('-webkit-text-security', 'disc', 'important'); S.hidden++; }
  };
  const vault = typeof window.__scVault === 'function' ? window.__scVault : null, learn = (r) => { if (!r) return; S.hands = !!r.hands; const n = S.secrets.length; S.secrets = r.secrets || []; if (S.secrets.length !== n && document.documentElement) hide(document.documentElement); };
  if (vault) { vault('list').then(learn, () => {}); addEventListener('DOMContentLoaded', () => vault('list').then(learn, () => {})); }
  // A field that holds a password, a key or a token, going by what it is and what it is called.
  const ids = new WeakMap(), doc = Math.random().toString(36).slice(2); let count = 0;
  const guarded = (el) => /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el.type === 'password' || KEYS.test(el.value || '') || /api[-_ ]?key|secret|token|passw|credential|(private|access)[-_ ]?key|\bkey\b/i.test([el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.autocomplete, el.labels?.[0]?.textContent].join(' ')));
  const tell = (el) => { if (!vault || !S.hands || !guarded(el)) return; if (!ids.has(el)) ids.set(el, `${doc}:${++count}`); vault('put', ids.get(el), el.value || '').then(learn, () => {}); };
  new MutationObserver((list) => {
    S.last = performance.now();
    for (const m of list) {
      const el = m.type === 'characterData' ? m.target.parentElement : m.target;
      if (m.type === 'childList') { for (const n of m.addedNodes) { if (n.nodeType === 1 || n.nodeType === 3) hide(n); if (n.nodeType === 1) S.touched.add(n); else if (el) S.touched.add(el); } } else { if (m.type === 'characterData') hide(m.target); if (el) S.touched.add(el); }
    }
    if (S.touched.size > 3000) S.touched.clear();
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'open', 'hidden', 'aria-expanded', 'aria-selected', 'aria-checked', 'data-state', 'value', 'src'] });
  addEventListener('input', (e) => { S.last = performance.now(); if (e.target?.nodeType === 1) { hide(e.target); tell(e.target); } }, true);
  addEventListener('change', (e) => { if (e.target?.nodeType === 1) tell(e.target); }, true);

  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  // A heading is as wide as its page; its words are not.
  const span = document.createRange?.(), tight = (n, p) => { try { span.selectNodeContents(n); const r = span.getBoundingClientRect(); if (r.width > 2 && r.height > 2) return { x: r.x, y: r.y, w: r.width, h: r.height }; } catch {} return rectOf(p); };
  const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 3 || r.height < 3) return false; return el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true; };
  const inView = (r) => r.y + r.h > 4 && r.x + r.w > 4 && r.y < innerHeight - 4 && r.x < innerWidth - 4;
  const squash = (s, n = 90) => { s = mask(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const up = (n) => n.parentElement || n.getRootNode()?.host || null;
  // Something else may lie on top: a dialog, a menu, a banner.
  const reachable = (el) => {
    const r = el.getBoundingClientRect(), pts = [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.2]];
    return pts.some(([a, b]) => { const x = r.x + r.width * a, y = r.y + r.height * b; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false; let t = document.elementFromPoint(x, y); while (t?.shadowRoot) { const d = t.shadowRoot.elementFromPoint(x, y); if (!d || d === t) break; t = d; } for (; t; t = up(t)) if (t === el) return true; return false; });
  };
  const ROLES = { A: 'link', BUTTON: 'button', SELECT: 'select', TEXTAREA: 'textbox', SUMMARY: 'button' };
  const roleOf = (el) => {
    const r = el.getAttribute('role'); if (r && /^(button|link|tab|menuitem\w*|option|checkbox|radio|switch|textbox|combobox|slider|treeitem|searchbox|spinbutton|gridcell)$/.test(r)) return r;
    if (el.tagName === 'INPUT') { const t = el.type; return t === 'hidden' ? '' : /^(checkbox|radio)$/.test(t) ? t : /^(submit|button|reset|image)$/.test(t) ? 'button' : t === 'range' ? 'slider' : t === 'file' ? 'file' : 'textbox'; }
    if (el.tagName === 'A' && !el.hasAttribute('href') && !el.onclick) return '';
    if (ROLES[el.tagName]) return ROLES[el.tagName];
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return 'textbox';
    if (el.draggable && el.tagName !== 'IMG') return 'draggable';
    if (el.hasAttribute('tabindex') && el.tabIndex >= 0) return 'button';
    if (el.tagName !== 'HTML' && el.tagName !== 'BODY' && getComputedStyle(el).cursor === 'pointer' && (!up(el) || getComputedStyle(up(el)).cursor !== 'pointer')) return 'button';
    return '';
  };
  // A button that is only a picture often says elsewhere what it is: in its tooltip, or in the name of the picture.
  const TIPS = ['title', 'data-tooltip', 'data-tip', 'data-tooltip-content', 'data-title', 'data-original-title', 'aria-description'], tipOf = (el) => { for (const a of TIPS) { const v = el.getAttribute(a); if (v) return v; } return el.querySelector?.('[title]')?.getAttribute('title') || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('svg title')?.textContent || ''; };
  const iconOf = (el) => {
    for (const k of [el, ...(el.querySelectorAll?.('svg,i,img,use,span') || [])].slice(0, 8)) {
      const c = `${k.getAttribute('class') || ''} ${k.getAttribute('data-icon') ? `icon-${k.getAttribute('data-icon')}` : ''} ${(k.getAttribute('href') || k.getAttribute('xlink:href') || '').replace(/^.*#/, 'icon-').replace(/^icon-(?=icon-)/, '')}`, all = [...c.matchAll(/(?:^|\s)(?:lucide|fa|bi|ti|tabler-icon|mdi|icon|ri|ph|feather|codicon|glyphicon|i)-([a-z][a-z0-9-]{1,30})/gi)].map((m) => m[1].toLowerCase()).filter((n) => !/^(solid|regular|brands?|light|thin|duotone|lg|sm|xs|md|xl|\dx|fw|icon|only|btn|button|wrap\w*|container|left|right|inner|box|size-.*)$/.test(n));
      const src = k.tagName === 'IMG' ? /([a-z][a-z0-9_-]{2,30})\.(?:svg|png|webp|gif)/i.exec(k.getAttribute('src') || '')?.[1] : ''; if (all[0] || src) return `${(all[0] || src).replace(/[-_]+/g, ' ').replace(/ ?icon$/i, '')} icon`;
    } return '';
  };
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' ');
    return squash(by || el.getAttribute('aria-label') || (el.labels?.[0]?.textContent) || el.getAttribute('placeholder') || (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? (el.type === 'submit' ? el.value : el.name) : /[\p{L}\p{N}]/u.test(el.innerText || '') ? el.innerText : tipOf(el) || el.innerText?.trim() || iconOf(el)) || tipOf(el));
  };
  // A switch without a name of its own is called what the row it stands in says first.
  const beside = (el) => { for (let e = up(el), i = 0; e && i < 4; e = up(e), i++) { const t = (e.innerText || '').split('\n').map((x) => x.trim()).find((x) => x.length > 2); if (t) return e.querySelectorAll('input[type=checkbox],[role=switch],[role=checkbox]').length > 1 ? '' : squash(t, 60); } return ''; };
  // Things that repeat, such as the rows of a list, are built the same way. The mark says how something is built.
  const build = (el) => { const one = (x) => (x ? `${x.tagName}.${String(x.getAttribute('class') || '').split(/\s+/).filter((c) => !/active|select|current|open|hover|focus|\d/i.test(c)).slice(0, 4).join('.')}` : ''); let s = one(el), h = 5381; for (let i = 0, n = up(el); i < 3 && n; i++, n = up(n)) s += `<${one(n)}`; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
  // A menu at the side of a dialog belongs to that dialog, not to every page.
  const place = (el) => (el.closest('[role=dialog],dialog,[aria-modal=true]') && el.closest('nav,[role=navigation],[role=tablist],aside') ? 'side' : el.closest('nav,[role=navigation],[role=menubar],aside') ? 'nav' : el.closest('[role=tablist]') ? 'tabs' : el.closest('[role=dialog],dialog,[aria-modal=true]') ? 'dialog' : el.closest('[role=menu],[role=listbox]') ? 'menu' : el.closest('header,[role=banner],[role=toolbar]') ? 'top' : el.closest('footer') ? 'foot' : '');
  const round = (r) => [r.x, r.y, r.w, r.h].map(Math.round);
  // What lies on top of the page: a dialog, a menu, a drawer. Its own box, not the grey sheet behind it.
  const panel = (el) => {
    for (let n = 0; el && n < 6; n++) {
      const r = rectOf(el), full = r.w > innerWidth * 0.92 && r.h > innerHeight * 0.92; if (!full) return r.w > 60 && r.h > 30 ? el : null;
      const kids = [...el.children].filter((k) => shown(k) && inView(rectOf(k)) && k.innerText?.trim()); if (!kids.length) return null; el = kids.sort((a, b) => { const x = rectOf(a), y = rectOf(b); return y.w * y.h - x.w * x.h; })[0];
    } return null;
  };
  const above = (el) => { const r = rectOf(el), x = Math.min(innerWidth - 2, Math.max(1, r.x + r.w / 2)), pts = [[x, r.y + Math.min(r.h / 2, innerHeight)], [x, r.y + 8], [r.x + 8, r.y + r.h / 2]]; return pts.some(([a, b]) => { if (a < 0 || b < 0 || a >= innerWidth || b >= innerHeight) return false; for (let t = document.elementFromPoint(a, b); t; t = up(t)) if (t === el) return true; return false; }); };
  S.popup = () => {
    S.top = null;
    const all = new Set(document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],[role=menu],[role=listbox],[popover]')); try { for (const e of document.querySelectorAll('[popover]:not(:popover-open)')) all.delete(e); } catch {}
    // Many apps make their dialogs out of plain boxes. One that floats and has just come up counts too.
    for (const t of S.touched) for (let e = t, n = 0; e && e !== document.body && n < 8; e = up(e), n++) { if (e.nodeType !== 1 || !e.isConnected) break; const c = getComputedStyle(e); if (c.position === 'fixed' || (c.position === 'absolute' && +c.zIndex >= 1)) { S.floats.add(e); break; } }
    for (const a of [0.3, 0.5, 0.7]) for (const b of [0.25, 0.45, 0.65]) for (let e = document.elementFromPoint(innerWidth * a, innerHeight * b); e && e !== document.body; e = up(e)) if (e.nodeType === 1 && getComputedStyle(e).position === 'fixed') { S.floats.add(e); break; }
    for (const e of S.floats) if (e.isConnected) all.add(e); else S.floats.delete(e);
    const found = []; for (const e of all) { if (!shown(e) || !e.innerText?.trim() || e.closest('nav,aside')) continue; const p = panel(e); if (!p || !shown(p)) continue; const r = rectOf(p), size = (r.w * r.h) / (innerWidth * innerHeight); if (size < 0.006 || size > 0.8 || !inView(r) || !above(p)) continue; if (S.floats.has(e) && (r.h < 70 || r.h > innerHeight * 0.94 || r.w > innerWidth * 0.94 || (r.y + r.h > innerHeight - 30 && r.h < 160))) continue; found.push([p, r]); }
    const top = found.filter(([p]) => !found.some(([q]) => q !== p && p.contains(q))).at(-1); if (!top) return null;
    const [p, r] = top; S.top = p; const x = Math.max(0, r.x), y = Math.max(0, r.y), head = p.querySelector('h1,h2,h3,h4,[role=heading]'); return { rect: [x, y, Math.min(innerWidth, r.x + r.w) - x, Math.min(innerHeight, r.y + r.h) - y].map(Math.round), name: squash(p.getAttribute('aria-label') || head?.innerText || '', 60), kind: p.closest('[role=menu],[role=listbox]') || p.querySelector(':scope > [role=menu], :scope > [role=listbox]') || listed(p, head) ? 'menu' : 'dialog' };
  };
  // A small panel that is nothing but things to click is a menu, whatever it is made of.
  const listed = (p, head) => { if (head || p.matches('[role=dialog],[role=alertdialog],dialog') || p.querySelector('input,textarea,select,[role=dialog]')) return false; const all = [...p.querySelectorAll('button,a,[role=button],li,[tabindex]')].filter((e) => shown(e) && e.innerText?.trim() && !e.querySelector('button,a,[role=button],li,[tabindex]')); if (all.length < 3) return false; const r = rectOf(p), said = all.reduce((n, e) => n + e.innerText.trim().length, 0); return r.w < innerWidth * 0.45 && said > p.innerText.trim().length * 0.7; };
  // Things of which one is chosen and the others are not are tabs: a strip, or a list at the side, each with a page of its
  // own behind it. Many apps make them out of plain buttons, so it is told by how they stand and by the one that differs.
  const CHOSEN = /(^|[-_ ])(is-)?(active|selected|current|chosen)([-_ ]|$)/i, chosen = (el) => el.getAttribute('aria-selected') === 'true' || (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') || el.getAttribute('aria-pressed') === 'true' || el.dataset?.state === 'active' || el.dataset?.active === 'true' || CHOSEN.test(el.getAttribute('class') || '') || (el.tagName === 'BUTTON' && CHOSEN.test(el.parentElement?.tagName === 'LI' ? el.parentElement.getAttribute('class') || '' : ''));
  const look1 = (el) => { const c = getComputedStyle(el); return [c.color, c.backgroundColor, c.fontWeight, c.borderBottomColor, c.borderLeftColor, c.boxShadow].join(); };
  const strips = (items, popup) => {
    const sets = new Map(); for (const x of items) { if (!x.ref || !x.name || x.name.length > 32 || !(x.role === 'tab' || x.role === 'button' || (x.role === 'link' && popup))) continue; const el = S.refs[x.ref - 1], box = el.closest('[role=tablist]') || (up(el)?.children.length > 1 ? up(el) : up(up(el) || el)); if (!box) continue; if (!sets.has(box)) sets.set(box, []); sets.get(box).push([x, el]); }
    for (const all of sets.values()) {
      const tabs = all.filter(([x]) => x.role === 'tab'), set = tabs.length ? tabs : all; if (set.length < 2 || set.length > 16) continue; let on = set.filter(([, el]) => chosen(el)), sure = tabs.length > 0;
      if (!tabs.length) {
        if (set.length < 3 || set.some(([x]) => /^(cancel|ok|save|apply|close|submit|yes|no|done)\b/i.test(x.name))) continue; const a = set[0][0].rect, line = (k) => set.every(([x]) => Math.abs(x.rect[k] - a[k]) < 6); if (!line(0) && !line(1)) continue;
        if (on.length !== 1 && set.length > 3) { const by = {}; for (const e of set) (by[look1(e[1])] ||= []).push(e); const odd = Object.values(by); if (odd.length === 2 && Math.min(odd[0].length, odd[1].length) === 1) on = odd[0].length === 1 ? odd[0] : odd[1]; }
      }
      if (on.length !== 1 && !sure) continue; const s = set.map(([x]) => x.name.replace(/\d+/g, '#')).sort().join('|'); let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
      for (const [x] of set) x.tab = h.toString(36); if (on.length === 1) { for (const [x] of set) delete x.current; on[0][0].current = true; }
    }
  };
  // What a person sees right now, in reading order. Everything that can be used has a number.
  S.look = (deep) => {
    // A deep look is for the index: it always starts from the top, so a page that was scrolled is still the same page.
    if (deep) { for (const e of [document.scrollingElement, ...S.slid]) if (e?.scrollTop) e.scrollTo({ top: 0, behavior: 'instant' }); S.slid.clear(); }
    const popup = S.popup(); S.refs = []; const items = []; let size = 0, below = 0;
    const seen = {}, put = (x) => { const k = `${x.role} ${x.name}`; seen[k] = (seen[k] || 0) + 1; if (seen[k] > 4 && k.length < 24) return; if (size < (deep ? 60000 : 9000)) { items.push(x); size += k.length + 6; } };
    const visit = (node, inside) => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { const t = squash(n.data, 160); if (!inside && t.length > 1) { const p = n.parentElement; if (p && shown(p) && inView(rectOf(p)) && reachable(p)) put({ role: /^H[1-6]$/.test(p.tagName) ? 'heading' : 'text', name: t, rect: round(tight(n, p)), g: build(p) }); } continue; }
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|OPTION|IFRAME)$/.test(n.tagName) || n.getAttribute('aria-hidden') === 'true') continue;
        const role = roleOf(n); let mine = inside;
        if (role && shown(n) && S.refs.length < (deep ? 700 : 220)) {
          const r = rectOf(n), view = inView(r), name = nameOf(n), base = () => ({ ref: S.refs.length, role, name, rect: round(r), g: build(n), at: place(n), ...(n.tagName === 'A' && n.href ? { href: n.href } : {}), ...(n.type === 'submit' && n.form ? { submit: true } : {}), ...(n.type === 'password' ? { password: true } : {}), ...(opens(n) ? { opens: true } : {}) });
          if (!view) { if (r.y >= innerHeight - 4 && (!S.top || S.top.contains(n)) && ++below <= (deep ? 400 : 25)) { S.refs.push(n); put({ ...base(), off: true }); } mine = true; }
          // What its own list has scrolled away, and a button that is off and lets every click through, are there all the same.
          else if (!reachable(n)) { const c = clipped(n); if (c && (!S.top || S.top.contains(n)) && ++below <= (deep ? 400 : 25)) { S.refs.push(n); put({ ...base(), off: true }); mine = true; } else if (deep && n.disabled && getComputedStyle(n).pointerEvents === 'none' && (!S.top || S.top.contains(n))) { S.refs.push(n); put({ ...base(), disabled: true }); mine = true; } }
          else {
            S.refs.push(n); mine = role !== 'draggable' || !n.querySelector('button,a,input');
            const x = base(); if (/^(textbox|combobox|searchbox|spinbutton|slider|select)$/.test(role) && 'value' in n && n.type !== 'password') x.value = squash(n.tagName === 'SELECT' ? n.selectedOptions[0]?.text : n.value, 60);
            const sw = /^(checkbox|switch|menuitemcheckbox)$/.test(role) || n.hasAttribute('aria-pressed') ? (n.checked || n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-pressed') === 'true' || n.dataset?.state === 'checked' ? 'on' : 'off') : ''; if (sw) { x.sw = sw; if (!x.name) x.name = beside(n); }
            if (n.checked || n.getAttribute('aria-checked') === 'true') x.on = true; else if (n.getAttribute('aria-selected') === 'true' || n.getAttribute('aria-current')) x.current = true;
            if (n.disabled || n.getAttribute('aria-disabled') === 'true') x.disabled = true; if (n.tagName === 'SELECT') x.options = [...n.options].slice(0, 12).map((o) => squash(o.text, 30)); put(x);
          }
        } else if (n.tagName === 'IMG' && n.alt && shown(n) && inView(rectOf(n))) put({ role: 'image', name: squash(n.alt), rect: round(rectOf(n)) });
        else if (n.tagName === 'CANVAS' && shown(n) && inView(rectOf(n))) put({ role: 'canvas', name: 'drawing area', rect: round(rectOf(n)) });
        if (n.shadowRoot) visit(n.shadowRoot, mine);
        if (!/^(SELECT|TEXTAREA|svg)$/.test(n.tagName)) visit(n, mine);
      }
    };
    if (document.body) visit(document.body, false);
    strips(items, popup); const d = document.scrollingElement || document.documentElement;
    return { url: location.pathname + location.search + location.hash, title: document.title, items, popup, more: d.scrollHeight - innerHeight - d.scrollTop > 40, size: [innerWidth, innerHeight] };
  };
  // Says of itself that it opens a menu, a list or a part of the page.
  const opens = (n) => { const h = n.getAttribute('aria-haspopup'); return (!!h && h !== 'false') || n.tagName === 'SUMMARY' || n.hasAttribute('popovertarget') || (n.hasAttribute('aria-expanded') && !/^(textbox|combobox|searchbox)$/.test(roleOf(n))); };
  // In the window, but scrolled out of sight inside a list or a panel of its own.
  const clipped = (n) => { const r = rectOf(n), x = r.x + r.w / 2, y = r.y + r.h / 2; for (let e = up(n); e && e !== document.body; e = up(e)) if (e.nodeType === 1 && e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { const b = rectOf(e); if (y < b.y || y > b.y + b.h || x < b.x || x > b.x + b.w) return true; } return false; };

  // ---------- Whether a screen has finished ----------
  // A page is there long before what is on it: grey bars where rows will be, a turning wheel, an empty panel, a dialog that
  // still slides in. This says what is not finished yet. usual: marks that are always there in this app and mean nothing.
  const WHEEL = /skeleton|shimmer|spinner|placeholder-(glow|wave)|(^|[^a-z])(is-?loading|loading|loader|preloader)([^a-z]|$)/i, WAIT = /^(loading|please wait|just a moment|one moment|hang on|fetching|searching|connecting|starting|opening|preparing)\b[^.!?]{0,40}(…|\.{2,3})?$/i, TURNS = /skel|shimmer|pulse|load|placeholder|spin|rotate|wave/i;
  S.rests = (usual = []) => {
    const marks = [], known = new Set(usual), seen = (el) => shown(el) && inView(rectOf(el)), mark = (kind, el) => { const k = `${kind} ${build(el)}`; if (!known.has(k) && !marks.some((m) => m[1] === k)) marks.push([kind, k]); }; if (!document.body) return { marks: [['load', 'load body']], pose: [], quiet: 0 };
    let n = 0; for (const el of document.body.querySelectorAll('[class],[aria-busy=true],[role=progressbar],progress,[data-loading=true]')) {
      if (++n > 6000) break; const c = el.getAttribute('class') || '', bar = (el.tagName === 'PROGRESS' && !el.hasAttribute('value')) || (el.getAttribute('role') === 'progressbar' && !el.hasAttribute('aria-valuenow'));
      if (!(bar || el.getAttribute('aria-busy') === 'true' || el.dataset?.loading === 'true' || (c.length < 400 && WHEEL.test(c)))) continue; const t = (el.innerText || '').trim(); if ((bar || t.length < 3 || WAIT.test(t) || el.getAttribute('aria-busy') === 'true') && seen(el) && !el.closest('[aria-hidden=true]:not([class*=skelet])')) mark('load', el);
    }
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); n = 0; while (w.nextNode() && ++n < 6000) { const t = w.currentNode.data.trim(); if (t.length > 5 && t.length < 60 && WAIT.test(t) && /…|\.\.$|^(loading|please|just|one)/i.test(t)) { const p = w.currentNode.parentElement; if (p && !/^(SCRIPT|STYLE|OPTION|BUTTON|A)$/.test(p.tagName) && seen(p)) mark('load', p); } }
    for (const a of document.getAnimations?.() || []) { const el = a.effect?.target; if (!el || el.nodeType !== 1 || a.playState !== 'running') continue; const t = a.effect.getComputedTiming(), left = t.endTime - (a.currentTime || 0); if (left < 20 || !seen(el)) continue; if (left < 3000) mark('move', el); else if (TURNS.test(a.animationName || '') && !(el.innerText || '').trim()) mark('turn', el); }
    if ([...document.images].some((i) => !i.complete && i.loading !== 'lazy' && i.src && seen(i))) marks.push(['image', 'image']); if (document.readyState !== 'complete') marks.push(['image', 'page']); if (document.fonts?.status === 'loading') marks.push(['font', 'font']);
    const top = S.popup(), [X, Y, W, H] = top?.rect || [0, 0, innerWidth, innerHeight], hit = []; for (const a of [0.1, 0.35, 0.6, 0.85]) for (const b of [0.2, 0.45, 0.7, 0.9]) { const el = document.elementFromPoint(X + W * a, Y + H * b); if (el) hit.push(el); }
    for (const el of new Set(hit)) { const r = rectOf(el); if (/^(BODY|HTML|CANVAS|IFRAME|IMG|VIDEO|svg|TEXTAREA|INPUT|OBJECT|EMBED)$/.test(el.tagName) || el.childElementCount || el.textContent.trim() || r.w * r.h < (top ? 0.25 * W * H : 0.15 * innerWidth * innerHeight) || r.w * r.h > innerWidth * innerHeight * 0.98 || getComputedStyle(el).backgroundImage !== 'none' || el.shadowRoot) continue; mark('hollow', el); }
    // Where things stand and how solid they are. The same twice in a row means that nothing slides or fades any more.
    const pose = []; for (const el of (S.top || document.body).querySelectorAll('h1,h2,h3,button,a,input,img,p,[role=tab],[role=menuitem]')) { if (pose.length > 90) break; const r = rectOf(el); if (r.w && inView(r)) pose.push(`${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)}`); }
    for (const el of hit.slice(0, 8)) { let o = 1; for (let e = el; e && e.nodeType === 1; e = up(e)) o *= +getComputedStyle(e).opacity; pose.push(`o${o.toFixed(2)}`); }
    return { marks, pose, quiet: S.quiet() };
  };
  S.at = (ref) => { const el = S.refs[ref - 1]; if (!el || !el.isConnected) return null; return { ...rectOf(el), name: nameOf(el), role: roleOf(el), type: el.type || '', disabled: !!el.disabled }; };
  S.bring = (ref, quick) => { const el = S.refs[ref - 1]; if (!el) return; const r = rectOf(el); if (r.y < 60 || r.y + Math.min(r.h, innerHeight * 0.6) > innerHeight - 40) { if (quick) for (let e = up(el); e; e = up(e)) S.slid.add(e); } else return; el.scrollIntoView({ behavior: quick ? 'instant' : 'smooth', block: 'center' }); };
  S.empty = (ref) => { const el = S.refs[ref - 1]; if (!el) return; el.focus(); if (el.select) el.select(); else if (el.isContentEditable) getSelection().selectAllChildren(el); };
  S.choose = (ref, text) => { const el = S.refs[ref - 1], o = el?.options && [...el.options].find((x) => x.text.trim().toLowerCase() === String(text).trim().toLowerCase() || x.value === text); if (!o) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, o.value); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; };
  S.fresh = () => { S.touched.clear(); };
  // Where the page changed, when that is one place and not everywhere.
  S.changed = () => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity, n = 0, all = false;
    for (const el of S.touched) { if (!el.isConnected || !shown(el)) continue; const r = rectOf(el); if (!inView(r)) continue; if (r.w * r.h > innerWidth * innerHeight * 0.6) { if (el !== document.body && el !== document.documentElement) all = true; continue; } n++; a = Math.min(a, Math.max(0, r.x)); b = Math.min(b, Math.max(0, r.y)); c = Math.max(c, Math.min(innerWidth, r.x + r.w)); d = Math.max(d, Math.min(innerHeight, r.y + r.h)); }
    return !all && n && c > a && d > b ? { x: a, y: b, w: c - a, h: d - b } : null;
  };
  S.quiet = () => performance.now() - S.last;
  // The app's own colours, for the backdrop: what its biggest and its most colourful surfaces are painted with.
  S.colors = () => {
    const big = {}, bold = {}, parse = (s) => { const m = s.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/); return m && (m[4] ?? 1) > 0.5 ? [+m[1], +m[2], +m[3]] : null; };
    for (const el of [...document.querySelectorAll('body, body *')].slice(0, 2500)) { const r = rectOf(el); if (!inView(r) || !shown(el)) continue; const c = parse(getComputedStyle(el).backgroundColor); if (!c) continue; const k = c.join(), sat = Math.max(...c) - Math.min(...c), area = Math.min(r.w, innerWidth) * Math.min(r.h, innerHeight); big[k] = (big[k] || 0) + area; if (sat > 60) bold[k] = (bold[k] || 0) + Math.sqrt(area) * sat; }
    const top = (o) => Object.entries(o).sort((x, y) => y[1] - x[1])[0]?.[0].split(',').map(Number) || null;
    return { ground: top(big), accent: top(bold) };
  };
})();
