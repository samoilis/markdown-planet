// PDF → Markdown, entirely in the browser. pdf.js gives the text of each page as positioned
// fragments; the rules below rebuild lines, paragraphs, headings, lists, tables and links from
// positions, font sizes and font names. Loaded only when a PDF is opened.
import * as pdfjs from './vendor/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;

const BULLET = /^[•◦▪▫■□●○‣⁃∙·\uf0b7\uf0a7\uf076\u2013\u2014*-]\s+/;
const NUMBERED = /^(\d{1,3})[.)]\s+/;
const BOLD_FONT = /bold|black|heavy|semibold|demi/i;
const ITALIC_FONT = /italic|oblique/i;
const MONO_FONT = /mono|courier|consol|menlo/i;
const SENTENCE_END = /[.!?:;…»"”)\]]$/;

export async function pdfToMarkdown(data) {
  // fontExtraProperties keeps the names of the fonts, which is how bold, italic and monospace are told apart.
  const task = pdfjs.getDocument({ data, isEvalSupported: false, fontExtraProperties: true });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push(await readPage(page));
      page.cleanup();
    }
    const emptyPages = pages.filter((p) => !p.lines.length).length;
    return { markdown: pagesToMarkdown(pages), pages: pages.length, emptyPages };
  } finally {
    await task.destroy();
  }
}

// ---------- Reading a page ----------
async function readPage(page) {
  const [content, annotations] = await Promise.all([
    page.getTextContent(),
    page.getAnnotations().catch(() => []),
  ]);
  const [x0, y0, x1, y1] = page.view;
  const links = annotations
    .filter((a) => a.subtype === 'Link' && a.url && /^(https?|mailto):/i.test(a.url))
    .map((a) => ({ url: a.url, rect: a.rect }));

  // The real font names (which tell bold and italic apart) only exist once the page's fonts are loaded.
  const fonts = new Map();
  const fontOf = (id) => {
    if (!fonts.has(id)) {
      let font = null;
      try { font = page.commonObjs.has(id) ? page.commonObjs.get(id) : null; } catch {}
      const name = font?.name ?? '';
      fonts.set(id, {
        bold: BOLD_FONT.test(name) || font?.bold === true || font?.black === true,
        italic: ITALIC_FONT.test(name) || font?.italic === true,
        code: font?.isMonospace === true || MONO_FONT.test(name) || content.styles[id]?.fontFamily === 'monospace',
      });
    }
    return fonts.get(id);
  };
  if (content.items.some((i) => i.fontName && !page.commonObjs.has(i.fontName))) {
    try { await page.getOperatorList(); } catch {}
  }

  const items = [];
  for (const it of content.items) {
    if (!it.str || !it.str.trim()) continue;
    const [a, b, c, d, x, y] = it.transform;
    if (Math.abs(b) > Math.abs(a)) continue; // vertical text: watermarks, margin notes
    const size = Math.hypot(c, d) || it.height || 10;
    const font = fontOf(it.fontName);
    const length = it.str.length;
    for (const part of splitByLinks(it.str, x, it.width, y + size / 3, links)) {
      items.push({
        str: part.str, href: part.href, y, size, ...font,
        x: x + (it.width * part.from) / length, w: (it.width * part.str.length) / length,
      });
    }
  }
  return { top: y1, bottom: y0, left: x0, width: x1 - x0, height: y1 - y0, lines: buildLines(items) };
}

// A fragment can be wider than the link inside it, so it is cut where the link's rectangle starts and ends.
// Positions are estimated from the fragment's width and moved to the nearest word edge.
function splitByLinks(str, x, w, cy, links) {
  const hits = links
    .filter(({ rect: r }) => cy >= r[1] && cy <= r[3] && r[2] > x + 1 && r[0] < x + w - 1)
    .sort((a, b) => a.rect[0] - b.rect[0]);
  if (!hits.length) return [{ str, href: null, from: 0 }];
  const edge = (i) => i <= 0 || i >= str.length || /[\s.,;:!?()«»]/.test(str[i - 1] + str[i]);
  const at = (px) => {
    const i = Math.max(0, Math.min(str.length, Math.round(((px - x) / w) * str.length)));
    for (let d = 0; d <= 3; d++) {
      if (edge(i - d)) return Math.max(0, i - d);
      if (edge(i + d)) return Math.min(str.length, i + d);
    }
    return i;
  };
  const parts = [];
  let pos = 0;
  for (const { url, rect } of hits) {
    const from = Math.max(pos, at(rect[0]));
    const to = Math.max(from, at(rect[2]));
    if (from > pos) parts.push({ str: str.slice(pos, from), href: null, from: pos });
    if (to > from) parts.push({ str: str.slice(from, to), href: url, from });
    pos = to;
  }
  if (pos < str.length) parts.push({ str: str.slice(pos), href: null, from: pos });
  return parts.filter((p) => p.str.trim());
}

// Fragments arrive in drawing order, which is normally reading order from line to line (also across
// columns) but not always inside a line. So a fragment joins one of the last few lines if it sits on
// its baseline, and each line is then read left to right; wide gaps inside it mark table cells.
function buildLines(items) {
  const lines = [];
  for (const it of items) {
    const line = lines.slice(-3).reverse().find((l) => Math.abs(it.y - l.y) < 0.45 * Math.max(l.size, it.size));
    if (line) {
      line.items.push(it);
      if (it.size > line.size) { line.size = it.size; line.y = it.y; }
    } else {
      lines.push({ items: [it], y: it.y, size: it.size });
    }
  }
  for (const l of lines) {
    orderItems(l.items);
    l.x = l.items[0].x;
    l.cells = [[]];
    let prev = null;
    for (const it of l.items) {
      const gap = prev ? it.x - (prev.x + prev.w) : 0;
      if (prev && gap > 1.6 * l.size) l.cells.push([]);
      else if (prev && gap > 0.18 * l.size && !/\s$/.test(prev.str) && !/^\s/.test(it.str)) {
        l.cells.at(-1).push({ ...prev, str: ' ', href: prev.href === it.href ? it.href : null });
      }
      l.cells.at(-1).push(it);
      prev = it;
    }
    l.text = l.cells.map(plain).join(' ').replace(/\s+/g, ' ').trim();
    const chars = l.items.reduce((n, i) => n + i.str.length, 0);
    const share = (key) => l.items.reduce((n, i) => n + (i[key] ? i.str.length : 0), 0) / chars;
    l.bold = share('bold') > 0.95;
    l.code = share('code') > 0.95;
  }
  return lines.filter((l) => l.text);
}

// Sorts the fragments of a line left to right. A fragment drawn in another font (often punctuation)
// can sit in the middle of a longer one; the longer one is then cut at the nearest space around it.
function orderItems(items) {
  items.sort((p, q) => p.x - q.x);
  for (let k = 1; k < items.length; k++) {
    const a = items[k - 1];
    const b = items[k];
    if (b.x + b.w / 2 >= a.x + a.w) continue;
    const at = Math.round(((b.x - a.x) / a.w) * a.str.length);
    let cut = -1;
    for (let d = 0; d <= 5 && cut < 0; d++) {
      cut = [at - d, at + d].find((i) => i > 0 && i < a.str.length && /\s/.test(a.str[i])) ?? -1;
    }
    if (cut < 0) continue;
    const end = a.x + a.w;
    items.splice(k - 1, 2,
      { ...a, str: a.str.slice(0, cut), w: b.x - a.x },
      b,
      { ...a, str: a.str.slice(cut), x: b.x + b.w, w: Math.max(0, end - b.x - b.w) });
    k++;
  }
}

const plain = (runs) => runs.map((r) => r.str).join('');

// ---------- Document-level structure ----------
function pagesToMarkdown(pages) {
  dropRunningLines(pages);

  // The body size is the one most of the text is set in; larger sizes are heading levels.
  const weight = new Map();
  let boldChars = 0;
  let allChars = 0;
  for (const p of pages) {
    for (const l of p.lines) {
      const key = roundSize(l.size);
      weight.set(key, (weight.get(key) ?? 0) + l.text.length);
      allChars += l.text.length;
      if (l.bold) boldChars += l.text.length;
    }
  }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const headingSizes = [...weight.keys()].filter((s) => s >= body * 1.12).sort((a, b) => b - a);
  const ctx = {
    body,
    boldIsBody: boldChars > allChars * 0.6,
    level(size) {
      const i = headingSizes.findIndex((s) => roundSize(size) >= s);
      return i < 0 ? 0 : Math.min(i + 1, 6);
    },
    boldLevel: Math.min(headingSizes.length + 1, 6),
  };

  const blocks = [];
  for (const page of pages) {
    const pageBlocks = pageToBlocks(page, ctx);
    if (pageBlocks[0]) pageBlocks[0].jump = true;
    for (const next of pageBlocks) {
      // A paragraph that runs over a page or column break is one paragraph.
      const prev = blocks.at(-1);
      if (next.jump && prev?.type === 'p' && next.type === 'p' && !SENTENCE_END.test(prev.tail) && /^\p{Ll}/u.test(next.head)) {
        prev.md = joinLines(prev.md, next.md);
        prev.tail = next.tail;
      } else {
        blocks.push(next);
      }
    }
  }

  let out = '';
  let prev = null;
  for (const b of blocks) {
    const tight = prev && b.type === 'li' && prev.type === 'li';
    out += (prev ? (tight ? '\n' : '\n\n') : '') + b.md;
    prev = b;
  }
  return out ? out + '\n' : '';
}

const roundSize = (s) => Math.round(s * 2) / 2;

// Headers, footers and page numbers: lines at the edge of the page that repeat across pages.
function dropRunningLines(pages) {
  if (pages.length < 3) return;
  const key = (l) => l.text.replace(/\d+/g, '#').toLowerCase();
  const inMargin = (p, l) => l.y > p.top - p.height * 0.09 || l.y < p.bottom + p.height * 0.09;
  const seen = new Map();
  for (const p of pages) {
    for (const k of new Set(p.lines.filter((l) => inMargin(p, l)).map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const need = Math.max(3, Math.ceil(pages.length * 0.5));
  for (const p of pages) p.lines = p.lines.filter((l) => !(inMargin(p, l) && seen.get(key(l)) >= need));
}

// ---------- Page → blocks ----------
function pageToBlocks(page, ctx) {
  const blocks = [];
  const lines = page.lines;
  let listXs = []; // left edges of the list levels seen so far in this run of items
  let i = 0;

  const follows = (prev, cur, factor = 1.75) => {
    const gap = prev.y - cur.y;
    return gap > 0 && gap < factor * Math.max(prev.size, cur.size);
  };

  while (i < lines.length) {
    const line = lines[i];

    // Table: consecutive lines split into the same number of cells.
    if (line.cells.length >= 2) {
      let j = i + 1;
      while (j < lines.length && lines[j].cells.length === line.cells.length && follows(lines[j - 1], lines[j], 3.2)) j++;
      if (j - i >= 2) {
        blocks.push({ type: 'table', md: tableMd(lines.slice(i, j)) });
        listXs = [];
        i = j;
        continue;
      }
    }

    // Code: lines set entirely in a monospace font keep their line breaks and indentation.
    if (line.code) {
      let j = i + 1;
      while (j < lines.length && lines[j].code && follows(lines[j - 1], lines[j], 3.2)) j++;
      const group = lines.slice(i, j);
      const left = Math.min(...group.map((l) => l.x));
      const charW = line.items[0].w / Math.max(1, line.items[0].str.length) || line.size * 0.6;
      const text = group.map((l) => ' '.repeat(Math.max(0, Math.round((l.x - left) / charW))) + l.cells.map(plain).join('  ').trimEnd()).join('\n');
      const fence = '`'.repeat(Math.max(3, (text.match(/`+/g) ?? []).reduce((n, s) => Math.max(n, s.length + 1), 0)));
      blocks.push({ type: 'code', md: `${fence}\n${text}\n${fence}` });
      listXs = [];
      i = j;
      continue;
    }

    // Heading: larger than the body text.
    const level = line.text.length <= 200 ? ctx.level(line.size) : 0;
    if (level) {
      let text = line.text;
      let j = i + 1;
      while (j < lines.length && roundSize(lines[j].size) === roundSize(line.size) && follows(lines[j - 1], lines[j], 1.5)) {
        text += ' ' + lines[j++].text;
      }
      blocks.push({ type: 'h', md: '#'.repeat(level) + ' ' + escapeText(text) });
      listXs = [];
      i = j;
      continue;
    }

    // List item, with the wrapped lines that hang under it.
    const flat = line.cells.flat();
    const marker = BULLET.exec(line.text) ?? NUMBERED.exec(line.text);
    if (marker) {
      let depth = listXs.findIndex((x) => Math.abs(x - line.x) < line.size * 0.6);
      if (depth < 0) {
        listXs = listXs.filter((x) => x < line.x);
        depth = listXs.push(line.x) - 1;
      }
      const runs = [stripMarker(flat, marker[0].length)];
      let j = i + 1;
      while (j < lines.length && follows(lines[j - 1], lines[j], 1.5) && lines[j].x > line.x + line.size * 0.4 &&
             !BULLET.test(lines[j].text) && !NUMBERED.test(lines[j].text) && !ctx.level(lines[j].size)) {
        runs.push(lines[j++].cells.flat());
      }
      const mark = marker[1] ? `${marker[1]}. ` : '- ';
      blocks.push({ type: 'li', md: ' '.repeat(Math.min(depth, 4) * (marker[1] ? 3 : 2)) + mark + runsToMd(runs, ctx) });
      i = j;
      continue;
    }
    listXs = [];

    // Paragraph: lines of one size that follow each other closely.
    const group = [line];
    let j = i + 1;
    while (j < lines.length) {
      const cur = lines[j];
      const prev = lines[j - 1];
      if (!follows(prev, cur, 1.55) || Math.abs(cur.size - prev.size) > 0.08 * prev.size) break;
      if (cur.code || BULLET.test(cur.text) || NUMBERED.test(cur.text)) break;
      if (cur.cells.length >= 2 && lines[j + 1]?.cells.length === cur.cells.length) break;
      // A first-line indent, or a short line before it, starts a new paragraph.
      if (cur.x > prev.x + cur.size * 0.9 && group.length > 1) break;
      group.push(cur);
      j++;
    }
    // A short bold line on its own is a heading the document made without a larger size.
    if (group.length === 1 && line.bold && !ctx.boldIsBody && line.text.length <= 90 && !/[.,;]$/.test(line.text) &&
        lines[i + 1] && !lines[i + 1].bold) {
      blocks.push({ type: 'h', md: '#'.repeat(ctx.boldLevel) + ' ' + escapeText(line.text) });
    } else {
      const md = runsToMd(group.map((l) => l.cells.flatMap((c, n) => (n ? [{ str: ' ' }, ...c] : c))), ctx);
      blocks.push({ type: 'p', md: escapeLineStart(md), head: group[0].text, tail: group.at(-1).text, jump: i > 0 && line.y > lines[i - 1].y });
    }
    i = j;
  }
  return blocks;
}

function stripMarker(runs, length) {
  const out = [];
  let left = length;
  for (const r of runs) {
    if (left >= r.str.length) { left -= r.str.length; continue; }
    out.push(left ? { ...r, str: r.str.slice(left) } : r);
    left = 0;
  }
  return out;
}

function tableMd(rows) {
  const cell = (runs) => escapeText(plain(runs).replace(/\s+/g, ' ').trim()).replace(/\|/g, '\\|');
  const cols = rows[0].cells.length;
  const line = (cells) => '| ' + cells.join(' | ') + ' |';
  return [
    line(rows[0].cells.map(cell)),
    line(Array(cols).fill('---')),
    ...rows.slice(1).map((r) => line(r.cells.map(cell))),
  ].join('\n');
}

// ---------- Inline text ----------
// Hyphenated line ends are rejoined; other lines are joined with a space.
function joinLines(a, b) {
  if (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return a + ' ' + b;
}

// lines: one array of runs ({ str, bold, italic, code, href }) per line of the paragraph.
function runsToMd(lines, ctx) {
  const runs = [];
  lines.forEach((line, n) => {
    line = line.filter((r) => r.str);
    if (!line.length) return;
    const last = runs.at(-1);
    if (n && last) {
      if (/\p{L}-$/u.test(last.str) && /^\p{Ll}/u.test(line[0].str)) last.str = last.str.slice(0, -1);
      else if (!/\s$/.test(last.str)) runs.push({ ...line[0], str: ' ', href: last.href === line[0].href ? last.href : null });
    }
    for (const r of line) runs.push({ ...r });
  });

  // Merge neighbours that look the same, then let whitespace take the style of what surrounds it.
  const style = (r) => `${r.href ?? ''}|${r.code ? 'c' : ''}${r.bold && !ctx.boldIsBody ? 'b' : ''}${r.italic ? 'i' : ''}`;
  for (let k = 1; k < runs.length - 1; k++) {
    if (!runs[k].str.trim() && style(runs[k - 1]) === style(runs[k + 1])) {
      Object.assign(runs[k], { ...runs[k - 1], str: runs[k].str });
    }
  }
  const merged = [];
  for (const r of runs) {
    const last = merged.at(-1);
    if (last && style(last) === style(r)) last.str += r.str;
    else merged.push({ ...r });
  }

  const styled = (r) => {
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.str.replace(/\s+/g, ' '));
    if (!core) return lead || trail ? ' ' : '';
    let text;
    if (r.code) {
      const tick = '`'.repeat((core.match(/`+/g) ?? []).reduce((n, s) => Math.max(n, s.length), 0) + 1);
      text = tick.length > 1 ? `${tick} ${core} ${tick}` : `\`${core}\``;
    } else {
      text = escapeText(core);
      const bold = r.bold && !ctx.boldIsBody;
      if (bold && r.italic) text = `***${text}***`;
      else if (bold) text = `**${text}**`;
      else if (r.italic) text = `*${text}*`;
    }
    return (lead ? ' ' : '') + text + (trail ? ' ' : '');
  };

  let out = '';
  for (let k = 0; k < merged.length;) {
    const href = merged[k].href;
    let part = '';
    let raw = '';
    let end = k;
    while (end < merged.length && merged[end].href === href) {
      part += styled(merged[end]);
      raw += merged[end].str;
      end++;
    }
    if (href) {
      const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
      const target = href.replace(/[()\s]/g, encodeURIComponent);
      const same = raw.trim() === href || 'mailto:' + raw.trim() === href;
      part = lead + (same ? `<${raw.trim()}>` : `[${core}](${target})`) + trail;
    }
    out += part;
    k = end;
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

// Characters that would otherwise be read as Markdown or HTML.
function escapeText(text) {
  return text
    .replace(/[\\`*<[\]]/g, '\\$&')
    .replace(/_/g, (m, at, s) => (/[\p{L}\p{N}]/u.test(s[at - 1] ?? '') && /[\p{L}\p{N}]/u.test(s[at + 1] ?? '') ? m : '\\_'));
}

const escapeLineStart = (md) => md.replace(/^(#{1,6} |>|[+-] |={3,}|-{3,}|~{3,})/, '\\$1').replace(/^(\d+)([.)] )/, '$1\\$2');
