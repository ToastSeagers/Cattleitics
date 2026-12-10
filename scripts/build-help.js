#!/usr/bin/env node
/*
 * Builds the static help site (served at /help/) from the markdown in docs/user/.
 *
 *   npm run build:help
 *
 * - docs/user/**.md (files starting with "_" are skipped) -> help/**.html, same folder layout
 * - relative .md links become .html links
 * - <!-- screenshot: ... --> comments (a screenshot still to be taken) are dropped
 * - images (![alt](../images/name.jpg), made by `npm run screenshots` into docs/user/images/) are checked,
 *   given width/height and lazy loading, and docs/user/images/ is copied to help/images/
 * - help/help.css and help/help.js are copied from scripts/help-assets/
 * - help/search.json is the index used by the optional search box
 * - the script fails on a broken internal link, an inline script, an inline event
 *   handler, an external stylesheet/script/image, or an em-dash in the output
 *
 * The generated help/ folder is committed: Vercel serves the repo as plain files.
 * CI re-runs this script and fails if help/ differs from what is committed.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'docs', 'user');
const OUT = path.join(ROOT, 'help');
const ASSETS = path.join(__dirname, 'help-assets');
const IMAGES = path.join(SRC, 'images');
const SITE_NAME = 'Cattleitics Help';
const SKIP_NAV_HEADINGS = new Set(['Related pages']);

const errors = [];
const fail = (msg) => errors.push(msg);

// ---------- helpers ----------
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const toPosix = (p) => p.split(path.sep).join('/');
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name.endsWith('.md') && !entry.name.startsWith('_')) files.push(full);
  }
  return files.sort();
}

function slugify(text) {
  return text.toLowerCase().replace(/&[a-z#0-9]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
}

// Width and height of a JPEG or PNG, read from the file header (so the page does not jump while images load).
function imageSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length > 24 && buf.toString('latin1', 1, 4) === 'PNG') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

function stripTags(html) {
  return html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// Plain text of a markdown fragment (for descriptions and search).
function plain(md) {
  return stripTags(marked.parseInline(md))
    .replace(/\s+/g, ' ')
    .trim();
}

function isExternal(href) {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//');
}

// ---------- markdown ----------
marked.use({
  gfm: true,
  walkTokens(token) {
    if (token.type !== 'link' || !token.href) return;
    const href = token.href;
    if (isExternal(href) || href.startsWith('#') || href.startsWith('/')) return;
    const [file, hash] = href.split('#');
    if (file.endsWith('.md')) token.href = file.slice(0, -3) + '.html' + (hash ? '#' + hash : '');
  }
});

function renderBody(markdown, page) {
  const source = markdown.replace(/<!--[\s\S]*?-->/g, '');
  let html = marked.parse(source);
  // Images: must exist under docs/user/images, need alt text, get size and lazy loading.
  html = html.replace(/<img src="([^"]*)" alt="([^"]*)"([^>]*)>/g, (m, src, alt, rest) => {
    const where = page.rel;
    if (isExternal(src)) { fail(`${where}: external image ${src}`); return m; }
    const file = path.resolve(SRC, path.posix.dirname(page.rel), src);
    if (!file.startsWith(IMAGES + path.sep)) { fail(`${where}: image ${src} is not inside docs/user/images/`); return m; }
    if (!fs.existsSync(file)) { fail(`${where}: image not found ${src} (run npm run screenshots)`); return m; }
    if (!alt.trim()) fail(`${where}: image ${src} has no alt text`);
    const size = imageSize(file);
    const dims = size ? ` width="${size.width}" height="${size.height}"` : '';
    return `<img src="${src}" alt="${alt}"${rest}${dims} loading="lazy" decoding="async">`;
  });
  // Heading ids, so pages can link to sections.
  const seen = new Map();
  html = html.replace(/<h([1-4])>([\s\S]*?)<\/h\1>/g, (m, level, inner) => {
    let id = slugify(stripTags(inner));
    const n = seen.get(id) || 0;
    seen.set(id, n + 1);
    if (n) id += '-' + n;
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });
  // Tables scroll sideways on a phone instead of breaking the layout.
  html = html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  // Draft notes (a paragraph that is only an italic line starting "Draft") stay visible and stand out.
  html = html.replace(/<p><em>(Draft[\s\S]*?)<\/em><\/p>/g, '<p class="draft-note" role="note"><em>$1</em></p>');
  return html;
}

// ---------- load pages ----------
const pages = new Map(); // key: posix relative path of the .md, e.g. "your-herd/photos.md"
for (const file of walk(SRC)) {
  const rel = toPosix(path.relative(SRC, file));
  const md = read(file);
  const tokens = marked.lexer(md);
  const h1 = tokens.find((t) => t.type === 'heading' && t.depth === 1);
  if (!h1) fail(`${rel}: no "# " title`);
  const firstPara = tokens.find(
    (t) => t.type === 'paragraph' && !/^_(Written for|Draft)/.test(t.text)
  );
  let description = firstPara ? plain(firstPara.text) : '';
  if (description.length > 200) description = description.slice(0, 197).replace(/\s+\S*$/, '') + '...';
  pages.set(rel, {
    rel,
    md,
    title: h1 ? plain(h1.text) : rel,
    description,
    out: rel.replace(/\.md$/, '.html'),
    draft: /^_Draft/m.test(md)
  });
}
if (!pages.has('index.md')) fail('docs/user/index.md is missing');

// ---------- navigation from index.md ----------
const nav = []; // [{ heading, items: [{ rel, label }] }]
(function buildNav() {
  const index = pages.get('index.md');
  if (!index) return;
  const tokens = marked.lexer(index.md);
  let heading = null;
  for (const t of tokens) {
    if (t.type === 'heading' && t.depth === 2) heading = t.text;
    else if (t.type === 'list' && heading && !SKIP_NAV_HEADINGS.has(heading)) {
      const items = [];
      for (const li of t.items) {
        const first = li.tokens[0] && li.tokens[0].tokens && li.tokens[0].tokens[0];
        if (!first || first.type !== 'link') { items.length = 0; break; }
        const target = path.posix.normalize(first.href.replace(/#.*$/, '').replace(/\.html$/, '.md'));
        if (!pages.has(target)) { fail(`index.md links to unknown page ${first.href}`); continue; }
        items.push({ rel: target, label: plain(first.text) });
      }
      if (items.length) nav.push({ heading: plain(heading), items });
      heading = null;
    }
  }
})();
const order = ['index.md', ...nav.flatMap((g) => g.items.map((i) => i.rel))];
for (const rel of pages.keys()) if (!order.includes(rel)) fail(`${rel} is not listed in docs/user/index.md (add it to a section)`);
const navLabel = new Map(nav.flatMap((g) => g.items.map((i) => [i.rel, i.label])));

// ---------- template ----------
function relRoot(outRel) {
  const depth = outRel.split('/').length - 1;
  return depth ? '../'.repeat(depth) : './';
}

function renderPage(page, bodyHtml) {
  const root = relRoot(page.out);
  const url = (rel) => root + rel.replace(/\.md$/, '.html');
  const isIndex = page.rel === 'index.md';
  const i = order.indexOf(page.rel);
  const prev = i > 0 ? pages.get(order[i - 1]) : null;
  const next = i < order.length - 1 ? pages.get(order[i + 1]) : null;
  const docTitle = isIndex ? SITE_NAME : `${page.title} | ${SITE_NAME}`;

  const navHtml = nav
    .map((g) => {
      const items = g.items
        .map((it) => {
          const current = it.rel === page.rel;
          return `<li><a href="${url(it.rel)}"${current ? ' aria-current="page"' : ''}>${escHtml(it.label)}</a></li>`;
        })
        .join('');
      return `<h2>${escHtml(g.heading)}</h2><ul>${items}</ul>`;
    })
    .join('\n');

  const pager = `<nav class="pager" aria-label="Previous and next page">
${prev ? `<a class="prev" href="${url(prev.rel)}" rel="prev"><span>Previous</span>${escHtml(navLabel.get(prev.rel) || prev.title)}</a>` : '<span></span>'}
${next ? `<a class="next" href="${url(next.rel)}" rel="next"><span>Next</span>${escHtml(navLabel.get(next.rel) || next.title)}</a>` : '<span></span>'}
</nav>`;

  const bodyClass = ['help', page.rel === 'one-pager.md' ? 'page-one-pager' : '', page.draft ? 'is-draft' : ''].filter(Boolean).join(' ');

  return `<!DOCTYPE html>
<html lang="en-ZA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escHtml(docTitle)}</title>
<meta name="description" content="${escHtml(page.description)}">
<link rel="canonical" href="https://cattle.seagers.co.za/help/${page.out === 'index.html' ? '' : page.out}">
<link rel="stylesheet" href="${root}help.css">
</head>
<body class="${bodyClass}" data-root="${root}">
<a class="skip-link" href="#main">Skip to the page</a>
<header class="site-header">
  <a class="brand" href="${root}index.html">${SITE_NAME}</a>
  <div class="header-links">
    <a class="to-contents" href="#contents">All pages</a>
    <a class="to-app" href="/">Back to the app</a>
  </div>
  <div class="search" id="help-search" hidden>
    <label class="visually-hidden" for="help-search-input">Search the help</label>
    <input id="help-search-input" type="search" placeholder="Search the help" autocomplete="off">
    <ul id="help-search-results" class="search-results" aria-live="polite"></ul>
  </div>
</header>
<div class="layout">
<main id="main" class="content">
${bodyHtml}
${pager}
</main>
<nav id="contents" class="sidebar" aria-label="Help pages">
${isIndex ? '' : `<p><a href="${root}index.html">Help home</a></p>\n`}${navHtml}
</nav>
</div>
<footer class="site-footer">
  <p>Cattleitics is free. <a href="/">Back to the app</a> | <a href="${root}index.html">Help home</a></p>
</footer>
<script src="${root}help.js" defer></script>
</body>
</html>
`;
}

// ---------- build ----------
function cleanOutput() {
  if (!fs.existsSync(OUT)) return;
  for (const entry of fs.readdirSync(OUT, { withFileTypes: true })) {
    fs.rmSync(path.join(OUT, entry.name), { recursive: true, force: true });
  }
}

function build() {
  if (errors.length) return;
  cleanOutput();
  fs.mkdirSync(OUT, { recursive: true });

  const searchIndex = [];
  for (const rel of order) {
    const page = pages.get(rel);
    const body = renderBody(page.md, page);
    const html = renderPage(page, body);
    const dest = path.join(OUT, page.out);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, html);
    const group = nav.find((g) => g.items.some((i) => i.rel === rel));
    searchIndex.push({
      title: page.title,
      url: page.out,
      section: group ? group.heading : '',
      text: stripTags(body.replace(/<(h[1-4]|p|li|tr|div)[ >]/g, ' <$1 ')).replace(/\s+/g, ' ').trim()
    });
  }
  fs.writeFileSync(path.join(OUT, 'search.json'), JSON.stringify(searchIndex));
  for (const asset of ['help.css', 'help.js']) {
    fs.writeFileSync(path.join(OUT, asset), read(path.join(ASSETS, asset)));
  }
  if (fs.existsSync(IMAGES)) fs.cpSync(IMAGES, path.join(OUT, 'images'), { recursive: true });
}

// ---------- checks on the generated site ----------
function check() {
  if (errors.length) return;
  const outPages = new Set([...pages.values()].map((p) => p.out));
  const ids = new Map();
  const files = [...outPages];
  for (const out of files) {
    const html = fs.readFileSync(path.join(OUT, out), 'utf8');
    ids.set(out, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }

  for (const out of files) {
    const html = fs.readFileSync(path.join(OUT, out), 'utf8');
    const where = `help/${out}`;

    if (html.includes('—')) fail(`${where}: contains an em-dash`);
    if (/<!--/.test(html)) fail(`${where}: contains an HTML comment`);
    if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(html)) fail(`${where}: inline <script>`);
    if (/<[^>]+\son[a-z]+\s*=/i.test(html)) fail(`${where}: inline event handler`);
    if (/<[^>]+\sstyle\s*=/i.test(html)) fail(`${where}: inline style attribute (CSP)`);
    for (const m of html.matchAll(/<(script|img|iframe|source|video|audio)\b[^>]*\ssrc="([^"]*)"/gi)) {
      if (isExternal(m[2])) fail(`${where}: external ${m[1]} src ${m[2]}`);
    }
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const rel = (m[0].match(/rel="([^"]*)"/) || [])[1];
      const href = (m[0].match(/href="([^"]*)"/) || [])[1] || '';
      if (rel === 'stylesheet' && isExternal(href)) fail(`${where}: external stylesheet ${href}`);
    }
    if (/@import|url\(\s*['"]?https?:/i.test(html)) fail(`${where}: external resource in markup`);

    for (const m of html.matchAll(/<(?:a|link|script|img)\b[^>]*\s(?:href|src)="([^"]*)"/gi)) {
      let href = m[1].replace(/&amp;/g, '&');
      if (!href || isExternal(href)) continue;
      if (href === '/') continue; // the app
      let targetFile;
      let hash = '';
      if (href.startsWith('#')) {
        targetFile = out;
        hash = href.slice(1);
      } else {
        const [filePart, h] = href.split('#');
        hash = h || '';
        if (filePart.startsWith('/')) {
          if (!filePart.startsWith('/help/')) { fail(`${where}: link outside help ${href}`); continue; }
          targetFile = filePart.slice('/help/'.length) || 'index.html';
        } else {
          targetFile = path.posix.normalize(path.posix.join(path.posix.dirname(out), filePart));
        }
      }
      const exists = outPages.has(targetFile) || fs.existsSync(path.join(OUT, targetFile));
      if (!exists) { fail(`${where}: broken link ${href}`); continue; }
      if (hash && ids.has(targetFile) && !ids.get(targetFile).has(hash)) fail(`${where}: broken anchor ${href}`);
    }
  }

  for (const asset of ['help.css', 'help.js']) {
    const text = fs.readFileSync(path.join(OUT, asset), 'utf8');
    if (/https?:\/\//.test(text)) fail(`help/${asset}: contains an external URL`);
    if (text.includes('—')) fail(`help/${asset}: contains an em-dash`);
  }
}

build();
check();

if (errors.length) {
  console.error(`build-help failed with ${errors.length} problem(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`Built ${pages.size} help pages into help/ (plus help.css, help.js, search.json).`);
