// Markdown Planet: an installable PWA that registers itself as a handler for .md files,
// renders them, follows changes on disk and can edit and save them in place.
import { marked } from './vendor/marked.esm.js';
import DOMPurify from './vendor/purify.esm.js';
import hljs from './vendor/highlight.min.js';

const $ = (sel) => document.querySelector(sel);
const els = {
  docName: $('#doc-name'), docPath: $('#doc-path'), docDirty: $('#doc-dirty'), live: $('#live'),
  btnToc: $('#btn-toc'), btnBack: $('#btn-back'), btnTheme: $('#btn-theme'), btnMenu: $('#btn-menu'),
  sidebar: $('#sidebar'), toc: $('#toc'), meta: $('#doc-meta'),
  tabs: $('#tabs'), tabList: $('#tab-list'), tabNew: $('#tab-new'),
  locked: $('#locked'), lockedName: $('#locked-name'), lockedOpen: $('#locked-open'), lockedClose: $('#locked-close'),
  banner: $('#banner'), bannerText: $('#banner-text'), bannerActions: $('#banner-actions'), bannerClose: $('#banner-close'),
  welcome: $('#welcome'), wRecent: $('#w-recent'), wInstall: $('#w-install'), wHowto: $('#w-howto'), wHowtoMac: $('#w-howto-mac'),
  doc: $('#doc'), docTools: $('#doc-tools'), dtEdit: $('#dt-edit'), dtSave: $('#dt-save'), dtPrint: $('#dt-print'), paneSwitch: $('#pane-switch'), editor: $('#editor'), preview: $('#preview'), content: $('#content'),
  column: $('#column'), sideResizer: $('#sidebar-resizer'), colResizer: $('#column-resizer'),
  drop: $('#drop'), popover: $('#recent-pop'), toast: $('#toast'), fileInput: $('#file-input'),
  themeColor: $('#theme-color'), update: $('#update'), updateGo: $('#update-go'), updateClose: $('#update-close'),
  dialog: $('#dialog'), dialogTitle: $('#dialog-title'), dialogText: $('#dialog-text'), dialogActions: $('#dialog-actions'),
  install: $('#install-dialog'), installText: $('#install-text'), installSteps: $('#install-steps'), installNote: $('#install-note'),
  installGo: $('#install-go'), installLater: $('#install-later'),
};

const MD_EXT = /\.(md|markdown|mdown|mkd|mkdn|mdwn|txt)$/i;
const MD_TYPES = [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown', '.mdown', '.mkd', '.mkdn', '.mdwn'], 'text/plain': ['.txt'] } }];
// The open dialog also offers PDFs, which are converted to Markdown.
const OPEN_TYPES = [{ description: 'Markdown and PDF', accept: { ...MD_TYPES[0].accept, 'application/pdf': ['.pdf'] } }];
const isPdf = (f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
const isRelative = (url) => !!url && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url.trim());
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hasDoc = () => state.loaded;
// iPads also report "MacIntel"; they are told apart by their touch screen where it matters.
const IS_MAC = /mac/i.test(navigator.userAgentData?.platform || navigator.platform);

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  file: svg('<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  folder: svg('<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  edit: svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  save: svg('<path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>'),
  saveAs: svg('<path d="M13 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h5"/><path d="M13 3v4h4v4M15 18h6M18 15l3 3-3 3"/>'),
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  next: svg('<path d="M9 18l6-6-6-6"/>'),
  close: svg('<path d="M7 7l10 10M17 7L7 17"/>'),
  pdf: svg('<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4M12 10.5v6.5M9.5 14.5 12 17l2.5-2.5"/>'),
  auto: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>'),
  light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  dark: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  install: svg('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>'),
  share: svg('<path d="M12 3.5v11M8 7.5l4-4 4 4M8.5 10H6.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/>'),
};
const ALERTS = {
  note: ['Note', '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>'],
  tip: ['Tip', '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>'],
  important: ['Important', '<path d="M4 4.5h16v11H9.5L4 20z"/><path d="M12 7.5v4M12 13.5h.01"/>'],
  warning: ['Warning', '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17h.01"/>'],
  caution: ['Caution', '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path d="M12 7.5v5M12 15.5h.01"/>'],
};
const MISSING_IMG = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="96" viewBox="0 0 160 96">' +
  '<rect x=".5" y=".5" width="159" height="95" rx="8" fill="none" stroke="#8b949e" stroke-dasharray="4 4"/>' +
  '<g fill="none" stroke="#8b949e" stroke-width="2" stroke-linejoin="round"><rect x="62" y="30" width="36" height="28" rx="3"/>' +
  '<path d="M64 54l10-10 8 8 6-5 8 7"/></g><circle cx="88" cy="38" r="3" fill="#8b949e"/></svg>');

const newHist = () => ({ undo: [], redo: [], at: 0, kind: '' });

// Every open document lives in a tab. `state` is always the tab on screen
// (or NO_TAB when nothing is open), so the rest of the code reads and writes the active document.
let tabSeq = 0;
const newTab = (init = {}) => ({
  id: ++tabSeq,
  loaded: false,     // false until the file has been read: restored tabs are read when first shown
  handle: null,      // FileSystemFileHandle of the document, when we have one
  source: null,      // handle of the PDF the document was converted from: saving starts in its folder
  file: null,        // last File read from (or written to) disk
  name: '',
  text: '',          // current text (editor contents)
  savedText: '',     // text as it is on disk
  eol: '\n',
  dir: null,         // { handle, parts, granted }: a folder the user granted that contains the document
  history: [],       // handles to go back to after following a local link
  dirty: false,
  diskChanged: false,
  bannerDismissed: false,
  scroll: null,      // scroll positions to return to when the tab is shown again
  images: new Map(), // blob URLs of local images
  hist: newHist(),   // the editor's undo and redo steps
  ...init,
});
const NO_TAB = Object.freeze(newTab());
let tabs = [];
let state = NO_TAB;
const ui = { editing: false, saving: false, banner: null };

// ---------- Storage ----------
const idb = (() => {
  let dbp;
  const open = () => dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('markdown-planet', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    });
  };
  return {
    get: (key) => run('readonly', (s) => s.get(key)).catch(() => undefined),
    set: (key, value) => run('readwrite', (s) => s.put(value, key)).catch(() => {}),
  };
})();
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

// ---------- Small UI helpers ----------
let toastTimer;
function toast(msg, ms = 2400) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

// A modal question in place of confirm(). Resolves with the value of the button pressed, or 'cancel'.
// buttons: [{ label, value, primary, danger, focus }]; the first primary (or focus) button gets the focus.
function ask(title, text, buttons) {
  const d = els.dialog;
  if (d.open) return Promise.resolve('cancel');
  els.dialogTitle.textContent = title;
  els.dialogText.textContent = text;
  els.dialogActions.replaceChildren(...buttons.map(({ label, value, primary, danger }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (primary ? ' primary' : '') + (danger ? ' danger' : '');
    b.textContent = label;
    b.addEventListener('click', () => d.close(value));
    return b;
  }));
  d.returnValue = '';
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue || 'cancel'), { once: true });
    d.showModal();
    const i = Math.max(0, buttons.findIndex((b) => b.focus || b.primary));
    els.dialogActions.children[i].focus();
  });
}

// Before unsaved changes in the active tab would be lost: save them, drop them, or stop. Resolves true to go ahead.
async function settleUnsaved() {
  if (!state.dirty) return true;
  const choice = await ask(`Save changes to "${state.name}"?`, "Your changes will be lost if you don't save them.", [
    { label: 'Save', value: 'save', primary: true },
    { label: "Don't save", value: 'discard' },
    { label: 'Cancel', value: 'cancel' },
  ]);
  if (choice === 'save') return save();
  return choice === 'discard';
}

function errorText(err) {
  if (err?.name === 'NotFoundError') return 'File not found.';
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return 'Access was not granted.';
  return err?.message || String(err);
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const fmtWhen = (at) => new Date(at).toDateString() === new Date().toDateString() ? timeFmt.format(at) : dayFmt.format(at);

function showBanner(kind, text, actions, { warn = false } = {}) {
  ui.banner = kind;
  els.bannerText.textContent = text;
  els.bannerActions.replaceChildren(...actions.map(([label, fn, primary]) => {
    const b = document.createElement('button');
    b.className = 'btn small' + (primary ? ' primary' : '');
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }));
  els.banner.classList.toggle('warn', warn);
  els.banner.hidden = false;
}
function hideBanner(kind) {
  if (kind && ui.banner !== kind) return;
  els.banner.hidden = true;
  ui.banner = null;
}

// ---------- Reading ----------
async function readText(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  // Older Greek files are often Windows-1253 rather than UTF-8.
  if (text.includes('�')) {
    try {
      const alt = new TextDecoder('windows-1253').decode(buf);
      if (!alt.includes('�')) text = alt;
    } catch {}
  }
  return { text: text.replace(/\r\n?/g, '\n'), eol: /\r\n/.test(text) ? '\r\n' : '\n' };
}

function splitFrontMatter(text) {
  const m = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  return m ? { front: m[1], body: text.slice(m[0].length) } : { front: '', body: text };
}

// ---------- Rendering ----------
const PURIFY = { FORBID_TAGS: ['style', 'form'], SANITIZE_NAMED_PROPS: true };
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'IMG') return;
  const src = node.getAttribute('src');
  // Relative images live next to the .md file; we load them from the granted folder instead.
  if (src && isRelative(src)) {
    node.setAttribute('data-local-src', src);
    node.removeAttribute('src');
  }
  node.setAttribute('loading', 'lazy');
});

let renderSeq = 0;
function render() {
  const token = ++renderSeq;
  const { front, body } = splitFrontMatter(state.text);
  let html = DOMPurify.sanitize(marked.parse(body, { gfm: true, async: false }), PURIFY);
  if (front) {
    html = `<details class="frontmatter"><summary>Front matter</summary><pre><code class="language-yaml">${esc(front)}</code></pre></details>` + html;
  }
  const c = els.content;
  c.innerHTML = html;
  enhanceHeadings(c);
  enhanceCode(c);
  enhanceAlerts(c);
  enhanceLinks(c);
  buildToc(c);
  updateMeta();
  resolveImages(c, token);
  mermaidDone = renderMermaid(c, token);
  updateFolderBanner();
  if (ui.editing) setScrollRatio(els.preview, scrollRatio(els.editor));
}

function slugify(text, used) {
  const base = text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-') || 'section';
  let slug = base;
  for (let i = 1; used.has(slug); i++) slug = `${base}-${i}`;
  used.add(slug);
  return slug;
}

function enhanceHeadings(root) {
  const used = new Set();
  for (const h of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const title = h.textContent.trim();
    const slug = slugify(title, used);
    if (!h.id) h.id = `user-content-${slug}`;
    h.dataset.title = title;
    const a = document.createElement('a');
    a.className = 'anchor';
    a.href = `#${slug}`;
    a.textContent = '#';
    a.setAttribute('aria-hidden', 'true');
    h.prepend(a);
  }
}

function enhanceCode(root) {
  for (const code of root.querySelectorAll('pre > code')) {
    const pre = code.parentElement;
    const lang = /language-([\w+#.-]+)/.exec(code.className)?.[1]?.toLowerCase();
    if (lang === 'mermaid') {
      const block = document.createElement('div');
      block.className = 'mermaid-block';
      block.dataset.src = code.textContent;
      const key = `${diagramTheme()}\n${code.textContent}`;
      if (mermaidCache.has(key)) block.innerHTML = mermaidCache.get(key);
      else block.innerHTML = '<div class="mermaid-loading">Loading diagram…</div>';
      pre.replaceWith(block);
      continue;
    }
    if (lang && hljs.getLanguage(lang) && code.textContent.length < 200_000) {
      try {
        code.innerHTML = hljs.highlight(code.textContent, { language: lang, ignoreIllegals: true }).value;
      } catch {}
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-btn';
    btn.title = 'Copy';
    btn.innerHTML = ICONS.copy;
    pre.append(btn);
  }
}

function enhanceAlerts(root) {
  for (const bq of root.querySelectorAll('blockquote')) {
    const p = bq.firstElementChild;
    const first = p?.firstChild;
    if (p?.tagName !== 'P' || first?.nodeType !== Node.TEXT_NODE) continue;
    const m = /^\[!(note|tip|important|warning|caution)\][ \t]*\n?/i.exec(first.textContent);
    if (!m) continue;
    const kind = m[1].toLowerCase();
    first.textContent = first.textContent.slice(m[0].length);
    if (p.firstChild?.nodeName === 'BR') p.firstChild.remove();
    if (!p.textContent.trim() && !p.querySelector('img')) p.remove();
    const title = document.createElement('p');
    title.className = 'alert-title';
    title.innerHTML = svg(ALERTS[kind][1]);
    title.append(ALERTS[kind][0]);
    bq.prepend(title);
    bq.className = `alert alert-${kind}`;
  }
}

function enhanceLinks(root) {
  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (href.startsWith('#') || a.classList.contains('anchor')) continue;
    if (isRelative(href)) a.dataset.local = '1';
    else {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  }
}

// Local images: blob URLs from the granted folder, cached per tab.
function clearImageCache(tab = state) {
  for (const url of tab.images.values()) URL.revokeObjectURL(url);
  tab.images.clear();
}

async function resolveImages(root, token) {
  const doc = state;
  const pending = [];
  for (const img of root.querySelectorAll('img[data-local-src]')) {
    const key = resolvePath(img.dataset.localSrc)?.join('/');
    if (key && doc.images.has(key)) img.src = doc.images.get(key);
    else pending.push([img, key]);
  }
  for (const [img, key] of pending) {
    let url = null;
    if (key) {
      try {
        const fh = await getFileAt(key.split('/'), doc.dir.handle);
        const blobUrl = URL.createObjectURL(await fh.getFile());
        if (token !== renderSeq) return URL.revokeObjectURL(blobUrl);
        doc.images.set(key, url = blobUrl);
      } catch {}
    }
    if (token !== renderSeq) return;
    if (url) img.src = url;
    else {
      img.src = MISSING_IMG;
      img.classList.add('missing');
      img.title = img.dataset.localSrc;
    }
  }
}

let mermaidLoad = null;
let mermaidSeq = 0;
let mermaidDone = Promise.resolve();
const mermaidCache = new Map();
function loadMermaid() {
  return mermaidLoad ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/mermaid.min.js';
    s.onload = () => resolve(window.mermaid);
    s.onerror = () => { mermaidLoad = null; reject(new Error('Failed to load mermaid')); };
    document.head.append(s);
  });
}

async function renderMermaid(root, token) {
  const blocks = [...root.querySelectorAll('.mermaid-block')];
  if (!blocks.length) return;
  const theme = diagramTheme();
  const showError = (el, msg) => {
    const pre = document.createElement('pre');
    pre.className = 'mermaid-error';
    pre.textContent = `${msg}\n\n${el.dataset.src}`;
    el.replaceChildren(pre);
  };
  let mermaid;
  try {
    mermaid = await loadMermaid();
  } catch (err) {
    blocks.forEach((el) => showError(el, err.message));
    return;
  }
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: theme === 'dark' ? 'dark' : 'default' });
  for (const el of blocks) {
    if (token !== renderSeq) return;
    const key = `${theme}\n${el.dataset.src}`;
    if (!mermaidCache.has(key)) {
      const id = `mmd-${++mermaidSeq}`;
      try {
        mermaidCache.set(key, (await mermaid.render(id, el.dataset.src)).svg);
        if (mermaidCache.size > 60) mermaidCache.delete(mermaidCache.keys().next().value);
      } catch (err) {
        document.getElementById(id)?.remove();
        document.getElementById(`d${id}`)?.remove();
        if (token === renderSeq) showError(el, `Mermaid: ${err?.message ?? err}`);
        continue;
      }
    }
    if (token === renderSeq) el.innerHTML = mermaidCache.get(key);
  }
}

// ---------- Table of contents ----------
let tocHeadings = [];
let tocLinks = new Map();
function buildToc(root) {
  tocHeadings = [...root.querySelectorAll('h1, h2, h3, h4')];
  tocLinks = new Map();
  if (!tocHeadings.length) {
    els.toc.innerHTML = '<div class="muted">No headings</div>';
    return;
  }
  const min = Math.min(...tocHeadings.map((h) => +h.tagName[1]));
  els.toc.replaceChildren(...tocHeadings.map((h) => {
    const a = document.createElement('a');
    a.href = `#${h.id.replace(/^user-content-/, '')}`;
    a.textContent = h.dataset.title;
    a.className = `l${+h.tagName[1] - min}`;
    tocLinks.set(h, a);
    return a;
  }));
  updateSpy();
}

let spyRaf = 0;
const scheduleSpy = () => { spyRaf ||= requestAnimationFrame(updateSpy); };
function updateSpy() {
  spyRaf = 0;
  const scroller = ui.editing ? els.preview : document.scrollingElement;
  const atBottom = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
  // At the very bottom, the last heading that is on screen counts as current.
  const line = atBottom ? innerHeight - 40 : ui.editing ? els.preview.getBoundingClientRect().top + 40 : 100;
  let current = null;
  for (const h of tocHeadings) {
    if (h.getBoundingClientRect().top <= line) current = h;
    else break;
  }
  for (const [h, a] of tocLinks) {
    const on = h === current;
    if (a.classList.contains('active') !== on) {
      a.classList.toggle('active', on);
      if (on) a.scrollIntoView({ block: 'nearest' });
    }
  }
}

function scrollToId(id) {
  const target = document.getElementById(`user-content-${id}`) ?? document.getElementById(id);
  if (!target || !els.content.contains(target)) return false;
  target.scrollIntoView({ block: 'start', behavior: 'smooth' });
  return true;
}

// Only the text a reader reads: diagrams (whose SVG carries its own CSS) and front matter don't count.
const NOT_READ = '.mermaid-block, .frontmatter, svg, style, script';
function countWords(root) {
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.nodeType === Node.TEXT_NODE ? NodeFilter.FILTER_ACCEPT
      : n.matches(NOT_READ) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP,
  });
  while (walker.nextNode()) text += walker.currentNode.data;
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) ?? []).length;
}

function updateMeta() {
  const words = countWords(els.content);
  const mins = Math.max(1, Math.round(words / 220));
  const lines = [words ? `${words.toLocaleString('en-GB')} ${words === 1 ? 'word' : 'words'} · ~${mins} min read` : 'No text yet'];
  if (state.file) lines.push(`Modified: ${dateFmt.format(state.file.lastModified)}`);
  els.meta.replaceChildren(...lines.map((t) => Object.assign(document.createElement('div'), { textContent: t })));
}

function updateHeader() {
  els.docName.textContent = state.name;
  els.docPath.textContent = state.dir ? [state.dir.handle.name, ...state.dir.parts].join(' / ') : '';
  els.docPath.title = els.docPath.textContent;
  els.btnBack.hidden = !state.history.length;
  document.title = (state.dirty ? '● ' : '') + state.name;
}

function setDirty(dirty) {
  state.dirty = dirty;
  els.docDirty.hidden = !dirty;
  document.title = (dirty ? '● ' : '') + state.name;
  els.tabList.querySelector(`[data-id="${state.id}"]`)?.classList.toggle('unsaved', dirty);
}

// ---------- Folder access (relative images and links) ----------
async function locateDir(handle) {
  if (!handle) return null;
  let best = null;
  for (const dir of (await idb.get('dirs')) ?? []) {
    try {
      const path = await dir.resolve(handle);
      if (path && (!best || path.length < best.path.length)) best = { dir, path };
    } catch {}
  }
  if (!best) return null;
  let granted = false;
  try { granted = (await best.dir.queryPermission({ mode: 'read' })) === 'granted'; } catch {}
  return { handle: best.dir, parts: best.path.slice(0, -1), granted };
}

// A folder that was just granted may also hold the documents of other tabs.
async function refreshDirs(except) {
  for (const tab of tabs) {
    if (tab === except || !tab.loaded || tab.dir?.granted) continue;
    const dir = await locateDir(tab.handle);
    if (dir?.granted) {
      tab.dir = dir;
      clearImageCache(tab);
    }
  }
  renderTabs();
}

function folderGranted(doc) {
  clearImageCache(doc);
  if (doc === state) {
    updateHeader();
    render();
  }
  refreshDirs(doc);
}

async function pickFolder() {
  const doc = state;
  if (!doc.handle || !('showDirectoryPicker' in window)) return false;
  try {
    const dir = await window.showDirectoryPicker({ id: 'md-folder', mode: 'read', startIn: doc.handle });
    const path = await dir.resolve(doc.handle);
    if (!path) {
      toast('The folder you chose does not contain this file.');
      return false;
    }
    const rest = [];
    for (const d of (await idb.get('dirs')) ?? []) {
      try { if (!(await d.isSameEntry(dir))) rest.push(d); } catch {}
    }
    await idb.set('dirs', [dir, ...rest].slice(0, 30));
    doc.dir = { handle: dir, parts: path.slice(0, -1), granted: true };
    folderGranted(doc);
    return true;
  } catch (err) {
    if (err.name !== 'AbortError') toast(errorText(err));
    return false;
  }
}

async function grantDir() {
  const doc = state;
  try {
    doc.dir.granted = (await doc.dir.handle.requestPermission({ mode: 'read' })) === 'granted';
  } catch {
    doc.dir.granted = false;
  }
  if (doc.dir.granted) folderGranted(doc);
  return doc.dir.granted;
}

function updateFolderBanner() {
  if (ui.banner === 'conflict') return;
  const needsFolder = state.handle && !state.bannerDismissed && 'showDirectoryPicker' in window &&
    !state.dir?.granted && els.content.querySelector('img[data-local-src]');
  if (!needsFolder) return hideBanner('folder');
  if (state.dir) {
    showBanner('folder', `To show the images, the app needs access to the folder "${state.dir.handle.name}".`,
      [['Allow', grantDir, true]]);
  } else {
    showBanner('folder', 'This document has images from local files. To show them, grant access to its folder (or a parent folder).',
      [['Choose folder', pickFolder, true]]);
  }
}

function resolvePath(rel) {
  if (!state.dir?.granted) return null;
  let path = rel.split(/[?#]/)[0];
  try { path = decodeURIComponent(path); } catch {}
  const parts = path.startsWith('/') ? [] : [...state.dir.parts];
  for (const seg of path.split(/[\\/]+/)) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.length ? parts : null;
}

async function getFileAt(parts, root = state.dir.handle) {
  let dir = root;
  for (const seg of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(seg);
  const last = parts.at(-1);
  try {
    return await dir.getFileHandle(last);
  } catch (err) {
    // A link to a folder opens its README.
    const sub = await dir.getDirectoryHandle(last).catch(() => null);
    if (sub) {
      for (const name of ['README.md', 'readme.md', 'index.md']) {
        try { return await sub.getFileHandle(name); } catch {}
      }
    }
    throw err;
  }
}

async function openLocalLink(href, { inNewTab = false } = {}) {
  if (!state.handle) return toast('Local links only work for files opened from disk.');
  if (!state.dir) {
    toast('Choose the document\'s folder to follow local links.');
    if (!(await pickFolder())) return;
  } else if (!state.dir.granted && !(await grantDir())) return;
  const hash = href.includes('#') ? href.slice(href.indexOf('#') + 1) : '';
  const parts = resolvePath(href);
  if (!parts) return toast('The link points outside the folder.');
  let fh;
  try { fh = await getFileAt(parts); } catch { return toast(`Not found: ${parts.join('/')}`); }
  if (MD_EXT.test(fh.name)) {
    if ((await (inNewTab ? openHandles([fh]) : navigate(fh, 'push'))) && hash) {
      try { scrollToId(decodeURIComponent(hash)); } catch {}
    }
    return;
  }
  // Other files open in a new window; anything that could run script is shown as plain text.
  const file = await fh.getFile();
  const type = /^(image\/(png|jpeg|gif|webp|avif|bmp)|application\/pdf|video\/|audio\/|text\/plain)/.test(file.type) ? file.type : 'text/plain';
  const url = URL.createObjectURL(new Blob([file], { type }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------- Opening documents ----------
async function ensurePermission(handle, mode = 'read') {
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission({ mode })) === 'granted') return true;
  return (await handle.requestPermission({ mode })) === 'granted';
}

const sameEntry = async (a, b) => { try { return await a.isSameEntry(b); } catch { return false; } };

// Fills a tab with the contents of a file. Everything is read first, so the tab changes in one step.
async function readInto(tab, handle, file) {
  const { text, eol } = await readText(file);
  const dir = await locateDir(handle);
  Object.assign(tab, {
    handle, file, name: file.name, text, savedText: text, eol, dir,
    dirty: false, diskChanged: false, bannerDismissed: false, scroll: null, loaded: true, hist: newHist(),
  });
}

// Reads a tab that only has a handle so far. Returns 'ok', 'locked' (no permission) or 'gone'.
async function loadTab(tab, prompt) {
  const mode = { mode: 'read' };
  try {
    let perm = tab.handle.queryPermission ? await tab.handle.queryPermission(mode) : 'granted';
    if (perm !== 'granted' && prompt) perm = await tab.handle.requestPermission(mode);
    if (perm !== 'granted') return 'locked';
    await readInto(tab, tab.handle, await tab.handle.getFile());
    remember(tab.handle);
    return 'ok';
  } catch (err) {
    return err.name === 'NotFoundError' ? 'gone' : 'locked';
  }
}

function stashView() {
  clearTimeout(previewTimer);
  if (!state.loaded || els.doc.hidden) return;
  const { selectionStart, selectionEnd, scrollTop } = els.editor;
  state.scroll = { y: scrollY, editor: scrollTop, preview: els.preview.scrollTop, sel: [selectionStart, selectionEnd] };
}

// Shows the active tab's document.
function present() {
  hideBanner();
  els.editor.value = state.text;
  document.body.classList.remove('empty');
  els.welcome.hidden = true;
  els.locked.hidden = true;
  els.doc.hidden = false;
  els.live.hidden = !state.handle;
  els.live.classList.remove('missing');
  setDirty(state.dirty);
  updateHeader();
  renderTabs();
  render();
  const { y = 0, editor = 0, preview = 0, sel = [0, 0] } = state.scroll ?? {};
  window.scrollTo(0, y);
  els.editor.setSelectionRange(...sel);
  snap = editorState();
  state.hist.at = 0;
  els.editor.scrollTop = editor;
  els.preview.scrollTop = preview;
  if (state.diskChanged && state.dirty) showConflictBanner();
  else checkForChanges();
}

// The active tab has nothing to show yet: it is being read, or it needs permission first.
function showPlaceholder(locked) {
  hideBanner();
  document.body.classList.add('empty');
  els.doc.hidden = true;
  els.welcome.hidden = true;
  els.locked.hidden = !locked;
  els.lockedName.textContent = state.name;
  els.docName.textContent = state.name;
  els.docPath.textContent = '';
  els.docDirty.hidden = true;
  els.btnBack.hidden = true;
  document.title = state.name;
  renderTabs();
}

function showEmpty() {
  setEditing(false);
  state = NO_TAB;
  hideBanner();
  document.body.classList.add('empty');
  els.doc.hidden = true;
  els.locked.hidden = true;
  els.docName.textContent = document.title = 'Markdown Planet';
  els.docPath.textContent = '';
  els.docDirty.hidden = true;
  els.btnBack.hidden = true;
  renderTabs();
  showWelcome();
}

// prompt: whether the browser may ask for permission (it only can right after a click or key press)
async function activate(tab, { prompt = true } = {}) {
  if (!tabs.includes(tab)) return false;
  if (tab !== state) {
    stashView();
    state = tab;
  }
  if (!tab.loaded) {
    showPlaceholder(false);
    const result = await loadTab(tab, prompt);
    if (result === 'gone') {
      toast(`The file "${tab.name}" was not found.`);
      await forget(tab.handle);
      closeTab(tab, { force: true });
      return false;
    }
    if (state !== tab) return result === 'ok';
    if (result !== 'ok') {
      showPlaceholder(true);
      return false;
    }
  }
  present();
  saveSession();
  return true;
}

async function closeTab(tab, { force = false } = {}) {
  if (!tabs.includes(tab)) return;
  if (!force && tab.dirty) {
    // Show the tab first, so it is clear which changes the question is about.
    if (tab !== state) await activate(tab);
    if (!(await settleUnsaved())) return;
  }
  const i = tabs.indexOf(tab);
  if (i < 0) return;
  clearImageCache(tab);
  tabs.splice(i, 1);
  if (tab !== state) renderTabs();
  else if (tabs.length) activate(tabs[i] ?? tabs[i - 1]);
  else showEmpty();
  saveSession();
}

function stepTab(delta) {
  if (tabs.length > 1) activate(tabs[(tabs.indexOf(state) + delta + tabs.length) % tabs.length]);
}

function addTab(init) {
  const tab = newTab(init);
  tabs.push(tab);
  return tab;
}

function renderTabs() {
  document.documentElement.classList.toggle('has-tabs', tabs.length > 0);
  els.tabs.hidden = !tabs.length;
  els.tabList.replaceChildren(...tabs.map((t) => {
    const el = document.createElement('div');
    el.className = 'tab' + (t.dirty ? ' unsaved' : '');
    el.dataset.id = t.id;
    el.setAttribute('role', 'tab');
    el.setAttribute('aria-selected', String(t === state));
    el.tabIndex = 0;
    el.title = t.dir ? [t.dir.handle.name, ...t.dir.parts, t.name].join(' / ') : t.name;
    el.innerHTML = '<span class="tab-name"></span><i class="tab-dot"></i>' +
      `<button type="button" class="tab-close" tabindex="-1" aria-label="Close tab" title="Close tab (${shortcut('Alt+W')})">${ICONS.close}</button>`;
    el.querySelector('.tab-name').textContent = t.name;
    return el;
  }));
  els.tabList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// A PDF opens as a new, unsaved Markdown document; the PDF itself is never written to.
async function importPdf(file, source = null) {
  toast(`Converting "${file.name}" to Markdown…`, 600_000);
  try {
    const { pdfToMarkdown } = await import('./pdf-import.js');
    const { markdown, pages, emptyPages } = await pdfToMarkdown(await file.arrayBuffer());
    if (!markdown.trim()) {
      toast(`"${file.name}" contains no text. If it is a scan, it needs OCR, which is not supported.`, 7000);
      return null;
    }
    const taken = new Set(tabs.map((t) => t.name));
    const base = file.name.replace(/\.pdf$/i, '');
    let name = `${base}.md`;
    for (let i = 2; taken.has(name); i++) name = `${base} ${i}.md`;
    const count = pages === 1 ? 'Converted 1 page' : `Converted ${pages} pages`;
    toast(emptyPages ? `${count}; ${emptyPages} without text (images or scans).` : `${count}. Save to keep the .md file.`, 5000);
    return addTab({ loaded: true, name, text: markdown, dirty: true, source });
  } catch (err) {
    const text = err?.name === 'PasswordException' ? 'it is password-protected' : err?.name === 'InvalidPDFException' ? 'it is not a valid PDF' : errorText(err);
    toast(`"${file.name}" was not converted: ${text.replace(/\.$/, '')}.`, 7000);
    return null;
  }
}

// Opens each file in its own tab; a file that is already open just gets its tab shown.
async function openHandles(handles) {
  let first = null;
  for (const handle of handles) {
    if (isPdf(handle)) {
      let converted = null;
      try { converted = await importPdf(await handle.getFile(), handle); } catch (err) { toast(errorText(err)); }
      first ??= converted;
      continue;
    }
    let tab = null;
    for (const t of tabs) {
      if (t.handle && (await sameEntry(t.handle, handle))) { tab = t; break; }
    }
    tab ??= addTab({ handle, name: handle.name });
    first ??= tab;
  }
  if (!first) return false;
  renderTabs();
  return activate(first);
}

// Files we only have the contents of (no handle): they can be viewed, but not followed or saved in place.
async function openFiles(files) {
  let first = null;
  for (const file of files) {
    if (isPdf(file)) {
      const converted = await importPdf(file);
      first ??= converted;
      continue;
    }
    const tab = newTab();
    try { await readInto(tab, null, file); } catch (err) { toast(errorText(err)); continue; }
    tabs.push(tab);
    first ??= tab;
  }
  if (first) {
    renderTabs();
    await activate(first);
  }
}

// Replaces the document of the active tab: 'push' after following a link, 'pop' when going back.
async function navigate(handle, history) {
  if (!(await settleUnsaved())) return false;
  const tab = state;
  try {
    if (!(await ensurePermission(handle))) {
      toast('Read permission was not granted.');
      return false;
    }
    const file = await handle.getFile();
    if (history === 'push' && tab.handle) tab.history.push(tab.handle);
    else if (history === 'pop') tab.history.pop();
    clearImageCache(tab);
    await readInto(tab, handle, file);
    if (state === tab) present();
    remember(handle);
    saveSession();
    return true;
  } catch (err) {
    toast(errorText(err));
    return false;
  }
}

async function pickFile() {
  if (!('showOpenFilePicker' in window)) return els.fileInput.click();
  try {
    const handles = await window.showOpenFilePicker({ id: 'md-open', multiple: true, types: OPEN_TYPES, startIn: state.handle ?? 'documents' });
    await openHandles(handles);
  } catch (err) {
    if (err.name !== 'AbortError') toast(errorText(err));
  }
}

async function newDocument() {
  closePopover();
  // Untitled documents get distinct names, so their tabs can be told apart.
  const taken = new Set(tabs.map((t) => t.name));
  let name = 'Untitled.md';
  for (let i = 2; taken.has(name); i++) name = `Untitled ${i}.md`;
  await activate(addTab({ loaded: true, name }));
  setEditing(true);
  els.editor.focus();
}

async function openSample() {
  try {
    const text = (await (await fetch('sample.md')).text()).replace(/\r\n?/g, '\n');
    await activate(addTab({ loaded: true, name: 'sample.md', text, savedText: text }));
  } catch (err) {
    toast(errorText(err));
  }
}

async function goBack() {
  const prev = state.history.at(-1);
  if (prev) await navigate(prev, 'pop');
}

// ---------- Recent files & session restore ----------
async function getRecent() {
  return (await idb.get('recent')) ?? [];
}

async function remember(handle) {
  const rest = [];
  for (const r of await getRecent()) {
    try { if (!(await r.handle.isSameEntry(handle))) rest.push(r); } catch {}
  }
  await idb.set('recent', [{ handle, name: handle.name, at: Date.now() }, ...rest].slice(0, 12));
}

async function forget(handle) {
  const rest = [];
  for (const r of await getRecent()) {
    try { if (!(await r.handle.isSameEntry(handle))) rest.push(r); } catch {}
  }
  await idb.set('recent', rest);
}

function recentItems(recent) {
  return recent.map((r) => {
    const li = document.createElement('li');
    li.append(recentButton(r));
    return li;
  });
}

function recentButton(r) {
  const b = document.createElement('button');
  b.className = 'recent-item';
  b.innerHTML = '<span class="name"></span><span class="when"></span>';
  b.querySelector('.name').textContent = r.name;
  b.querySelector('.when').textContent = fmtWhen(r.at);
  b.addEventListener('click', async () => {
    closePopover();
    await openHandles([r.handle]);
  });
  return b;
}

async function showWelcome() {
  els.welcome.hidden = false;
  const recent = await getRecent();
  els.wRecent.hidden = !recent.length;
  els.wRecent.querySelector('ul').replaceChildren(...recentItems(recent));
}

// Each window remembers its tabs. A reload restores that window's own tabs;
// a fresh start restores the tabs of the window that was used last.
const sessionId = (() => {
  try {
    let id = sessionStorage.getItem('mdp-session');
    if (!id) sessionStorage.setItem('mdp-session', id = crypto.randomUUID());
    return id;
  } catch {
    return crypto.randomUUID();
  }
})();

let sessionSaved = Promise.resolve();
function saveSession() {
  sessionSaved = sessionSaved.then(async () => {
    const all = (await idb.get('sessions')) ?? {};
    const open = tabs.filter((t) => t.handle);
    all[sessionId] = { tabs: open.map((t) => ({ handle: t.handle, name: t.name })), active: open.indexOf(state), at: Date.now() };
    await idb.set('sessions', Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 20)));
  }).catch(() => {});
}

// Puts back the saved tabs and returns the one that was active, without showing it yet.
async function restoreSession() {
  const all = (await idb.get('sessions')) ?? {};
  const saved = all[sessionId] ?? Object.values(all).sort((a, b) => b.at - a.at)[0];
  // Sessions saved before tabs existed hold a single handle.
  const entries = saved?.tabs ?? (saved?.handle ? [{ handle: saved.handle, name: saved.handle.name }] : []);
  const restored = [];
  let active = null;
  for (const [i, { handle, name }] of entries.entries()) {
    try {
      // Files that are gone are left out. Without permission we cannot tell yet; the tab finds out when it is shown.
      if ((await handle.queryPermission({ mode: 'read' })) === 'granted') await handle.getFile();
    } catch (err) {
      if (err.name === 'NotFoundError') continue;
    }
    const tab = newTab({ handle, name });
    restored.push(tab);
    if (i === saved.active) active = tab;
  }
  if (!restored.length || tabs.length) return null;
  tabs = restored;
  return active ?? restored[0];
}

// ---------- Popover (main menu, new tab menu) ----------
let popoverAnchor = null;
// Shortcuts are written "Ctrl+Shift+S"; a Mac shows them as "⇧⌘S".
function shortcut(keys) {
  if (!IS_MAC) return keys;
  const parts = keys.split('+');
  const key = parts.pop();
  const symbols = { Alt: '⌥', Shift: '⇧', Ctrl: '⌘' };
  return Object.keys(symbols).filter((m) => parts.includes(m)).map((m) => symbols[m]).join('') + key;
}
function menuItem([label, icon, fn, keys]) {
  const b = document.createElement('button');
  b.className = 'recent-item';
  b.setAttribute('role', 'menuitem');
  b.innerHTML = `<span class="name with-icon">${icon}<span></span></span>`;
  b.querySelector('.name span').textContent = label;
  if (keys) b.append(Object.assign(document.createElement('span'), { className: 'keys', textContent: shortcut(keys) }));
  b.addEventListener('click', fn);
  return b;
}
const MENU_NEW = ['New file', ICONS.plus, () => newDocument(), 'Alt+N'];
const MENU_OPEN = ['Open file…', ICONS.folder, () => { closePopover(); pickFile(); }, 'Ctrl+O'];

// Shows the popover under a button, aligned to whichever side of the window the button is on.
function openPopover(anchor, nodes, width) {
  if (popoverAnchor && popoverAnchor !== anchor) popoverAnchor.setAttribute('aria-expanded', 'false');
  els.popover.replaceChildren(...nodes);
  const r = anchor.getBoundingClientRect();
  const w = Math.min(width, innerWidth - 16);
  const onRight = r.left + r.width / 2 > innerWidth / 2;
  els.popover.style.top = `${r.bottom + 6}px`;
  els.popover.style.width = `${w}px`;
  els.popover.style.right = onRight ? `${Math.max(8, innerWidth - r.right)}px` : 'auto';
  els.popover.style.left = onRight ? 'auto' : `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  els.popover.hidden = false;
  popoverAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
}

// The ⋮ menu holds every action, so the top bar keeps only the theme and the GitHub link.
function mainMenuItems() {
  const run = (fn) => () => { closePopover(); fn(); };
  const recent = menuItem(['Recent files', ICONS.clock, showRecentMenu]);
  recent.setAttribute('aria-haspopup', 'menu');
  recent.insertAdjacentHTML('beforeend', ICONS.next);
  const items = [menuItem(MENU_NEW), menuItem(MENU_OPEN), recent];
  if (hasDoc()) items.push(
    document.createElement('hr'),
    menuItem(ui.editing
      ? ['Done editing', ICONS.check, run(() => setEditing(false)), 'Ctrl+E']
      : ['Edit', ICONS.edit, run(() => setEditing(true)), 'Ctrl+E']),
    menuItem(['Save', ICONS.save, run(() => save()), 'Ctrl+S']),
    menuItem(['Save as…', ICONS.saveAs, run(() => save({ as: true })), 'Ctrl+Shift+S']),
    menuItem(['Export to PDF / Print', ICONS.pdf, run(exportPdf), 'Ctrl+P']),
  );
  if (canInstall()) items.push(document.createElement('hr'), menuItem(['Install app', ICONS.install, run(installApp)]));
  return items;
}

function showMainMenu() {
  openPopover(els.btnMenu, mainMenuItems(), 270);
  els.popover.querySelector('button').focus();
}

function toggleMainMenu() {
  if (popoverAnchor === els.btnMenu) return closePopover();
  showMainMenu();
}

// Recent files open inside the menu, with a way back to it.
async function showRecentMenu() {
  const recent = await getRecent();
  if (popoverAnchor !== els.btnMenu) return; // closed while the list was loading
  const back = menuItem(['Recent files', ICONS.back, showMainMenu]);
  back.classList.add('menu-back');
  const list = recent.length ? Object.assign(document.createElement('ul'), { role: 'none' })
    : Object.assign(document.createElement('div'), { className: 'empty-note', textContent: 'No recent files.' });
  if (recent.length) list.append(...recentItems(recent));
  openPopover(els.btnMenu, [back, document.createElement('hr'), list], 320);
  (list.querySelector('button') ?? back).focus();
}

function toggleNewTabMenu() {
  if (popoverAnchor === els.tabNew) return closePopover();
  openPopover(els.tabNew, [menuItem(MENU_NEW), menuItem(MENU_OPEN)], 230);
  els.popover.querySelector('button').focus();
}

function closePopover() {
  popoverAnchor?.setAttribute('aria-expanded', 'false');
  els.popover.hidden = true;
  popoverAnchor = null;
}

// Arrow keys move between the items of an open menu.
els.popover.addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = [...els.popover.querySelectorAll('button')];
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement);
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
  items[(next + items.length) % items.length].focus();
});

// ---------- Live reload ----------
function showConflictBanner() {
  showBanner('conflict', 'The file was changed on disk by another app while you have unsaved changes.', [
    ['Load from disk', () => { hideBanner(); checkForChanges(true); }],
    ['Keep mine', () => hideBanner()],
  ], { warn: true });
}

// Only the tab on screen is watched; the others catch up when they are shown.
let checking = false;
async function checkForChanges(force = false) {
  const doc = state;
  if (!doc.loaded || !doc.handle || checking || ui.saving || document.hidden) return;
  checking = true;
  try {
    const f = await doc.handle.getFile();
    if (doc !== state) return;
    els.live.classList.remove('missing');
    els.live.title = 'The view updates automatically when the file changes on disk';
    const changed = f.lastModified !== doc.file?.lastModified || f.size !== doc.file?.size;
    if (!changed && !force) return;
    if (doc.dirty && !force) {
      doc.file = f;
      doc.diskChanged = true;
      showConflictBanner();
      return;
    }
    const { text, eol } = await readText(f);
    if (doc !== state) return;
    doc.file = f;
    doc.eol = eol;
    doc.diskChanged = false;
    hideBanner('conflict');
    if (text !== doc.text || force) {
      if (text !== doc.text) pushUndo(doc, editorState()); // so a reload from disk can be undone
      doc.text = doc.savedText = text;
      setEditorText(text);
      setDirty(false);
      if (force) clearImageCache();
      render();
      pulseLive();
    } else updateMeta();
    if (force) toast('Reloaded from disk');
  } catch {
    if (doc !== state) return;
    els.live.classList.add('missing');
    els.live.title = 'File not found on disk';
  } finally {
    checking = false;
  }
}

function pulseLive() {
  els.live.classList.remove('pulse');
  void els.live.offsetWidth;
  els.live.classList.add('pulse');
}

async function reloadFromDisk() {
  if (state.dirty) {
    const choice = await ask(`Reload "${state.name}" from disk?`, 'Your unsaved changes will be lost.', [
      { label: 'Discard and reload', value: 'reload', danger: true },
      { label: 'Cancel', value: 'cancel', focus: true },
    ]);
    if (choice !== 'reload') return;
  }
  await checkForChanges(true);
}

// ---------- Editing ----------
let tocWasOpen = null;
function setEditing(on) {
  if (on === ui.editing || (on && !hasDoc())) return;
  const body = document.body;
  const fromRatio = scrollRatio(ui.editing ? els.preview : document.scrollingElement);
  ui.editing = on;
  body.classList.toggle('editing', on);
  setPane('editor');
  // Give the editor room: hide the outline while editing, restore it afterwards.
  if (on) {
    tocWasOpen = !body.classList.contains('toc-closed');
    body.classList.add('toc-closed');
    setEditorText(state.text);
    els.editor.focus({ preventScroll: true });
    setScrollRatio(els.editor, fromRatio);
    setScrollRatio(els.preview, fromRatio);
  } else {
    body.classList.toggle('toc-closed', tocWasOpen === false || lsGet('mdp-toc') === 'closed');
    setScrollRatio(document.scrollingElement, fromRatio);
  }
  syncTocButton();
  syncDocTools();
  updateSpy();
}

// The small toolbar that appears over the document: its first button follows the edit state.
function syncDocTools() {
  const label = ui.editing ? 'Done editing' : 'Edit';
  els.dtEdit.innerHTML = ui.editing ? ICONS.check : ICONS.edit;
  els.dtEdit.title = `${label} (${shortcut('Ctrl+E')})`;
  els.dtEdit.setAttribute('aria-label', label);
  els.dtEdit.setAttribute('aria-pressed', String(ui.editing));
}

const scrollRatio = (el) => el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
const setScrollRatio = (el, r) => { el.scrollTop = r * (el.scrollHeight - el.clientHeight); };

// On narrow screens the editor and the preview take turns, switched at the top of the document.
function setPane(pane) {
  const body = document.body;
  const preview = pane === 'preview';
  if (body.classList.contains('show-preview') === preview) return;
  const from = scrollRatio(preview ? els.editor : els.preview);
  body.classList.toggle('show-preview', preview);
  for (const b of els.paneSwitch.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.pane === pane));
  if (!ui.editing) return;
  if (preview) {
    clearTimeout(previewTimer);
    render();
    setScrollRatio(els.preview, from);
  } else {
    setScrollRatio(els.editor, from);
  }
}

function setEditorText(text) {
  const ed = els.editor;
  if (ed.value !== text) {
    const { selectionStart: s, selectionEnd: e, scrollTop } = ed;
    ed.value = text;
    ed.setSelectionRange(Math.min(s, text.length), Math.min(e, text.length));
    ed.scrollTop = scrollTop;
  }
  snap = editorState();
}

let previewTimer;
function editorChanged() {
  state.text = els.editor.value;
  snap = editorState();
  setDirty(state.text !== state.savedText);
  clearTimeout(previewTimer);
  previewTimer = setTimeout(render, Math.min(400, 60 + state.text.length / 800));
}

// Undo history. The browser keeps one undo stack for the whole page, so each tab keeps
// its own: snapshots of the text and selection, one per burst of typing.
const TYPING = new Set(['insertText', 'insertCompositionText', 'deleteContentBackward', 'deleteContentForward']);
const editorState = () => ({ text: els.editor.value, s: els.editor.selectionStart, e: els.editor.selectionEnd });
let snap = { text: '', s: 0, e: 0 }; // the editor as it was before the next change

function pushUndo(doc, entry) {
  const { undo } = doc.hist;
  undo.push(entry);
  while (undo.length > (entry.text.length > 200_000 ? 40 : 300)) undo.shift();
  doc.hist.redo = [];
}

function stepHistory(redo) {
  const h = state.hist;
  const [from, to] = redo ? [h.redo, h.undo] : [h.undo, h.redo];
  if (!from.length) return;
  const entry = from.pop();
  to.push(editorState());
  h.at = 0;
  const ed = els.editor;
  ed.value = entry.text;
  ed.setSelectionRange(entry.s, entry.e);
  revealCaret();
  editorChanged();
}

// Scrolls the editor to its caret, which is measured with a hidden copy of the text before it.
function revealCaret() {
  const ed = els.editor;
  const cs = getComputedStyle(ed);
  const copy = document.createElement('div');
  copy.style.cssText = `position:absolute;top:0;left:0;visibility:hidden;box-sizing:border-box;width:${ed.clientWidth}px;` +
    `padding:0 ${cs.paddingRight} 0 ${cs.paddingLeft};font:${cs.font};font-variant-ligatures:none;tab-size:${cs.tabSize};` +
    'white-space:pre-wrap;overflow-wrap:break-word';
  copy.textContent = `${ed.value.slice(0, ed.selectionStart)}\u200b`;
  document.body.append(copy);
  const bottom = copy.offsetHeight + parseFloat(cs.paddingTop);
  copy.remove();
  const line = parseFloat(cs.lineHeight) || 24;
  if (bottom - line < ed.scrollTop || bottom + line > ed.scrollTop + ed.clientHeight) ed.scrollTop = Math.max(0, bottom - ed.clientHeight / 2);
}

els.editor.addEventListener('beforeinput', (e) => {
  if (e.inputType !== 'historyUndo' && e.inputType !== 'historyRedo') {
    // The caret may have moved since the last selectionchange event.
    if (els.editor.value === snap.text) snap = editorState();
    return;
  }
  e.preventDefault();
  stepHistory(e.inputType === 'historyRedo');
});
els.editor.addEventListener('input', (e) => {
  const h = state.hist;
  const kind = e.inputType ?? '';
  const now = Date.now();
  // Typing that continues within a moment extends the current step; anything else starts a new one.
  if (TYPING.has(kind) && kind === h.kind && now - h.at < 800 && h.undo.length) h.redo = [];
  else pushUndo(state, snap);
  h.kind = kind;
  h.at = now;
  editorChanged();
});
document.addEventListener('selectionchange', () => {
  const ed = els.editor;
  if (document.activeElement !== ed || ed.value !== snap.text) return;
  if (ed.selectionStart === snap.s && ed.selectionEnd === snap.e) return;
  snap.s = ed.selectionStart;
  snap.e = ed.selectionEnd;
  state.hist.at = 0; // moving the caret ends the current step
});
els.editor.addEventListener('scroll', () => setScrollRatio(els.preview, scrollRatio(els.editor)), { passive: true });

// Inserts through execCommand so the browser's undo (Ctrl+Z) keeps working.
function insert(text, from, to) {
  const ed = els.editor;
  if (from !== undefined) ed.setSelectionRange(from, to);
  state.hist.at = 0;
  const ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
  if (!ok) {
    ed.setRangeText(text, ed.selectionStart, ed.selectionEnd, 'end');
    ed.dispatchEvent(new Event('input'));
  }
  state.hist.at = 0;
}

const LIST_ITEM = /^(\s*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?/;

function indentLines(outdent) {
  const ed = els.editor;
  const v = ed.value;
  const { selectionStart: s, selectionEnd: e } = ed;
  const start = v.lastIndexOf('\n', s - 1) + 1;
  let end = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e);
  if (end === -1) end = v.length;
  const block = v.slice(start, end);
  if (s === e && !outdent && !LIST_ITEM.test(block)) return insert('  ');
  const next = block.split('\n').map((l) => outdent ? l.replace(/^( {1,2}|\t)/, '') : `  ${l}`).join('\n');
  if (next === block) return;
  insert(next, start, end);
  if (s === e) {
    const caret = Math.max(start, s + next.length - block.length);
    ed.setSelectionRange(caret, caret);
  } else ed.setSelectionRange(start, start + next.length);
}

function continueList() {
  const ed = els.editor;
  const s = ed.selectionStart;
  if (s !== ed.selectionEnd) return false;
  const start = ed.value.lastIndexOf('\n', s - 1) + 1;
  const line = ed.value.slice(start, s);
  const m = LIST_ITEM.exec(line);
  if (!m) return false;
  const lineEnd = ed.value.indexOf('\n', s);
  const rest = ed.value.slice(s, lineEnd === -1 ? undefined : lineEnd);
  if (line === m[0] && !rest.trim()) {
    insert('', start, s); // Enter on an empty item ends the list
    return true;
  }
  const marker = m[3] ? `${+m[3] + 1}${m[4]}` : m[2];
  insert(`\n${m[1]}${marker}${m[5]}${m[6] ? '[ ] ' : ''}`);
  return true;
}

function wrapSelection(mark) {
  const ed = els.editor;
  const { selectionStart: s, selectionEnd: e, value } = ed;
  const sel = value.slice(s, e);
  if (sel.length >= 2 * mark.length && sel.startsWith(mark) && sel.endsWith(mark)) {
    insert(sel.slice(mark.length, -mark.length));
    ed.setSelectionRange(s, e - 2 * mark.length);
  } else {
    insert(mark + sel + mark);
    ed.setSelectionRange(s + mark.length, e + mark.length);
  }
}

els.editor.addEventListener('keydown', (e) => {
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (mod && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    e.preventDefault();
    stepHistory(e.code === 'KeyY' || e.shiftKey);
  } else if (e.key === 'Tab' && !mod && !e.altKey) {
    e.preventDefault();
    indentLines(e.shiftKey);
  } else if (e.key === 'Enter' && !mod && !e.shiftKey && !e.altKey && !e.isComposing) {
    if (continueList()) e.preventDefault();
  } else if (mod && !e.shiftKey && (e.code === 'KeyB' || e.code === 'KeyI')) {
    e.preventDefault();
    e.stopPropagation();
    wrapSelection(e.code === 'KeyB' ? '**' : '*');
  }
});

async function save({ as = false } = {}) {
  const doc = state;
  if (!doc.loaded) return false;
  const text = doc.eol === '\r\n' ? doc.text.replace(/\n/g, '\r\n') : doc.text;
  const written = doc.text;
  let handle = as ? null : doc.handle;
  try {
    if (!handle) {
      if (!('showSaveFilePicker' in window)) return downloadText(text);
      handle = await window.showSaveFilePicker({ id: 'md-save', suggestedName: doc.name, startIn: doc.handle ?? doc.source ?? 'documents', types: MD_TYPES });
    }
    if (!(await ensurePermission(handle, 'readwrite'))) {
      toast('Write permission was not granted.');
      return false;
    }
    if (handle === doc.handle && doc.diskChanged && (await ask(`"${doc.name}" changed on disk`,
      'Another app changed this file after you opened it. Overwrite it with your version?', [
        { label: 'Overwrite', value: 'overwrite', danger: true },
        { label: 'Cancel', value: 'cancel', focus: true },
      ])) !== 'overwrite') return false;
    ui.saving = true;
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    const isNew = handle !== doc.handle;
    doc.handle = handle;
    doc.file = await handle.getFile();
    doc.name = doc.file.name;
    doc.savedText = written;
    doc.diskChanged = false;
    doc.dirty = doc.text !== written;
    if (isNew) {
      doc.history = [];
      remember(handle);
      doc.dir = await locateDir(handle);
      clearImageCache(doc);
    }
    saveSession();
    if (doc === state) {
      hideBanner('conflict');
      setDirty(doc.dirty);
      els.live.hidden = false;
      updateHeader();
      if (isNew) render();
      else updateMeta();
    }
    renderTabs();
    toast('Saved');
    return true;
  } catch (err) {
    if (err.name !== 'AbortError') toast(errorText(err));
    return false;
  } finally {
    ui.saving = false;
  }
}

function downloadText(text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  a.download = state.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  state.savedText = state.text;
  setDirty(false);
  return true;
}

// ---------- PDF export ----------
// Uses the browser's print engine ("Save as PDF"), which keeps text selectable,
// links clickable and diagrams as vectors.
let printState = null;
let lightDiagrams = false; // PDFs are always light, so diagrams are redrawn light for them

function preparePrint() {
  if (printState || !hasDoc()) return;
  printState = { title: document.title, closed: [] };
  // Chrome suggests the document title as the PDF file name.
  document.title = state.name.replace(/\.[^.]+$/, '') || state.name;
  for (const d of els.content.querySelectorAll('details:not([open]):not(.frontmatter)')) {
    d.open = true;
    printState.closed.push(d);
  }
  for (const img of els.content.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager';
}

function restoreAfterPrint() {
  if (!printState) return;
  document.title = printState.title;
  for (const d of printState.closed) d.open = false;
  printState = null;
  if (lightDiagrams) {
    lightDiagrams = false;
    render();
  }
}

async function exportPdf() {
  if (!hasDoc()) return;
  closePopover();
  if (effectiveTheme() === 'dark' && els.content.querySelector('.mermaid-block')) {
    lightDiagrams = true;
    render();
  }
  preparePrint();
  const images = [...els.content.querySelectorAll('img')].filter((img) => !img.complete);
  const ready = Promise.all([mermaidDone, ...images.map((img) => img.decode().catch(() => {}))]);
  await Promise.race([ready, new Promise((r) => setTimeout(r, 5000))]);
  window.print();
}

window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', restoreAfterPrint);

// ---------- Theme ----------
const THEMES = ['auto', 'light', 'dark'];
const THEME_LABELS = { auto: 'auto', light: 'light', dark: 'dark' };
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
let theme = THEMES.includes(lsGet('mdp-theme')) ? lsGet('mdp-theme') : 'auto';
const effectiveTheme = () => theme === 'auto' ? (darkMQ.matches ? 'dark' : 'light') : theme;
const diagramTheme = () => lightDiagrams ? 'light' : effectiveTheme();

function applyTheme() {
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;
  els.btnTheme.innerHTML = ICONS[theme];
  els.btnTheme.title = `Theme: ${THEME_LABELS[theme]}`;
  els.themeColor.content = effectiveTheme() === 'dark' ? '#12161c' : '#f8fafc';
}
function themeChanged() {
  applyTheme();
  if (els.content.querySelector('.mermaid-block')) render();
}
darkMQ.addEventListener('change', () => { if (theme === 'auto') themeChanged(); });

// ---------- Outline toggle ----------
const narrowMQ = matchMedia('(max-width: 860px)');
function toggleToc() {
  const body = document.body;
  if (narrowMQ.matches) body.classList.toggle('toc-open');
  else {
    const closed = body.classList.toggle('toc-closed');
    if (!ui.editing) lsSet('mdp-toc', closed ? 'closed' : 'open');
  }
  syncTocButton();
}
function syncTocButton() {
  const body = document.body;
  const visible = narrowMQ.matches ? body.classList.contains('toc-open') : !body.classList.contains('toc-closed');
  els.btnToc.setAttribute('aria-pressed', String(visible));
}
narrowMQ.addEventListener('change', syncTocButton);

// ---------- Resizing: sidebar width and text width ----------
const SIDEBAR_W = [180, 600];
const CONTENT_W = [420, 4000];
function setWidth(prop, key, width, [min, max]) {
  if (width == null) document.documentElement.style.removeProperty(prop);
  else document.documentElement.style.setProperty(prop, `${Math.round(Math.min(max, Math.max(min, width)))}px`);
  lsSet(key, width == null ? '' : String(Math.round(width)));
  scheduleSpy();
}
const setSidebarWidth = (w) => setWidth('--sidebar', 'mdp-sidebar-w', w, [SIDEBAR_W[0], Math.min(SIDEBAR_W[1], innerWidth * 0.6)]);
// The text is centred, so its edge moves half as far as its width changes. It cannot grow past the space there is.
const setContentWidth = (w) => setWidth('--content-w', 'mdp-content-w', w,
  [CONTENT_W[0], Math.max(CONTENT_W[0], els.preview.clientWidth)]);

function makeResizer(handle, { width, set, factor }) {
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width();
    const move = (ev) => set(w0 + (ev.clientX - x0) * factor);
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
    document.body.classList.add('resizing');
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => {
      handle.removeEventListener('pointermove', move);
      handle.classList.remove('dragging');
      document.body.classList.remove('resizing');
    }, { once: true });
  });
  handle.addEventListener('dblclick', () => set(null));
  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    set(width() + (e.key === 'ArrowRight' ? 16 : -16) * factor);
  });
}
makeResizer(els.sideResizer, { width: () => els.sidebar.getBoundingClientRect().width, set: setSidebarWidth, factor: 1 });
makeResizer(els.colResizer, { width: () => els.column.getBoundingClientRect().width, set: setContentWidth, factor: 2 });

function applySavedWidths() {
  const side = +lsGet('mdp-sidebar-w');
  const content = +lsGet('mdp-content-w');
  if (side > 0) document.documentElement.style.setProperty('--sidebar', `${Math.min(SIDEBAR_W[1], Math.max(SIDEBAR_W[0], side))}px`);
  if (content > 0) document.documentElement.style.setProperty('--content-w', `${Math.max(CONTENT_W[0], content)}px`);
}

// ---------- Events ----------
els.btnMenu.addEventListener('click', toggleMainMenu);
els.btnToc.addEventListener('click', toggleToc);
els.btnBack.addEventListener('click', goBack);
els.btnTheme.addEventListener('click', () => {
  theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  lsSet('mdp-theme', theme);
  themeChanged();
  toast(`Theme: ${THEME_LABELS[theme]}`, 1200);
});
els.paneSwitch.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-pane]');
  if (b) setPane(b.dataset.pane);
});
els.dtSave.innerHTML = ICONS.save;
els.dtPrint.innerHTML = ICONS.pdf;
syncDocTools();
// Clicking the toolbar must not take the caret out of the editor.
els.docTools.addEventListener('mousedown', (e) => e.preventDefault());
els.dtEdit.addEventListener('click', () => setEditing(!ui.editing));
els.dtSave.addEventListener('click', (e) => save({ as: e.ctrlKey || e.metaKey }));
els.dtPrint.addEventListener('click', exportPdf);
els.bannerClose.addEventListener('click', () => {
  if (ui.banner === 'folder') state.bannerDismissed = true;
  hideBanner();
});
$('#w-open').addEventListener('click', pickFile);
$('#w-new').addEventListener('click', newDocument);
$('#w-sample').addEventListener('click', openSample);
els.fileInput.addEventListener('change', () => {
  const files = [...els.fileInput.files];
  els.fileInput.value = '';
  openFiles(files);
});

const tabOf = (e) => tabs.find((t) => t.id === +e.target.closest('.tab')?.dataset.id);
els.tabList.addEventListener('click', (e) => {
  const tab = tabOf(e);
  if (!tab) return;
  if (e.target.closest('.tab-close')) closeTab(tab);
  else if (tab !== state || !tab.loaded) activate(tab);
});
// Middle click closes a tab.
els.tabList.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
els.tabList.addEventListener('auxclick', (e) => {
  const tab = e.button === 1 && tabOf(e);
  if (tab) closeTab(tab);
});
els.tabList.addEventListener('keydown', (e) => {
  const tab = (e.key === 'Enter' || e.key === ' ') && tabOf(e);
  if (!tab) return;
  e.preventDefault();
  activate(tab);
});
els.tabList.addEventListener('wheel', (e) => {
  if (e.deltaX || els.tabList.scrollWidth <= els.tabList.clientWidth) return;
  e.preventDefault();
  els.tabList.scrollLeft += e.deltaY;
}, { passive: false });
els.tabNew.addEventListener('click', toggleNewTabMenu);
els.lockedOpen.addEventListener('click', () => activate(state));
els.lockedClose.addEventListener('click', () => closeTab(state));

els.toc.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  scrollToId(decodeURIComponent(a.getAttribute('href').slice(1)));
  if (narrowMQ.matches) {
    document.body.classList.remove('toc-open');
    syncTocButton();
  }
});

els.content.addEventListener('click', async (e) => {
  const copy = e.target.closest('.copy-btn');
  if (copy) {
    const code = copy.parentElement.querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      copy.innerHTML = ICONS.check;
      setTimeout(() => { copy.innerHTML = ICONS.copy; }, 1400);
    } catch {
      toast('Copy failed.');
    }
    return;
  }
  const a = e.target.closest('a[href]');
  if (!a) return;
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    e.preventDefault();
    try { scrollToId(decodeURIComponent(href.slice(1))); } catch {}
  } else if (a.dataset.local) {
    e.preventDefault();
    openLocalLink(href, { inNewTab: e.ctrlKey || e.metaKey });
  }
});

window.addEventListener('scroll', scheduleSpy, { passive: true });
els.preview.addEventListener('scroll', scheduleSpy, { passive: true });

document.addEventListener('pointerdown', (e) => {
  if (!els.popover.hidden && !els.popover.contains(e.target) && !popoverAnchor?.contains(e.target)) closePopover();
  if (narrowMQ.matches && document.body.classList.contains('toc-open') &&
      !els.sidebar.contains(e.target) && !els.btnToc.contains(e.target)) {
    document.body.classList.remove('toc-open');
    syncTocButton();
  }
});

window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return; // the question has to be answered first
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  // e.code, so shortcuts also work with the Greek keyboard layout.
  if (mod && e.code === 'KeyO') { e.preventDefault(); pickFile(); }
  else if (mod && e.code === 'KeyS') { e.preventDefault(); save({ as: e.shiftKey }); }
  else if (mod && e.code === 'KeyE') { e.preventDefault(); setEditing(!ui.editing); }
  else if (mod && e.code === 'KeyB') { e.preventDefault(); toggleToc(); }
  else if (mod && !e.shiftKey && e.code === 'KeyP' && hasDoc()) { e.preventDefault(); exportPdf(); }
  else if (e.key === 'F5' || (mod && e.code === 'KeyR')) {
    if (state.handle) { e.preventDefault(); reloadFromDisk(); }
  } else if (e.altKey && e.key === 'ArrowLeft' && state.history.length && !(IS_MAC && e.target === els.editor)) {
    // On a Mac, ⌥← in the editor moves the cursor by a word, so it doesn't go back there.
    e.preventDefault();
    goBack();
  }
  else if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN') { e.preventDefault(); newDocument(); }
  else if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW' && tabs.length) { e.preventDefault(); closeTab(state); }
  else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
    e.preventDefault();
    stepTab(e.key === 'PageDown' ? 1 : -1);
  }
  else if (e.key === 'Escape') {
    // Focus goes back to the button that opened the menu.
    if (els.popover.contains(document.activeElement)) popoverAnchor?.focus();
    closePopover();
    document.body.classList.remove('toc-open');
    syncTocButton();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 3 && state.history.length) { e.preventDefault(); goBack(); }
});

window.addEventListener('beforeunload', (e) => {
  if (tabs.some((t) => t.dirty)) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// Drag & drop anywhere in the window.
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  els.drop.hidden = false;
});
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    els.drop.hidden = true;
  }
});
window.addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  els.drop.hidden = true;
  // getAsFileSystemHandle must be called synchronously, before any await.
  const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file');
  const pending = items.map((i) => i.getAsFileSystemHandle?.().catch(() => null));
  const files = [...e.dataTransfer.files];
  const handles = (await Promise.all(pending)).filter((h) => h?.kind === 'file');
  if (handles.length) await openHandles(handles);
  else await openFiles(files);
});

// Live reload: poll the file of the active tab while the window is visible.
setInterval(() => checkForChanges(), 1000);
document.addEventListener('visibilitychange', () => checkForChanges());

// ---------- Install ----------
// Chrome, Edge and Samsung Internet install the app with a prompt of their own. Elsewhere it is
// installed from the browser's menu, so the steps are shown: Safari on iPhone, iPad and Mac, Firefox on Android.
// The offer comes once by itself; "Not now" keeps it away for 30 days. The ⋮ menu has it while it can be installed.
const UA = navigator.userAgent;
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (IS_MAC && navigator.maxTouchPoints > 1);
const IS_MOBILE = IS_IOS || /Android/.test(UA);
// The installed app runs in a window of its own; in a browser tab the display mode is "browser".
const IS_APP = navigator.standalone === true || !matchMedia('(display-mode: browser)').matches;
const INSTALL_LATER = 30 * 24 * 3600 * 1000;
let installPrompt = null;
let installOffered = false;

function installSteps() {
  if (IS_APP) return null;
  if (IS_IOS) return {
    text: 'Add it to your Home Screen: it opens full screen, like an app, and works offline.',
    steps: [
      `Tap <b>Share</b> ${ICONS.share}. If you don't see it, tap <b>•••</b> next to the address bar first.`,
      'Scroll down and tap <b>Add to Home Screen</b>.',
      'Tap <b>Add</b>.',
    ],
  };
  if (/Android/.test(UA) && /Firefox\//.test(UA)) return {
    text: 'Add it to your home screen: it opens full screen, like an app, and works offline.',
    steps: ['Open the browser menu <b>⋮</b>.', 'Tap <b>Install</b> (on some versions, <b>Add app to Home screen</b>).'],
  };
  // Safari 17 and later on a Mac adds web apps to the Dock.
  const safari = /Version\/(\d+)[\d.]* Safari/.exec(UA);
  if (IS_MAC && safari && +safari[1] >= 17 && !/Chrome|Chromium|Edg|OPR|Firefox/.test(UA)) return {
    text: 'Add it to the Dock: it opens in a window of its own and works offline.',
    steps: ['In the menu bar, choose <b>File</b> → <b>Add to Dock…</b>', 'Click <b>Add</b>.'],
    note: "Apps added from Safari can't open .md files from Finder. To open them with a double-click, install the app from Chrome or Edge.",
  };
  return null;
}

const canInstall = () => !!installPrompt || !!installSteps();
const syncInstall = () => { els.wInstall.hidden = !canInstall(); };

function showInstall() {
  const d = els.install;
  const manual = installPrompt ? null : installSteps();
  if (d.open || (!installPrompt && !manual)) return;
  closePopover();
  els.installText.textContent = manual?.text ?? (IS_MOBILE
    ? 'Add it to your home screen: it opens full screen, like an app, and works offline.'
    : 'Use it as an app: it opens .md files with a double-click, in a window of its own, and works offline.');
  els.installSteps.innerHTML = manual ? manual.steps.map((s) => `<li>${s}</li>`).join('') : '';
  els.installSteps.hidden = !manual;
  els.installNote.textContent = manual?.note ?? '';
  els.installNote.hidden = !manual?.note;
  els.installGo.hidden = !!manual;
  els.installLater.textContent = manual ? 'Got it' : 'Not now';
  els.installLater.classList.toggle('primary', !!manual);
  d.returnValue = '';
  d.showModal();
  (manual ? els.installLater : els.installGo).focus();
}

// The browser's own prompt where there is one (it asks again itself), the steps elsewhere.
async function installApp() {
  const p = installPrompt;
  if (!p) return showInstall();
  installPrompt = null; // a prompt can be shown only once
  syncInstall();
  p.prompt();
  const { outcome } = await p.userChoice;
  if (outcome !== 'accepted') lsSet('mdp-install-later', String(Date.now()));
}

// Offered by itself once per visit, a moment after the app has opened, unless put off lately.
function offerInstall() {
  if (installOffered || !canInstall()) return;
  if (Date.now() - Number(lsGet('mdp-install-later') || 0) < INSTALL_LATER) return;
  installOffered = true;
  setTimeout(() => { if (!document.querySelector('dialog[open]')) showInstall(); }, 1500);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // our own offer, in place of the browser's banner
  installPrompt = e;
  syncInstall();
  offerInstall();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  if (els.install.open) els.install.close('installed');
  syncInstall();
  toast('App installed');
});
els.wInstall.addEventListener('click', installApp);
els.installGo.addEventListener('click', () => { els.install.close('install'); installApp(); });
els.installLater.addEventListener('click', () => els.install.close('later'));
// "Not now", "Got it" or Escape: not again by itself for a while.
els.install.addEventListener('close', () => {
  if (!['install', 'installed'].includes(els.install.returnValue)) lsSet('mdp-install-later', String(Date.now()));
});

// ---------- New version ----------
// There is no build step and so no version number: the version of the app is the content of
// its own files. The files are read once at the start and again from time to time; when they
// differ, a deploy has happened since this window opened, and a message offers to reload.
const VERSION_FILES = ['./', 'app.js', 'styles.css', 'pdf-import.js', 'sw.js'];
const VERSION_CHECK_EVERY = 15 * 60_000; // while the window stays open
const VERSION_CHECK_GAP = 60_000; // returning to the window checks too, but not more often than this
let versionAtStart = null;
let versionSkipped = null; // the version whose message was closed with "Not now"
let versionSeen = null;
let versionCheckedAt = 0;

async function appVersion() {
  const hashes = await Promise.all(VERSION_FILES.map(async (file) => {
    const response = await fetch(file, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }));
  return hashes.join('-');
}

async function checkForUpdate() {
  if (document.hidden || !navigator.onLine || Date.now() - versionCheckedAt < VERSION_CHECK_GAP) return;
  versionCheckedAt = Date.now();
  try {
    versionSeen = await appVersion();
  } catch {
    return; // offline or mid-deploy: the next check will tell
  }
  versionAtStart ??= versionSeen;
  els.update.hidden = versionSeen === versionAtStart || versionSeen === versionSkipped;
}

els.updateGo.addEventListener('click', () => location.reload()); // unsaved changes make the browser ask first
els.updateClose.addEventListener('click', () => {
  versionSkipped = versionSeen;
  els.update.hidden = true;
});
document.addEventListener('visibilitychange', checkForUpdate);
window.addEventListener('online', checkForUpdate);
setInterval(checkForUpdate, VERSION_CHECK_EVERY);

// On a Mac, shortcuts read ⌘ and ⌥ rather than Ctrl and Alt, and ⌘R reloads in place of F5.
function useMacKeys() {
  for (const el of document.querySelectorAll('[title]')) el.title = el.title.replace(/(?:(?:Ctrl|Alt|Shift)\+)+[^\s)]+/g, shortcut);
  for (const k of document.querySelectorAll('.hints kbd')) {
    if (k.textContent === 'F5') k.outerHTML = '<kbd>⌘</kbd> <kbd>R</kbd>';
    else k.textContent = { Ctrl: '⌘', Alt: '⌥' }[k.textContent] ?? k.textContent;
  }
}

// ---------- Boot ----------
async function boot() {
  applyTheme();
  applySavedWidths();
  // How to make it the default app for .md files, on the systems where the steps are known.
  els.wHowto.hidden = !/windows/i.test(navigator.userAgentData?.platform || navigator.userAgent);
  els.wHowtoMac.hidden = !IS_MAC || navigator.maxTouchPoints > 1;
  if (IS_MAC) useMacKeys();
  if (lsGet('mdp-toc') === 'closed') document.body.classList.add('toc-closed');
  syncTocButton();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  checkForUpdate();

  // The tabs of last time come back on every start. Files the app is launched with
  // (a double-click, "Open with") open next to them, and the first of those is shown.
  let launched = false;
  const restoring = restoreSession();
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async ({ files }) => {
      const handles = (files ?? []).filter((h) => h.kind === 'file');
      if (!handles.length) return;
      launched = true;
      const last = await restoring;
      await openHandles(handles);
      // Nothing opened (a PDF that failed to convert): show the restored tabs instead.
      if (last && state === NO_TAB) await activate(last, { prompt: false });
    });
  }
  // Launch files arrive shortly after the consumer is set: wait a moment, so the wrong tab doesn't flash first.
  const [last] = await Promise.all([restoring, new Promise((r) => setTimeout(r, 60))]);
  if (last && !launched && state === NO_TAB) await activate(last, { prompt: false });
  if (!tabs.length) showEmpty();
  syncInstall();
  offerInstall();
}

boot();
