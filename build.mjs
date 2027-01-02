// Builds the gallery: reads originals from ./photos, writes the finished site to ./dist.
// Renders are cached in ./.cache by content hash, so only new photos are processed.
import sharp from 'sharp';
import { readdir, readFile, writeFile, mkdir, rm, copyFile, stat, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'photos');
const CACHE = path.join(ROOT, '.cache');
const OUT = path.join(ROOT, 'dist');
const cfg = JSON.parse(await readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
const WIDTHS = [...(cfg.widths ?? [640, 1280, 2048, 3072])].sort((a, b) => a - b);
const QUALITY = cfg.quality ?? 72;
const FALLBACK_W = 2048;
const EFFORT = cfg.effort ?? 2; // AVIF encoder effort 0–9: higher = slightly smaller files, much slower builds
const SITE = (cfg.siteUrl ?? '').replace(/\/$/, '');
const AUTHOR = cfg.author ?? '';
const COPY = cfg.copyright ?? (AUTHOR ? `© ${AUTHOR}` : '');
const SETTINGS = JSON.stringify({ WIDTHS, QUALITY, FALLBACK_W, AUTHOR, COPY, v: 2 });
const IMAGE = /\.(jpe?g|png|tiff?|webp|avif)$/i;

const exists = p => access(p).then(() => true, () => false);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Filename → alt text. "leica-m6-tri-x-broad-street.jpg" → "Leica m6 tri x broad street".
// Camera-style names (IMG_1234, DSCF0042, L1001234, 0042) fall back to defaultAlt.
function altFrom(name) {
  const stem = name.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+(?=\D)/, ''); // drop a leading "01-" order prefix
  // Words that say something: letters only, 3+ long, not editing leftovers. Camera and scan
  // numbers (IMG_1234, L1008961, _88A3530-Edit, 27665_09) have none, so they get defaultAlt.
  const NOISE = /^(img|dsc|dscf|dscn|pxl|edit|edited|positive|negative|neg|pos|copy|final|scan|scanned|print|bw|version|crop|export|raw|photo|image)$/i;
  const words = stem.split(/[\s._-]+/).filter(w => /^[a-z]{3,}$/i.test(w) && !NOISE.test(w));
  if (!words.length) return cfg.defaultAlt ?? '';
  const t = words.join(' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const slugify = s => {
  let t = s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
  if (t.length > 60) t = t.slice(0, 61).replace(/-[^-]*$/, ''); // cut at a whole word
  return t.replace(/^-|-$/g, '') || 'photo';
};

function addedAt(file) {
  try {
    const out = execFileSync('git', ['log', '--diff-filter=A', '--follow', '--format=%ct', '--', file],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').pop();
    if (out) return Number(out) * 1000;
  } catch {}
  return null;
}

async function render(file) {
  const buf = await readFile(file);
  const hash = createHash('sha1').update(buf).update(SETTINGS).digest('hex').slice(0, 10);
  const dir = path.join(CACHE, hash);
  const metaFile = path.join(dir, 'meta.json');
  if (await exists(metaFile)) return JSON.parse(await readFile(metaFile, 'utf8'));

  const m = await sharp(buf, { limitInputPixels: false }).metadata();
  const { width: W, height: H } = m.autoOrient ?? m; // size after EXIF rotation
  const sizes = WIDTHS.filter(w => w < W);
  sizes.push(Math.min(W, WIDTHS.at(-1)));
  const uniq = [...new Set(sizes)];
  // Camera EXIF (and GPS) is stripped; only authorship and copyright are written into each file.
  const exif = { IFD0: { Artist: AUTHOR, Copyright: COPY } };
  const base = w => sharp(buf, { failOn: 'none', limitInputPixels: false }).rotate()
    .resize({ width: w, kernel: 'lanczos3' }).keepIccProfile().withExif(exif);

  await mkdir(dir, { recursive: true });
  for (const w of uniq) {
    await base(w).avif({ quality: QUALITY, effort: EFFORT, chromaSubsampling: '4:4:4' }).toFile(path.join(dir, `${w}.avif`));
  }
  const fw = Math.min(FALLBACK_W, W);
  await base(fw).jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(path.join(dir, `${fw}.jpg`));

  const meta = { h: hash, w: W, ht: H, s: uniq, f: fw };
  await writeFile(metaFile, JSON.stringify(meta));
  return meta;
}

// ---- collect + render
// descriptions.txt: one "filename: what's in the photo" per line; # starts a comment.
// A listed photo uses its line for alt text and image URLs; others fall back to the filename.
const DESC = new Map();
if (await exists(path.join(ROOT, 'descriptions.txt'))) {
  for (const line of (await readFile(path.join(ROOT, 'descriptions.txt'), 'utf8')).split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const at = t.search(/\.(jpe?g|png|tiff?|webp|avif)\s*:/i);
    if (at < 0) continue;
    const colon = t.indexOf(':', at);
    const file = t.slice(0, colon).trim().toLowerCase();
    // "scene and place | camera, film": the part before | also names the image file
    const [scene, gear] = t.slice(colon + 1).split('|').map(x => x.trim());
    const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
    if (scene) DESC.set(file, { alt: cap(scene) + (gear ? '. ' + cap(gear) : ''), slug: scene, scene: cap(scene), gear: gear ? cap(gear) : '' });
  }
}

const files = (await exists(SRC) ? await readdir(SRC) : [])
  .filter(f => IMAGE.test(f) && !f.startsWith('.')).map(f => path.join(SRC, f));

const items = [];
for (const [i, file] of files.entries()) {
  const t0 = Date.now();
  const meta = await render(file);
  const name = path.basename(file);
  const added = addedAt(file) ?? (await stat(file)).mtimeMs;
  const d = DESC.get(name.toLowerCase());
  const alt = d?.alt ?? altFrom(name);
  items.push({ ...meta, name, added, alt, scene: d?.scene ?? alt, gear: d?.gear ?? '', slug: `${slugify(d?.slug ?? alt)}-${meta.h.slice(0, 6)}` });
  console.log(`[${i + 1}/${files.length}] ${name} ${Date.now() - t0}ms`);
}
const order = cfg.order ?? 'newest';
items.sort((a, b) =>
  order === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true }) :
  order === 'oldest' ? a.added - b.added || a.name.localeCompare(b.name) :
  b.added - a.added || a.name.localeCompare(b.name));

// ---- write files (named for search: /p/leica-m6-broad-street-3fa1c2-2048.avif)
await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'p'), { recursive: true });
const u = (it, w, ext) => `p/${it.slug}-${w}.${ext}`;
for (const it of items) {
  for (const w of it.s) await copyFile(path.join(CACHE, it.h, `${w}.avif`), path.join(OUT, u(it, w, 'avif')));
  await copyFile(path.join(CACHE, it.h, `${it.f}.jpg`), path.join(OUT, u(it, it.f, 'jpg')));
}

// ---- markup (server-rendered so crawlers see every image)
const srcset = it => it.s.map(w => `${u(it, w, 'avif')} ${w}w`).join(', ');
const slides = items.map((it, i) => {
  const a = it.w / it.ht, sizes = `min(100vw, ${Math.ceil(a * 100)}vh)`, eager = i < 2;
  return `<div class="slide" id="${i + 1}" data-s="${esc(it.slug)}"><picture><source type="image/avif" sizes="${sizes}" srcset="${esc(srcset(it))}">` +
    `<img src="${u(it, it.f, 'jpg')}" sizes="${sizes}" width="${it.w}" height="${it.ht}" alt="${esc(it.alt)}" decoding="async" ` +
    `${eager ? (i === 0 ? 'fetchpriority="high"' : '') : 'loading="lazy"'} draggable="false"></picture></div>`;
}).join('\n');
const cells = items.map((it, i) => {
  const a = it.w / it.ht, sizes = `${Math.ceil(a * 240)}px`;
  return `<button class="cell" style="--a:${a.toFixed(4)}" data-i="${i}" aria-label="${i + 1}"><picture>` +
    `<source type="image/avif" sizes="${sizes}" data-srcset="${esc(srcset(it))}">` +
    `<img data-src="${u(it, it.f, 'jpg')}" width="${it.w}" height="${it.ht}" alt="" decoding="async" draggable="false"></picture></button>`;
}).join('\n');

const abs = p => (SITE ? `${SITE}/${p}` : p);
const og = items[0] ? abs(u(items[0], items[0].f, 'jpg')) : '';
const person = { '@type': 'Person', name: AUTHOR, ...(SITE && { url: SITE }), ...(cfg.sameAs?.length && { sameAs: cfg.sameAs }),
  ...(cfg.location && { homeLocation: { '@type': 'Place', name: cfg.location } }), jobTitle: 'Photographer' };
const ld = {
  '@context': 'https://schema.org', '@type': 'ImageGallery',
  name: cfg.title, description: cfg.description, ...(SITE && { url: SITE + '/' }),
  keywords: (cfg.keywords ?? []).join(', '), inLanguage: 'en', author: person, creator: person,
  image: items.map(it => ({ '@type': 'ImageObject', contentUrl: abs(u(it, it.f, 'jpg')), width: it.w, height: it.ht,
    name: it.alt, creator: { '@type': 'Person', name: AUTHOR }, creditText: AUTHOR, copyrightNotice: COPY,
                                license: 'https://michaelsimonphoto.com/contact', acquireLicensePage: 'https://michaelsimonphoto.com/contact',
    uploadDate: new Date(it.added).toISOString().slice(0, 10) }))
};
const head = [
  `<title>${esc(cfg.title)}</title>`,
  `<meta name="description" content="${esc(cfg.description)}">`,
  `<meta name="author" content="${esc(AUTHOR)}">`,
  `<meta name="keywords" content="${esc((cfg.keywords ?? []).join(', '))}">`,
  SITE && `<link rel="canonical" href="${SITE}/">`,
  SITE && `<link rel="alternate" type="application/rss+xml" title="${esc(cfg.title)}" href="${SITE}/feed.xml">`,
  `<meta property="og:type" content="website">`,
  `<meta property="og:title" content="${esc(cfg.title)}">`,
  `<meta property="og:description" content="${esc(cfg.description)}">`,
  SITE && `<meta property="og:url" content="${SITE}/">`,
  og && `<meta property="og:image" content="${og}">`,
  og && `<meta property="og:image:alt" content="${esc(items[0].alt)}">`,
  `<meta name="twitter:card" content="summary_large_image">`,
  og && `<link rel="preload" as="image" type="image/avif" imagesrcset="${esc(srcset(items[0]))}" imagesizes="min(100vw, ${Math.ceil(items[0].w / items[0].ht * 100)}vh)">`,
  /^[a-z0-9-]+$/i.test(cfg.goatcounter ?? '') && `<script data-goatcounter="https://${cfg.goatcounter}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>`,
  `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`
].filter(Boolean).join('\n');

const html = (await readFile(path.join(ROOT, 'src', 'index.html'), 'utf8'))
  .replace('<!--HEAD-->', () => head)
  .replace('<!--SLIDES-->', () => slides)
  .replace('<!--CELLS-->', () => cells)
  .replace('<!--CREDIT-->', () => cfg.credit ? `<p id="credit">${esc(cfg.credit)}</p>` : '')
  .replace('__PROTECT__', cfg.protect !== false ? '1' : '0')
  // address is split so it never appears whole in the page source (keeps scrapers away)
  .replace('__MAIL__', cfg.email?.includes('@') ? JSON.stringify(cfg.email.split('@')) : 'null');
await writeFile(path.join(OUT, 'index.html'), html);

// ---- robots + image sitemap
// Search engines and AI *search* tools (which link back) are welcome; crawlers that collect
// photos to train AI models are asked to stay out.
const NO_TRAINING = ['GPTBot', 'Google-Extended', 'Applebot-Extended', 'ClaudeBot', 'anthropic-ai', 'CCBot',
  'meta-externalagent', 'FacebookBot', 'Bytespider', 'cohere-training-data-crawler', 'cohere-ai', 'Diffbot',
  'ImagesiftBot', 'Omgilibot', 'Timpibot', 'AI2Bot', 'PanguBot', 'Kangaroo Bot', 'img2dataset'];
await writeFile(path.join(OUT, 'robots.txt'),
  NO_TRAINING.map(b => `User-agent: ${b}\nDisallow: /\n`).join('\n') +
  `\nUser-agent: *\nAllow: /\n${SITE ? `Sitemap: ${SITE}/sitemap.xml\n` : ''}`);
if (SITE) {
  const last = items.length ? new Date(Math.max(...items.map(i => i.added))).toISOString().slice(0, 10) : '';
  await writeFile(path.join(OUT, 'sitemap.xml'),
`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url><loc>${SITE}/</loc>${last ? `<lastmod>${last}</lastmod>` : ''}
${items.map(it => `    <image:image><image:loc>${esc(abs(u(it, it.f, 'jpg')))}</image:loc></image:image>`).join('\n')}
  </url>
</urlset>
`);
}
// ---- RSS feed: newest photos first, each linking to its own frame on the site
if (SITE) {
  const cdata = t => String(t).replace(/]]>/g, ']]]]><![CDATA[>');
  const feedItems = [...items].sort((a, b) => b.added - a.added).slice(0, 50).map(it => {
    const img = abs(u(it, it.f, 'jpg'));
    const html = `<p><a href="${SITE}/#${it.slug}"><img src="${esc(img)}" alt="${esc(it.alt)}" width="${it.f}" height="${Math.round(it.f * it.ht / it.w)}"></a></p>` +
      (it.gear ? `<p>${esc(it.gear)}</p>` : '');
    return `  <item>
    <title>${esc(it.scene)}</title>
    <link>${SITE}/#${it.slug}</link>
    <guid isPermaLink="false">${it.slug}</guid>
    <pubDate>${new Date(it.added).toUTCString()}</pubDate>
    <description><![CDATA[${cdata(html)}]]></description>
    <enclosure url="${esc(img)}" type="image/jpeg" length="0"/>
  </item>`;
  }).join('\n');
  await writeFile(path.join(OUT, 'feed.xml'),
`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${esc(cfg.title)}</title>
  <link>${SITE}/</link>
  <description>${esc(cfg.description)}</description>
  <language>en</language>
  <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
${feedItems}
</channel>
</rss>
`);
}
await writeFile(path.join(OUT, '.nojekyll'), '');
if (await exists(path.join(ROOT, 'CNAME'))) await copyFile(path.join(ROOT, 'CNAME'), path.join(OUT, 'CNAME'));
console.log(`Built ${items.length} photos → dist/`);
