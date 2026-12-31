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
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' ');
    return squash(by || el.getAttribute('aria-label') || (el.labels?.[0]?.textContent) || el.getAttribute('placeholder') || (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? (el.type === 'submit' ? el.value : el.name) : el.innerText) || el.title || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('svg title')?.textContent || '');
  };
  // A switch without a name of its own is called what the row it stands in says first.
  const beside = (el) => { for (let e = up(el), i = 0; e && i < 4; e = up(e), i++) { const t = (e.innerText || '').split('\n').map((x) => x.trim()).find((x) => x.length > 2); if (t) return e.querySelectorAll('input[type=checkbox],[role=switch],[role=checkbox]').length > 1 ? '' : squash(t, 60); } return ''; };
  // Things that repeat, such as the rows of a list, are built the same way. The mark says how something is built.
  const build = (el) => { const one = (x) => (x ? `${x.tagName}.${String(x.getAttribute('class') || '').split(/\s+/).filter((c) => !/active|select|current|open|hover|focus|\d/i.test(c)).slice(0, 4).join('.')}` : ''); let s = one(el), h = 5381; for (let i = 0, n = up(el); i < 3 && n; i++, n = up(n)) s += `<${one(n)}`; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const place = (el) => (el.closest('nav,[role=navigation],[role=tablist],[role=menubar],aside') ? 'nav' : el.closest('[role=dialog],dialog,[aria-modal=true]') ? 'dialog' : el.closest('[role=menu],[role=listbox]') ? 'menu' : el.closest('header,[role=banner],[role=toolbar]') ? 'top' : el.closest('footer') ? 'foot' : '');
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
    const [p, r] = top; S.top = p; const x = Math.max(0, r.x), y = Math.max(0, r.y), head = p.querySelector('h1,h2,h3,h4,[role=heading]'); return { rect: [x, y, Math.min(innerWidth, r.x + r.w) - x, Math.min(innerHeight, r.y + r.h) - y].map(Math.round), name: squash(p.getAttribute('aria-label') || head?.innerText || '', 60), kind: p.closest('[role=menu],[role=listbox]') ? 'menu' : 'dialog' };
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
          const r = rectOf(n), view = inView(r), name = nameOf(n), base = () => ({ ref: S.refs.length, role, name, rect: round(r), g: build(n), at: place(n), ...(n.tagName === 'A' && n.href ? { href: n.href } : {}), ...(n.type === 'submit' && n.form ? { submit: true } : {}), ...(n.type === 'password' ? { password: true } : {}) });
          if (!view) { if (r.y >= innerHeight - 4 && (!S.top || S.top.contains(n)) && ++below <= (deep ? 400 : 25)) { S.refs.push(n); put({ ...base(), off: true }); } mine = true; }
          else if (reachable(n)) {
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
    const d = document.scrollingElement || document.documentElement;
    return { url: location.pathname + location.search + location.hash, title: document.title, items, popup, more: d.scrollHeight - innerHeight - d.scrollTop > 40, size: [innerWidth, innerHeight] };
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
