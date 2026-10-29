// Markdown Viewer: an installable PWA that registers itself as a handler for .md files,
// renders them, follows changes on disk and can edit and save them in place.
import { marked } from './vendor/marked.esm.js';
import DOMPurify from './vendor/purify.esm.js';
import hljs from './vendor/highlight.min.js';

const $ = (sel) => document.querySelector(sel);
const els = {
  docName: $('#doc-name'), docPath: $('#doc-path'), docDirty: $('#doc-dirty'), live: $('#live'),
  btnToc: $('#btn-toc'), btnBack: $('#btn-back'), btnSave: $('#btn-save'), btnOpen: $('#btn-open'),
  btnRecent: $('#btn-recent'), btnEdit: $('#btn-edit'), btnTheme: $('#btn-theme'), btnPdf: $('#btn-pdf'),
  sidebar: $('#sidebar'), toc: $('#toc'), files: $('#files'), filesSection: $('#files-section'), meta: $('#doc-meta'),
  banner: $('#banner'), bannerText: $('#banner-text'), bannerActions: $('#banner-actions'), bannerClose: $('#banner-close'),
  welcome: $('#welcome'), wRecent: $('#w-recent'), wInstall: $('#w-install'),
  doc: $('#doc'), editor: $('#editor'), preview: $('#preview'), content: $('#content'),
  drop: $('#drop'), popover: $('#recent-pop'), toast: $('#toast'), fileInput: $('#file-input'),
  themeColor: $('#theme-color'),
};

const MD_EXT = /\.(md|markdown|mdown|mkd|mkdn|mdwn|txt)$/i;
const MD_TYPES = [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown', '.mdown', '.mkd', '.mkdn', '.mdwn'], 'text/plain': ['.txt'] } }];
const isRelative = (url) => !!url && !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url.trim());
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hasDoc = () => !document.body.classList.contains('empty');

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  file: svg('<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"/><path d="M14 3v4h4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  auto: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>'),
  light: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  dark: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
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

const state = {
  handle: null,      // FileSystemFileHandle of the open document, when we have one
  file: null,        // last File read from (or written to) disk
  name: '',
  text: '',          // current text (editor contents)
  savedText: '',     // text as it is on disk
  eol: '\n',
  dir: null,         // { handle, parts, granted }: a folder the user granted that contains the document
  files: [],         // handles opened together (multi-select / multi-drop)
  history: [],       // handles to go back to after following a local link
  editing: false,
  dirty: false,
  diskChanged: false,
  saving: false,
  banner: null,
  bannerDismissed: false,
};

// ---------- Storage ----------
const idb = (() => {
  let dbp;
  const open = () => dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('markdown-viewer', 1);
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

function errorText(err) {
  if (err?.name === 'NotFoundError') return 'Το αρχείο δεν βρέθηκε.';
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return 'Δεν δόθηκε άδεια πρόσβασης.';
  return err?.message || String(err);
}

const dateFmt = new Intl.DateTimeFormat('el-GR', { dateStyle: 'medium', timeStyle: 'short' });
const timeFmt = new Intl.DateTimeFormat('el-GR', { timeStyle: 'short' });
const dayFmt = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'short' });
const fmtWhen = (at) => new Date(at).toDateString() === new Date().toDateString() ? timeFmt.format(at) : dayFmt.format(at);

function showBanner(kind, text, actions, { warn = false } = {}) {
  state.banner = kind;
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
  if (kind && state.banner !== kind) return;
  els.banner.hidden = true;
  state.banner = null;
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
  if (state.editing) setScrollRatio(els.preview, scrollRatio(els.editor));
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
      else block.innerHTML = '<div class="mermaid-loading">Φόρτωση διαγράμματος…</div>';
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
    btn.title = 'Αντιγραφή';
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

// Local images: blob URLs from the granted folder, cached per document.
const imageCache = new Map();
function clearImageCache() {
  for (const url of imageCache.values()) URL.revokeObjectURL(url);
  imageCache.clear();
}

async function resolveImages(root, token) {
  const pending = [];
  for (const img of root.querySelectorAll('img[data-local-src]')) {
    const key = resolvePath(img.dataset.localSrc)?.join('/');
    if (key && imageCache.has(key)) img.src = imageCache.get(key);
    else pending.push([img, key]);
  }
  for (const [img, key] of pending) {
    let url = null;
    if (key) {
      try {
        const fh = await getFileAt(key.split('/'));
        url = URL.createObjectURL(await fh.getFile());
        imageCache.set(key, url);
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
    s.onerror = () => { mermaidLoad = null; reject(new Error('Δεν φορτώθηκε το mermaid')); };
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
    els.toc.innerHTML = '<div class="muted">Χωρίς επικεφαλίδες</div>';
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
  const scroller = state.editing ? els.preview : document.scrollingElement;
  const atBottom = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
  // At the very bottom, the last heading that is on screen counts as current.
  const line = atBottom ? innerHeight - 40 : state.editing ? els.preview.getBoundingClientRect().top + 40 : 100;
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

function updateMeta() {
  const words = (els.content.textContent.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) ?? []).length;
  const mins = Math.max(1, Math.round(words / 220));
  const lines = [`${words.toLocaleString('el-GR')} λέξεις · ~${mins} ${mins === 1 ? 'λεπτό' : 'λεπτά'} ανάγνωσης`];
  if (state.file) lines.push(`Τροποποίηση: ${dateFmt.format(state.file.lastModified)}`);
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
  els.btnSave.hidden = !(state.editing || dirty);
  document.title = (dirty ? '● ' : '') + state.name;
}

// ---------- Folder access (relative images and links) ----------
async function locateDir() {
  state.dir = null;
  if (!state.handle) return;
  let best = null;
  for (const dir of (await idb.get('dirs')) ?? []) {
    try {
      const path = await dir.resolve(state.handle);
      if (path && (!best || path.length < best.path.length)) best = { dir, path };
    } catch {}
  }
  if (!best) return;
  let granted = false;
  try { granted = (await best.dir.queryPermission({ mode: 'read' })) === 'granted'; } catch {}
  state.dir = { handle: best.dir, parts: best.path.slice(0, -1), granted };
}

async function pickFolder() {
  if (!state.handle || !('showDirectoryPicker' in window)) return false;
  try {
    const dir = await window.showDirectoryPicker({ id: 'md-folder', mode: 'read', startIn: state.handle });
    const path = await dir.resolve(state.handle);
    if (!path) {
      toast('Ο φάκελος που επέλεξες δεν περιέχει αυτό το αρχείο.');
      return false;
    }
    const rest = [];
    for (const d of (await idb.get('dirs')) ?? []) {
      try { if (!(await d.isSameEntry(dir))) rest.push(d); } catch {}
    }
    await idb.set('dirs', [dir, ...rest].slice(0, 30));
    state.dir = { handle: dir, parts: path.slice(0, -1), granted: true };
    clearImageCache();
    updateHeader();
    render();
    return true;
  } catch (err) {
    if (err.name !== 'AbortError') toast(errorText(err));
    return false;
  }
}

async function grantDir() {
  try {
    state.dir.granted = (await state.dir.handle.requestPermission({ mode: 'read' })) === 'granted';
  } catch {
    state.dir.granted = false;
  }
  if (state.dir.granted) {
    clearImageCache();
    render();
  }
  return state.dir.granted;
}

function updateFolderBanner() {
  if (state.banner === 'conflict') return;
  const needsFolder = state.handle && !state.bannerDismissed && 'showDirectoryPicker' in window &&
    !state.dir?.granted && els.content.querySelector('img[data-local-src]');
  if (!needsFolder) return hideBanner('folder');
  if (state.dir) {
    showBanner('folder', `Για να εμφανιστούν οι εικόνες χρειάζεται πρόσβαση στον φάκελο «${state.dir.handle.name}».`,
      [['Να επιτρέπεται', grantDir, true]]);
  } else {
    showBanner('folder', 'Το έγγραφο έχει εικόνες από τοπικά αρχεία. Για να εμφανιστούν, δώσε πρόσβαση στον φάκελό του (ή σε κάποιον γονικό φάκελο).',
      [['Επιλογή φακέλου', pickFolder, true]]);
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

async function getFileAt(parts) {
  let dir = state.dir.handle;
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

async function openLocalLink(href) {
  if (!state.handle) return toast('Οι τοπικοί σύνδεσμοι λειτουργούν για αρχεία που άνοιξαν από τον δίσκο.');
  if (!state.dir) {
    toast('Διάλεξε τον φάκελο του εγγράφου για να ακολουθήσεις τοπικούς συνδέσμους.');
    if (!(await pickFolder())) return;
  } else if (!state.dir.granted && !(await grantDir())) return;
  const hash = href.includes('#') ? href.slice(href.indexOf('#') + 1) : '';
  const parts = resolvePath(href);
  if (!parts) return toast('Ο σύνδεσμος δείχνει έξω από τον φάκελο.');
  let fh;
  try { fh = await getFileAt(parts); } catch { return toast(`Δεν βρέθηκε: ${parts.join('/')}`); }
  if (MD_EXT.test(fh.name)) {
    if ((await openHandle(fh, { history: 'push' })) && hash) {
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

function confirmDiscard() {
  return !state.dirty || confirm(`Υπάρχουν μη αποθηκευμένες αλλαγές στο «${state.name}». Να απορριφθούν;`);
}

async function loadDocument({ handle = null, file = null, text = '', name = 'Νέο έγγραφο.md' }) {
  state.handle = handle;
  state.file = file;
  state.name = file?.name ?? name;
  state.eol = '\n';
  if (file) ({ text, eol: state.eol } = await readText(file));
  state.text = state.savedText = text;
  state.diskChanged = false;
  state.bannerDismissed = false;
  hideBanner();
  clearImageCache();
  els.editor.value = text;
  document.body.classList.remove('empty');
  els.welcome.hidden = true;
  els.doc.hidden = false;
  els.live.hidden = !handle;
  els.live.classList.remove('missing');
  await locateDir();
  setDirty(false);
  updateHeader();
  renderFileList();
  render();
  window.scrollTo(0, 0);
  els.preview.scrollTop = 0;
  els.editor.scrollTop = 0;
}

// history: 'reset' (a new context), 'push' (followed a link), 'pop' (went back) or 'keep'
async function openHandle(handle, { history = 'reset' } = {}) {
  if (!confirmDiscard()) return false;
  try {
    if (!(await ensurePermission(handle))) {
      toast('Δεν δόθηκε άδεια ανάγνωσης.');
      return false;
    }
    const file = await handle.getFile();
    if (history === 'push' && state.handle) state.history.push(state.handle);
    else if (history === 'pop') state.history.pop();
    else if (history === 'reset') state.history = [];
    await loadDocument({ handle, file });
    remember(handle);
    rememberSession(handle);
    return true;
  } catch (err) {
    toast(errorText(err));
    return false;
  }
}

async function openFile(file) {
  if (!confirmDiscard()) return;
  state.history = [];
  state.files = [];
  await loadDocument({ file });
}

async function pickFile() {
  if (!('showOpenFilePicker' in window)) return els.fileInput.click();
  try {
    const handles = await window.showOpenFilePicker({ id: 'md-open', multiple: true, types: MD_TYPES, startIn: state.handle ?? 'documents' });
    await openHandles(handles);
  } catch (err) {
    if (err.name !== 'AbortError') toast(errorText(err));
  }
}

async function openHandles(handles) {
  if (!handles.length) return;
  const prev = state.files;
  state.files = handles.length > 1 ? handles : [];
  if (!(await openHandle(handles[0]))) state.files = prev;
  renderFileList();
}

async function newDocument() {
  if (!confirmDiscard()) return;
  closePopover();
  state.history = [];
  state.files = [];
  await loadDocument({ text: '' });
  setEditing(true);
}

async function openSample() {
  if (!confirmDiscard()) return;
  try {
    const res = await fetch('sample.md');
    state.history = [];
    state.files = [];
    await loadDocument({ text: await res.text(), name: 'sample.md' });
  } catch (err) {
    toast(errorText(err));
  }
}

async function goBack() {
  const prev = state.history.at(-1);
  if (prev) await openHandle(prev, { history: 'pop' });
}

function renderFileList() {
  els.filesSection.hidden = state.files.length < 2;
  els.files.replaceChildren(...state.files.map((h) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = h.name;
    b.classList.toggle('active', h === state.handle);
    b.addEventListener('click', () => openHandle(h, { history: 'keep' }).then(renderFileList));
    li.append(b);
    return li;
  }));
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

function recentButton(r) {
  const b = document.createElement('button');
  b.className = 'recent-item';
  b.innerHTML = '<span class="name"></span><span class="when"></span>';
  b.querySelector('.name').textContent = r.name;
  b.querySelector('.when').textContent = fmtWhen(r.at);
  b.addEventListener('click', async () => {
    closePopover();
    if (await openHandle(r.handle)) return;
    try { await r.handle.getFile(); } catch (err) {
      if (err.name === 'NotFoundError') {
        await forget(r.handle);
        if (!hasDoc()) showWelcome();
      }
    }
  });
  return b;
}

async function showWelcome() {
  els.welcome.hidden = false;
  const recent = await getRecent();
  els.wRecent.hidden = !recent.length;
  els.wRecent.querySelector('ul').replaceChildren(...recent.map((r) => {
    const li = document.createElement('li');
    li.append(recentButton(r));
    return li;
  }));
}

const sessionId = (() => {
  try {
    let id = sessionStorage.getItem('mdv-session');
    if (!id) sessionStorage.setItem('mdv-session', id = crypto.randomUUID());
    return id;
  } catch {
    return null;
  }
})();

async function rememberSession(handle) {
  if (!sessionId) return;
  const all = (await idb.get('sessions')) ?? {};
  all[sessionId] = { handle, at: Date.now() };
  await idb.set('sessions', Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 20)));
}

// After a page reload, reopen the document this window was showing.
async function restoreSession() {
  const saved = sessionId && (await idb.get('sessions'))?.[sessionId];
  if (!saved) return false;
  try {
    if ((await saved.handle.queryPermission({ mode: 'read' })) !== 'granted') return false;
    return await openHandle(saved.handle);
  } catch {
    return false;
  }
}

// ---------- Popover (recent) ----------
async function toggleRecentPopover() {
  if (!els.popover.hidden) return closePopover();
  const recent = await getRecent();
  const ul = document.createElement('ul');
  for (const r of recent) {
    const li = document.createElement('li');
    li.append(recentButton(r));
    ul.append(li);
  }
  const extra = [['Άνοιγμα αρχείου…', ICONS.file, () => { closePopover(); pickFile(); }], ['Νέο αρχείο', ICONS.plus, newDocument]];
  els.popover.replaceChildren();
  if (recent.length) els.popover.append(ul, document.createElement('hr'));
  else els.popover.append(Object.assign(document.createElement('div'), { className: 'empty-note', textContent: 'Δεν υπάρχουν πρόσφατα αρχεία.' }));
  for (const [label, icon, fn] of extra) {
    const b = document.createElement('button');
    b.className = 'recent-item';
    b.innerHTML = `<span class="name with-icon">${icon}<span></span></span>`;
    b.querySelector('.name span').textContent = label;
    b.addEventListener('click', fn);
    els.popover.append(b);
  }
  const r = els.btnRecent.getBoundingClientRect();
  els.popover.style.top = `${r.bottom + 6}px`;
  els.popover.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  els.popover.style.width = `${Math.min(340, innerWidth - 16)}px`;
  els.popover.hidden = false;
}
function closePopover() {
  els.popover.hidden = true;
}

// ---------- Live reload ----------
let checking = false;
async function checkForChanges(force = false) {
  if (!state.handle || checking || state.saving || document.hidden) return;
  checking = true;
  try {
    const f = await state.handle.getFile();
    els.live.classList.remove('missing');
    els.live.title = 'Η προβολή ενημερώνεται αυτόματα όταν αλλάζει το αρχείο στον δίσκο';
    const changed = f.lastModified !== state.file?.lastModified || f.size !== state.file?.size;
    if (!changed && !force) return;
    state.file = f;
    if (state.dirty && !force) {
      state.diskChanged = true;
      showBanner('conflict', 'Το αρχείο άλλαξε στον δίσκο από άλλη εφαρμογή, ενώ έχεις μη αποθηκευμένες αλλαγές.', [
        ['Φόρτωση από δίσκο', () => { hideBanner(); checkForChanges(true); }],
        ['Κράτα τις δικές μου', () => hideBanner()],
      ], { warn: true });
      return;
    }
    const { text, eol } = await readText(f);
    state.eol = eol;
    state.diskChanged = false;
    hideBanner('conflict');
    if (text !== state.text || force) {
      state.text = state.savedText = text;
      setEditorText(text);
      setDirty(false);
      if (force) clearImageCache();
      render();
      pulseLive();
    }
    if (force) toast('Ανανεώθηκε από τον δίσκο');
  } catch {
    els.live.classList.add('missing');
    els.live.title = 'Το αρχείο δεν βρέθηκε στον δίσκο';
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
  if (confirmDiscard()) await checkForChanges(true);
}

// ---------- Editing ----------
let tocWasOpen = null;
function setEditing(on) {
  if (!hasDoc() || on === state.editing) return;
  const body = document.body;
  const fromRatio = scrollRatio(state.editing ? els.preview : document.scrollingElement);
  state.editing = on;
  body.classList.toggle('editing', on);
  els.btnEdit.setAttribute('aria-pressed', String(on));
  els.btnSave.hidden = !(on || state.dirty);
  // Give the editor room: hide the outline while editing, restore it afterwards.
  if (on) {
    tocWasOpen = !body.classList.contains('toc-closed');
    body.classList.add('toc-closed');
    setEditorText(state.text);
    els.editor.focus({ preventScroll: true });
    setScrollRatio(els.editor, fromRatio);
    setScrollRatio(els.preview, fromRatio);
  } else {
    body.classList.toggle('toc-closed', tocWasOpen === false || lsGet('mdv-toc') === 'closed');
    setScrollRatio(document.scrollingElement, fromRatio);
  }
  syncTocButton();
  updateSpy();
}

const scrollRatio = (el) => el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
const setScrollRatio = (el, r) => { el.scrollTop = r * (el.scrollHeight - el.clientHeight); };

function setEditorText(text) {
  const ed = els.editor;
  if (ed.value === text) return;
  const { selectionStart: s, selectionEnd: e, scrollTop } = ed;
  ed.value = text;
  ed.setSelectionRange(Math.min(s, text.length), Math.min(e, text.length));
  ed.scrollTop = scrollTop;
}

let previewTimer;
els.editor.addEventListener('input', () => {
  state.text = els.editor.value;
  setDirty(state.text !== state.savedText);
  clearTimeout(previewTimer);
  previewTimer = setTimeout(render, Math.min(400, 60 + state.text.length / 800));
});
els.editor.addEventListener('scroll', () => setScrollRatio(els.preview, scrollRatio(els.editor)), { passive: true });

// Inserts through execCommand so the browser's undo (Ctrl+Z) keeps working.
function insert(text, from, to) {
  const ed = els.editor;
  if (from !== undefined) ed.setSelectionRange(from, to);
  const ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
  if (!ok) {
    ed.setRangeText(text, ed.selectionStart, ed.selectionEnd, 'end');
    ed.dispatchEvent(new Event('input'));
  }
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
  if (e.key === 'Tab' && !mod && !e.altKey) {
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
  if (!hasDoc()) return false;
  const text = state.eol === '\r\n' ? state.text.replace(/\n/g, '\r\n') : state.text;
  let handle = as ? null : state.handle;
  try {
    if (!handle) {
      if (!('showSaveFilePicker' in window)) return downloadText(text);
      handle = await window.showSaveFilePicker({ id: 'md-save', suggestedName: state.name, startIn: state.handle ?? 'documents', types: MD_TYPES });
    }
    if (!(await ensurePermission(handle, 'readwrite'))) {
      toast('Δεν δόθηκε άδεια εγγραφής.');
      return false;
    }
    if (handle === state.handle && state.diskChanged &&
        !confirm('Το αρχείο άλλαξε στον δίσκο από άλλη εφαρμογή. Να αντικατασταθεί με τη δική σου έκδοση;')) return false;
    state.saving = true;
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    const isNew = handle !== state.handle;
    state.handle = handle;
    state.file = await handle.getFile();
    state.name = state.file.name;
    state.savedText = state.text;
    state.diskChanged = false;
    hideBanner('conflict');
    setDirty(false);
    els.live.hidden = false;
    if (isNew) {
      state.history = [];
      remember(handle);
      rememberSession(handle);
      await locateDir();
      render();
    }
    updateHeader();
    updateMeta();
    toast('Αποθηκεύτηκε');
    return true;
  } catch (err) {
    if (err.name !== 'AbortError') toast(errorText(err));
    return false;
  } finally {
    state.saving = false;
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
const THEME_LABELS = { auto: 'αυτόματο', light: 'φωτεινό', dark: 'σκοτεινό' };
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
let theme = THEMES.includes(lsGet('mdv-theme')) ? lsGet('mdv-theme') : 'auto';
const effectiveTheme = () => theme === 'auto' ? (darkMQ.matches ? 'dark' : 'light') : theme;
const diagramTheme = () => lightDiagrams ? 'light' : effectiveTheme();

function applyTheme() {
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;
  els.btnTheme.innerHTML = ICONS[theme];
  els.btnTheme.title = `Θέμα: ${THEME_LABELS[theme]}`;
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
    if (!state.editing) lsSet('mdv-toc', closed ? 'closed' : 'open');
  }
  syncTocButton();
}
function syncTocButton() {
  const body = document.body;
  const visible = narrowMQ.matches ? body.classList.contains('toc-open') : !body.classList.contains('toc-closed');
  els.btnToc.setAttribute('aria-pressed', String(visible));
}
narrowMQ.addEventListener('change', syncTocButton);

// ---------- Events ----------
els.btnOpen.addEventListener('click', pickFile);
els.btnRecent.addEventListener('click', toggleRecentPopover);
els.btnSave.addEventListener('click', () => save());
els.btnEdit.addEventListener('click', () => setEditing(!state.editing));
els.btnToc.addEventListener('click', toggleToc);
els.btnBack.addEventListener('click', goBack);
els.btnPdf.addEventListener('click', exportPdf);
els.btnTheme.addEventListener('click', () => {
  theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  lsSet('mdv-theme', theme);
  themeChanged();
  toast(`Θέμα: ${THEME_LABELS[theme]}`, 1200);
});
els.bannerClose.addEventListener('click', () => {
  if (state.banner === 'folder') state.bannerDismissed = true;
  hideBanner();
});
$('#w-open').addEventListener('click', pickFile);
$('#w-new').addEventListener('click', newDocument);
$('#w-sample').addEventListener('click', openSample);
els.fileInput.addEventListener('change', () => {
  const f = els.fileInput.files[0];
  els.fileInput.value = '';
  if (f) openFile(f);
});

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
      toast('Η αντιγραφή απέτυχε.');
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
    openLocalLink(href);
  }
});

window.addEventListener('scroll', scheduleSpy, { passive: true });
els.preview.addEventListener('scroll', scheduleSpy, { passive: true });

document.addEventListener('pointerdown', (e) => {
  if (!els.popover.hidden && !els.popover.contains(e.target) && !els.btnRecent.contains(e.target)) closePopover();
  if (narrowMQ.matches && document.body.classList.contains('toc-open') &&
      !els.sidebar.contains(e.target) && !els.btnToc.contains(e.target)) {
    document.body.classList.remove('toc-open');
    syncTocButton();
  }
});

window.addEventListener('keydown', (e) => {
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  // e.code, so shortcuts also work with the Greek keyboard layout.
  if (mod && e.code === 'KeyO') { e.preventDefault(); pickFile(); }
  else if (mod && e.code === 'KeyS') { e.preventDefault(); save({ as: e.shiftKey }); }
  else if (mod && e.code === 'KeyE') { e.preventDefault(); setEditing(!state.editing); }
  else if (mod && e.code === 'KeyB') { e.preventDefault(); toggleToc(); }
  else if (mod && !e.shiftKey && e.code === 'KeyP' && hasDoc()) { e.preventDefault(); exportPdf(); }
  else if (e.key === 'F5' || (mod && e.code === 'KeyR')) {
    if (state.handle) { e.preventDefault(); reloadFromDisk(); }
  } else if (e.altKey && e.key === 'ArrowLeft' && state.history.length) { e.preventDefault(); goBack(); }
  else if (e.key === 'Escape') {
    closePopover();
    document.body.classList.remove('toc-open');
    syncTocButton();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 3 && state.history.length) { e.preventDefault(); goBack(); }
});

window.addEventListener('beforeunload', (e) => {
  if (state.dirty) {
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
  else if (files.length) await openFile(files[0]);
});

// Live reload: poll the open file while the window is visible.
setInterval(() => checkForChanges(), 1000);
document.addEventListener('visibilitychange', () => checkForChanges());

// Install prompt.
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  els.wInstall.hidden = false;
});
els.wInstall.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  els.wInstall.hidden = true;
});
window.addEventListener('appinstalled', () => {
  els.wInstall.hidden = true;
  toast('Η εφαρμογή εγκαταστάθηκε');
});

// ---------- Boot ----------
async function boot() {
  applyTheme();
  if (lsGet('mdv-toc') === 'closed') document.body.classList.add('toc-closed');
  syncTocButton();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  let launched = false;
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async ({ files }) => {
      const handles = (files ?? []).filter((h) => h.kind === 'file');
      if (!handles.length) return;
      launched = true;
      await openHandles(handles);
    });
  }
  await new Promise((r) => setTimeout(r, 60));
  if (!launched && !hasDoc()) await restoreSession();
  if (!hasDoc()) showWelcome();
}

boot();
