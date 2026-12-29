'use strict';
/*
  مكتبة سوفتات — prototype server
  Zero dependencies: Node 18+ only.
  Serves the PWA shell, the catalog API, download counting, and the admin upload path.
*/
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
const DB_FILE = path.join(DATA, 'db.json');
// عدّاد الزيارات: يعمل على الخادم نفسه، بدون أي خدمة خارجية
const analytics = require('./analytics')({ dataDir: DATA });
const TAXONOMY_FILE = path.join(DATA, 'taxonomy.json');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
// Prototype gate. On a real deploy this must be replaced by real accounts.
const ADMIN_PASSWORD_FROM_ENV = Boolean(process.env.ADMIN_PASSWORD);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
// scoped token: upload only (bulk import). No login, no delete, no metadata writes.
const UPLOAD_TOKEN = process.env.UPLOAD_TOKEN || '';
const MAX_UPLOAD = 200 * 1024 * 1024;

fs.mkdirSync(UPLOADS, { recursive: true });

/* ------------------------------- data layer ------------------------------- */

function readDB() {
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
function writeDB(db) {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
let db = readDB();
function save() { writeDB(db); }

// Brands and their model lists live in data/taxonomy.json so the catalog grows by editing data only.
// Models that exist on files but are missing from the taxonomy are kept, so an upload never hides.
function mergeTaxonomy() {
  let tax;
  try { tax = JSON.parse(fs.readFileSync(TAXONOMY_FILE, 'utf8')); } catch (_) { return 0; }
  if (!Array.isArray(tax)) return 0;
  let changed = 0;
  for (const t of tax) {
    if (!t || !t.id) continue;
    let b = db.brands.find((x) => x.id === t.id);
    if (!b) { b = { id: t.id }; db.brands.push(b); changed++; }
    for (const k of ['ar', 'en', 'tagline', 'color', 'order']) {
      if (t[k] !== undefined && b[k] !== t[k]) { b[k] = t[k]; changed++; }
    }
    if (JSON.stringify(b.attrs || null) !== JSON.stringify(t.attrs || null)) { b.attrs = t.attrs; changed++; }
    const models = Array.isArray(t.models) ? t.models.slice() : [];
    for (const f of db.files) if (f.brand === b.id && f.model && !models.includes(f.model)) models.push(f.model);
    if (JSON.stringify(b.models || []) !== JSON.stringify(models)) { b.models = models; changed++; }
  }
  if (changed) save();
  return changed;
}

/* ------------------------------- helpers --------------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar'
};

/* text responses go out gzipped: the catalog alone is 4.6 MB raw */
function wantsGzip(req) {
  return /\bgzip\b/.test(String((req && req.headers && req.headers['accept-encoding']) || ''));
}
function writeMaybeGzip(res, code, body, headers) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  const h = Object.assign({ Vary: 'Accept-Encoding' }, headers);
  if (buf.length > 1024 && wantsGzip(res.req)) {
    const gz = zlib.gzipSync(buf, { level: 6 });
    h['Content-Encoding'] = 'gzip';
    h['Content-Length'] = gz.length;
    res.writeHead(code, h);
    return res.end(gz);
  }
  h['Content-Length'] = buf.length;
  res.writeHead(code, h);
  res.end(buf);
}
function sendJSON(res, code, obj) {
  writeMaybeGzip(res, code, JSON.stringify(obj), {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return bytes + ' بايت';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' كيلو';
  return (bytes / (1024 * 1024)).toFixed(1) + ' ميجا';
}

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function brandById(id) {
  return db.brands.find((b) => b.id === id);
}

function publicFile(f) {
  const brand = brandById(f.brand) || { ar: f.brand, en: f.brand };
  return {
    id: f.id,
    brand: f.brand,
    brandAr: brand.ar,
    brandEn: brand.en,
    model: f.model,
    type: f.type,
    title: f.title,
    version: f.version || '',
    date: f.date,
    hidden: !!f.hidden,
    size: f.size,
    sizeLabel: formatSize(f.size),
    notes: f.notes || '',
    downloads: f.downloads || 0,
    daily: f.daily || {},
    attrs: f.attrs || null,
    featured: !!f.featured,
    demo: !!f.demo,
    href: f.href || '',
    via: f.via || '',
    original: f.original || ''
  };
}

function catalog() {
  const allFiles = db.files.map(publicFile);
  const files = allFiles.filter((f) => !f.demo);
  const visible = files.filter((f) => !f.hidden);
  // allBrands carries the whole taxonomy (for the admin), brands only what has files.
  const allBrands = db.brands
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((b) => {
      const mine = visible.filter((f) => f.brand === b.id);
      const fileModels = [...new Set(mine.map((f) => f.model).filter(Boolean))];
      return {
        id: b.id,
        ar: b.ar,
        en: b.en,
        tagline: b.tagline || '',
        color: b.color || '#00D3A7',
        attrs: Array.isArray(b.attrs) ? b.attrs : [],
        count: mine.length,
        models: fileModels,
        allModels: [...new Set([...(Array.isArray(b.models) ? b.models : []), ...fileModels])],
        downloads: mine.reduce((s, f) => s + f.downloads, 0)
      };
    });
  const brands = allBrands.filter((b) => b.count > 0);
  const stats = {
    files: visible.length,
    brands: brands.length,
    models: allBrands.reduce((sum, b) => sum + b.models.length, 0),
    downloads: visible.reduce((s, f) => s + f.downloads, 0)
  };
  // public site block: never let a stored credential reach the wire
  const siteSrc = db.site || {};
  const site = {};
  for (const [k, v] of Object.entries(siteSrc)) {
    if (/pass|secret|token|key|credential/i.test(k)) continue;
    site[k] = v;
  }
  return { brands, allBrands, files, allFiles, stats, site };
}

// drop legacy stored credentials from the data file; auth only uses env vars
function scrubSecrets() {
  // Remove legacy PLAINTEXT secrets that older versions kept on the site object.
  // Hashed credentials (adminPasswordHash, uploadTokenHash) and sessionSecret must
  // survive: an earlier version of this function deleted them on every boot, which
  // silently reset admin auth and logged every account out on each deploy.
  db = readDB();
  let changed = false;
  if (db.site && typeof db.site === 'object') {
    for (const k of Object.keys(db.site)) {
      if (k === 'sessionSecret' || /Hash$/.test(k)) continue;
      if (/pass|secret|token|key|credential/i.test(k)) { delete db.site[k]; changed = true; }
    }
  }
  if (changed) save();
}

// admin password: a scrypt hash stored in the data file wins over the env value,
// so the password can be rotated without touching the hosting dashboard.
function hashAdminPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return 'scrypt$' + salt + '$' + key;
}

function checkPasswordFor(u, pw) {
  if (!u || !pw) return false;
  const stored = String(u.hash || '');
  if (!stored.startsWith('scrypt$')) return false;
  const [, salt, key] = stored.split('$');
  const test = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  const a = Buffer.from(key, 'hex');
  const b = Buffer.from(test, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function checkAdminPassword(pw) {
  if (!pw) return false;
  const stored = (db.site && db.site.adminPasswordHash) || '';
  if (stored.startsWith('scrypt$')) {
    const [, salt, key] = stored.split('$');
    const test = crypto.scryptSync(String(pw), salt, 32).toString('hex');
    const a = Buffer.from(key, 'hex');
    const b = Buffer.from(test, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return String(pw) === ADMIN_PASSWORD;
}

/* ---- personal accounts: username + password, sessions, rate limit ---- */
const LOGIN_FAILS = new Map();
function loginBlocked(ip) {
  const r = LOGIN_FAILS.get(ip);
  return Boolean(r && r.until && r.until > Date.now());
}
function noteLoginFail(ip) {
  const r = LOGIN_FAILS.get(ip) || { n: 0, until: 0 };
  r.n += 1;
  if (r.n >= 5) { r.until = Date.now() + 15 * 60 * 1000; r.n = 0; }
  LOGIN_FAILS.set(ip, r);
}
function userByName(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  const list = (db.site && db.site.users) || [];
  return list.find((u) => u.u === key) || null;
}
function makeSession(user) {
  db = readDB();
  db.site = db.site || {};
  const now = Date.now();
  db.site.sessions = (db.site.sessions || []).filter((x) => x.exp > now).slice(-20);
  const token = crypto.randomBytes(24).toString('hex');
  db.site.sessions.push({ t: token, u: user, exp: now + 30 * 24 * 3600 * 1000 });
  writeDB(db);
  return token;
}
function personFromToken(token) {
  if (!token) return null;
  const list = (db.site && db.site.sessions) || [];
  const hit = list.find((x) => x.t === token && x.exp > Date.now());
  return hit ? hit.u : null;
}
function authOK(req) {
  const token = req.headers['x-admin-token'] || '';
  if (!token) return false;
  db = readDB();
  if (personFromToken(token)) return true;     // a signed-in person
  return checkAdminPassword(token);            // the maintenance credential
}

// uploads may authenticate with the scoped upload token; nothing else may
function uploadTokenMatches(token) {
  if (!token) return false;
  const stored = (db.site && db.site.uploadTokenHash) || '';
  if (stored) {
    const test = crypto.createHash('sha256').update(String(token)).digest('hex');
    return test === stored;
  }
  return Boolean(UPLOAD_TOKEN) && token === UPLOAD_TOKEN;
}

function uploadAuthOK(req) {
  const token = req.headers['x-admin-token'] || '';
  if (!token) return false;
  db = readDB();
  if (checkAdminPassword(token)) return true;
  return uploadTokenMatches(token);
}


/* ---------------------------------- seo ----------------------------------- */
const SITE_URL = (process.env.SITE_URL || 'https://mktabetsoftat-production.up.railway.app').replace(/\/+$/, '');
const SITE_NAME = 'مكتبة سوفتات';
const SITE_TAGLINE = 'سوفت وملفات قنوات الرسيفرات';
const OG_IMAGE = SITE_URL + '/og.png';
const GUIDES = require('./content/guides.json');
const NILESAT = require('./content/nilesat.json');
const GUIDEFILES = require('./content/guide-files.json');
const SUPPORT = require('./content/support.json');
const CHANNELS = ['https://t.me/MaktabetSoftat', 'https://whatsapp.com/channel/0029VbDMV7U96H4KPjAc8m09'];
function orgLd() {
  return { '@type': 'Organization', name: SITE_NAME, alternateName: 'MktabetSoftat',
    url: SITE_URL + '/', logo: SITE_URL + '/icons/icon-192.png', sameAs: CHANNELS };
}
let __indexTpl = null;
function indexTemplate() {
  if (__indexTpl == null) __indexTpl = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  return __indexTpl;
}
const xh = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trimTo = (v, n) => { const t = String(v || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };

const ogImg = (slug) => SITE_URL + '/og/' + slug + '.png';

function headBlock(o) {
  const ld = o.jsonld ? '<script type="application/ld+json">' + JSON.stringify(o.jsonld).replace(/</g, '\\u003c') + '</script>' : '';
  return [
    '<title>' + xh(o.title) + '</title>',
    '<meta name="description" content="' + xh(o.desc) + '">',
    '<link rel="canonical" href="' + xh(o.canonical) + '">',
    '<link rel="alternate" hreflang="ar" href="' + xh(o.altAr || o.canonical) + '">',
    '<link rel="alternate" hreflang="en" href="' + xh(o.altEn || o.canonical) + '">',
    '<link rel="alternate" hreflang="x-default" href="' + xh(o.altAr || o.canonical) + '">',
    '<meta name="robots" content="' + (o.noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large') + '">',
    '<meta property="og:type" content="' + (o.ogType || 'website') + '">',
    '<meta property="og:site_name" content="' + xh(SITE_NAME) + '">',
    '<meta property="og:locale" content="' + (o.lang === 'en' ? 'en_US' : 'ar_EG') + '">',
    '<meta property="og:title" content="' + xh(o.title) + '">',
    '<meta property="og:description" content="' + xh(o.desc) + '">',
    '<meta property="og:url" content="' + xh(o.canonical) + '">',
    '<meta property="og:image" content="' + xh(o.image || OG_IMAGE) + '">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + xh(SITE_NAME + ' — ' + SITE_TAGLINE) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + xh(o.title) + '">',
    '<meta name="twitter:description" content="' + xh(o.desc) + '">',
    '<meta name="twitter:image" content="' + xh(o.image || OG_IMAGE) + '">',
    ld
  ].join('\n');
}

function sendPage(res, status, head, lang, body, opts) {
  const paused = isPaused() && !(opts && opts.noBanner);
  let html = indexTemplate().replace(/<!--SEO:HEAD-->[\s\S]*?<!--\/SEO:HEAD-->/, '<!--SEO:HEAD-->\n' + head + '\n<!--/SEO:HEAD-->');
  if (body) html = html.replace('<main id="app" class="wrap"></main>', '<main id="app" class="wrap">' + body + '</main>');
  if (lang === 'en') {
    html = html.replace('<html lang="ar" dir="rtl">', '<html lang="en" dir="ltr">');
    // the shell's masthead and tab bar keep real paths, prefixed for the English tree
    html = html.replace(/<header class="mast">[\s\S]*?<\/header>/, (m) => m.replace(/href="\/(?!\/)/g, 'href="/en/'));
    html = html.replace(/<nav class="tabs"[\s\S]*?<\/nav>/, (m) => m.replace(/href="\/(?!\/)/g, 'href="/en/'));
  }
  if (paused) html = html.replace('<main id="app" class="wrap">', pauseBannerHtml(lang === 'en') + '<main id="app" class="wrap">');
  writeMaybeGzip(res, status, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
}


/* ------------------------------ guides ----------------------------------- */
const GUIDE_TARGETS = {
  channels: { hub: '/type/channels' },
  '1506': { model: '1506' },
  gx6605: { model: 'GX6605' },
  ali: { model: 'ALI' },
  senator: { brand: 'senator' },
  tiger: { brand: 'tiger' }
};
function guideLinks(g) {
  const d = readDB();
  const vis = visibleFiles(d);
  const t = GUIDE_TARGETS[g.slug] || {};
  const out = { brand: null, models: [], hub: t.hub || '/type/channels' };
  if (t.brand) {
    const b = d.brands.find((x) => x.id === t.brand);
    if (b) out.brand = { id: b.id, ar: b.ar, en: b.en, count: vis.filter((f) => f.brand === b.id).length };
  }
  let pool = vis;
  if (t.brand) pool = pool.filter((f) => f.brand === t.brand);
  if (t.model) {
    const q = String(t.model).toUpperCase();
    pool = pool.filter((f) => String(f.model || '').toUpperCase().indexOf(q) !== -1);
  }
  const counts = new Map();
  for (const f of pool) {
    const key = f.brand + '|' + f.model;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  out.models = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([key, n]) => { const parts = key.split('|'); return { brand: parts[0], model: parts[1], n }; });
  return out;
}

function guideLinkify(text, isEn) {
  return xh(text).replace(/\[\[a:([^|\]]+)\|([^\]]+)\]\]/g, (m, p, label) =>
    '<a href="' + (isEn ? '/en' : '') + p + '">' + label + '</a>');
}
function guideBlocks(blocks, isEn) {
  return (blocks || []).map((b) => {
    if (b.t === 'ul') return '<ul>' + b.items.map((i) => '<li>' + guideLinkify(i, isEn) + '</li>').join('') + '</ul>';
    if (b.t === 'ol') return '<ol>' + b.items.map((i) => '<li>' + guideLinkify(i, isEn) + '</li>').join('') + '</ol>';
    return '<p>' + guideLinkify(b.text, isEn) + '</p>';
  }).join('');
}
/* صفحات الشيبست: الناس بتدوّر بـ«سوفت أوفلاين 2507L» مش باسم الماركة */
const CHIPSETS = {
  '2507l': { needle: '2507l', ar: 'سوفت أوفلاين 2507L', en: '2507L offline firmware', path: '/offline/2507l' },
  '1506': { needle: '1506', ar: 'سوفت 1506TV و1506HV', en: '1506TV & 1506HV firmware', path: '/1506', top: true }
};

function chipsetFiles(key) {
  const cfg = CHIPSETS[key];
  if (!cfg) return null;
  const d = readDB();
  const vis = visibleFiles(d).filter((f) => (String(f.model || '') + ' ' + String(f.title || '')).toLowerCase().indexOf(cfg.needle) !== -1);
  return { cfg, files: vis.sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))) };
}

function chipsetHtml(key, isEn) {
  const got = chipsetFiles(key);
  if (!got) return '';
  const L = (p) => (isEn ? '/en' : '') + p;
  const groups = new Map();
  for (const f of got.files) {
    if (!groups.has(f.brand)) groups.set(f.brand, []);
    groups.get(f.brand).push(f);
  }
  const rows = Array.from(groups.entries()).map(([bid, list]) => {
    const b = brandById(bid) || { ar: bid, en: bid };
    return '<h2>' + xh(isEn ? (b.en || b.ar) : b.ar) + ' (' + list.length + ')</h2><ul class="chiplist">'
      + list.map((f) => '<li><a href="' + L('/f/' + encodeURIComponent(f.id)) + '">' + xh(f.title) + '</a>'
          + ' <span>' + xh(f.date || '') + '</span></li>').join('') + '</ul>';
  }).join('');
  const up = got.cfg.top
    ? '<a href="' + L('/type/software') + '">' + (isEn ? 'Receiver software' : 'سوفت الرسيفرات') + '</a>'
    : '<a href="' + L('/offline') + '">' + (isEn ? 'Offline' : 'أوفلاين') + '</a>';
  return '<nav class="crumbs"><a href="' + L('/') + '">' + (isEn ? 'Home' : 'الرئيسية') + '</a> · ' + up + ' · ' + xh(isEn ? got.cfg.en : got.cfg.ar) + '</nav>'
    + '<article class="guide"><h1>' + xh(isEn ? got.cfg.en : got.cfg.ar) + '</h1>'
    + '<p class="deck">' + (got.cfg.top
      ? (isEn
        ? 'Every 1506 family file in the library, grouped by brand: 1506T, 1506G, 1506TV, 1506HV and 1506C. Pick your model and download.'
        : 'كل ملفات عيلة 1506 اللي في المكتبة، مجموعة بالموديل: 1506T و1506G و1506TV و1506HV و1506C. اختار موديلك ونزّل.')
      : (isEn
        ? 'Every file in the library on the 2507L chipset, newest first. These are full offline files, so the receiver works without a subscription card.'
        : 'كل ملفات المكتبة اللي على شيبست 2507L، الأحدث الأول. دي ملفات أوفلاين كاملة، يعني الرسيفر بيشتغل من غير كارت اشتراك.')) + '</p>'
    + '<p class="nilesat-updated">' + (isEn ? 'Files: ' : 'عدد الملفات: ') + got.files.length + '</p>'
    + rows
    + '<section class="guide-rel"><h2>' + (isEn ? 'Useful pages' : 'صفحات مفيدة') + '</h2><ul>'
    + '<li><a href="' + L('/offline') + '">' + (isEn ? 'All offline files' : 'كل ملفات الأوفلاين') + '</a></li>'
    + '<li><a href="' + L('/guide/ali') + '">' + (isEn ? 'How to update an ALI receiver' : 'طريقة تحديث رسيفر ALI') + '</a></li>'
    + '<li><a href="' + L('/loaders') + '">' + (isEn ? 'Loaders' : 'اللودرات') + '</a></li>'
    + '</ul></section></article>';
}

function nilesatOnSite() {
  const d = readDB();
  return visibleFiles(d)
    .filter((f) => f.type === 'channels' && /نايل سات|متحرك|nile/i.test(String(f.title || '') + ' ' + String(f.model || '')))
    .sort((a, b) => ((b.downloads || 0) - (a.downloads || 0)) || String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 4);
}
function nilesatSite() {
  const d = readDB();
  const vis = visibleFiles(d).filter((f) => f.type === 'channels');
  const counts = new Map();
  let newest = '';
  for (const f of vis) {
    const key = f.brand + '|' + f.model;
    counts.set(key, (counts.get(key) || 0) + 1);
    if ((f.date || '') > newest) newest = f.date || '';
  }
  const models = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([k, n]) => { const q = k.split('|'); return { brand: q[0], model: q[1], n }; });
  return { count: vis.length, newest, models };
}

function nilesatHtml(isEn) {
  const L = (p) => (isEn ? '/en' : '') + p;
  const crumb = '<nav class="crumbs"><a href="' + L('/') + '">' + (isEn ? 'Home' : 'الرئيسية') + '</a> · <a href="' + L('/type/channels') + '">'
    + (isEn ? 'Channel files' : 'ملفات القنوات') + '</a> · ' + (isEn ? 'Nile Sat 2026' : 'نايل سات 2026') + '</nav>';
  const card = (it) => '<article class="dl-card"><h3>' + xh(it.title) + '</h3>'
    + '<p class="dl-meta"><span dir="ltr">' + xh(it.file) + '</span> · <b dir="ltr">' + xh(it.mb) + '</b> ' + (isEn ? 'MB' : 'ميجا') + '</p>'
    + '<p class="dl-md5">MD5: <span dir="ltr">' + xh(it.md5) + '</span></p>'
    + '<a class="btn ink" href="' + xh(it.link) + '" target="_blank" rel="noopener nofollow">' + (isEn ? 'Download' : 'تحميل') + '</a></article>';
  const singles = NILESAT.filter((x) => x.kind === 'single');
  const bundle = NILESAT.filter((x) => x.kind === 'bundle');
  const site = nilesatSite();
  const pick = nilesatOnSite();
  const onSiteCard = (f) => '<article class="dl-card"><h3>' + xh(f.title) + '</h3>'
    + '<p class="dl-meta"><b dir="ltr">' + xh(f.sizeLabel || '') + '</b> · <span>' + xh(f.notes || '') + '</span></p>'
    + '<a class="btn ink" href="/download/' + encodeURIComponent(f.id) + '">' + (isEn ? 'Download from the site' : 'تحميل من الموقع') + '</a>'
    + '<p class="dl-alt"><a href="' + L('/f/' + encodeURIComponent(f.id)) + '">' + (isEn ? 'File details' : 'تفاصيل الملف') + '</a></p></article>';
  const onSite = '<section class="onsite-files"><h2>' + (isEn ? 'Download from the site first' : 'نزّل من الموقع الأول') + '</h2>'
    + '<p>' + (isEn
        ? 'Nile Sat channel files kept by the library itself: the download link is on this site, with no waiting page and no ads.'
        : 'ملفات قنوات نايل سات اللي المكتبة نفسها شايلاها: لينك التحميل على الموقع، من غير صفحة انتظار ولا إعلانات.') + '</p>'
    + '<div class="dl-grid">' + pick.map(onSiteCard).join('') + '</div>'
    + '<p class="nilesat-updated">' + (isEn ? 'The library carries ' : 'المكتبة فيها ') + site.count + (isEn ? ' channel files in total. ' : ' ملف قنوات إجمالًا. ')
    + '<a href="' + L('/type/channels') + '">' + (isEn ? 'Browse all of them' : 'اتفرج على الكل') + '</a></p></section>';
  const steps = '<section class="guide-steps"><h2>' + (isEn ? 'How to install it' : 'طريقة التركيب') + '</h2><ol>'
    + (isEn
      ? '<li>Format a USB stick as FAT32 and put the .bin file at its root, not inside a folder.</li><li>Unplug the receiver, insert the stick, plug it back in.</li><li>From the remote: Menu, then Expansion or USB, then Channel List, pick the file and choose Upgrade.</li><li>Wait 30 seconds to two minutes, then restart the receiver from the remote.</li>'
      : '<li>فرمت الفلاشة FAT32 وحط ملف <bdi>.bin</bdi> على الروت، مش جوه فولدر.</li><li>افصل الرسيفر من الكهربا، حط الفلاشة، ورجّع الكهربا.</li><li>من الريموت: <bdi>Menu</bdi> ثم التوسعة أو <bdi>USB</bdi> ثم ملف القنوات، اختار الملف واختار تحميل.</li><li>استنى من ٣٠ ثانية لدقيقتين، وبعدين اقفل الرسيفر وافتحه من الريموت.</li>')
    + '</ol><p><a href="' + L('/guide/channels') + '">' + (isEn ? 'The full step-by-step guide' : 'الدليل الكامل خطوة بخطوة') + '</a></p></section>';
  const updated = '<p class="nilesat-updated">' + (isEn ? 'Last updated: ' : 'آخر تحديث: ')
    + '<bdi>' + (site.newest || '') + '</bdi></p>';
  return crumb + '<article class="guide nilesat">'
    + '<h1>' + (isEn ? 'Nile Sat 2026 channel file — direct download' : 'ملف قنوات نايل سات 2026 — تحميل مباشر') + '</h1>'
    + '<p class="deck">' + (isEn
      ? 'The Nile Sat 2026 channel file, ready to load: pick the single file for your receiver first. It is small, and it is what most receivers need.'
      : 'ملف قنوات نايل سات 2026 جاهز للتركيب. اختار الملف المنفرد اللي يناسب جهازك الأول: حجمه صغير، وهو اللي بيحتاجه أغلب الأجهزة.') + '</p>'
    + updated
    + onSite
    + '<h2>' + (isEn ? 'Other copies (gofile)' : 'نسخ تانية (gofile)') + '</h2>'
    + '<p>' + (isEn
      ? 'Optional: the same Nile Sat package kept on gofile, in case you want a mirror. It opens gofile in a new tab.'
      : 'اختياري: نفس باكدج نايل سات محفوظ على gofile، لو عايز نسخة تانية. بيفتح gofile في تاب جديد.') + '</p>'
    + '<div class="dl-grid">' + singles.map(card).join('') + '</div>'
    + '<h2>' + (isEn ? 'Full package' : 'الباكدج الكامل') + '</h2>'
    + '<p>' + (isEn
      ? 'If you want everything at once: 293 channel files for all the models in one package, 208 MB.'
      : 'لو عايز كل حاجة مرة واحدة: 293 ملف قنوات لكل الموديلات في باكدج واحد، 208 ميجا.') + '</p>'
    + '<div class="dl-grid">' + bundle.map(card).join('') + '</div>'
    + '<section class="credit"><h2>' + (isEn ? 'Credit' : 'حقوق الملفات') + '</h2><p>'
    + (isEn ? 'These channel files were collected by Samir Rashwan and published by Kimo Sat; the package itself carries the same notice.'
            : 'الملفات دي جمعها <b>سمير رشوان</b> وطلعها <b>كيمو سات</b>، والباكدج نفسه فيه نفس التنويه. الحقوق لأصحابها.')
    + '</p></section>'
    + steps
    + '<p class="guide-next"><a href="' + L('/guide/channels') + '">' + (isEn ? 'How to install a channel file, step by step' : 'طريقة تركيب ملف القنوات خطوة بخطوة') + '</a></p>'
    + '</article>';
}
function supportHtml(isEn) {
  const L = (p) => (isEn ? '/en' : '') + p;
  const live = Boolean(SUPPORT.payUrl);
  const card = (t) => '<article class="dl-card sup-card">'
    + '<h3>' + xh(isEn ? t.en : t.ar) + '</h3>'
    + '<p class="sup-price"><b dir="ltr">' + t.egp + '</b> ' + (isEn ? 'EGP' : 'جنيه') + '</p>'
    + '<p class="dl-meta">' + xh(isEn ? t.line_en : t.line_ar) + '</p>'
    + (live
      ? '<a class="btn ink" href="' + xh(SUPPORT.payUrl) + '" target="_blank" rel="noopener">' + (isEn ? 'Support with ' : 'ادعم بـ') + t.egp + (isEn ? ' EGP' : ' جنيه') + '</a>'
      : '')
    + '</article>';
  return '<nav class="crumbs"><a href="' + L('/') + '">' + (isEn ? 'Home' : 'الرئيسية') + '</a> · ' + (isEn ? 'Support the library' : 'دعم المكتبة') + '</nav>'
    + '<article class="guide support">'
    + '<h1>' + (isEn ? 'Keep the library running' : 'ادعم المكتبة') + '</h1>'
    + '<p class="deck">' + (isEn
      ? 'Every file here is free. If the library saved you a trip or a paid flash, a cup of tea keeps the server and the new files coming.'
      : 'كل الملفات هنا مجانية. لو المكتبة وفّرت عليك مشوار أو تفليش بفلوس، كوباية شاي بتسند السيرفر وتخلّي ملفات جديدة تنزل.') + '</p>'
    + '<div class="dl-grid sup-grid">' + SUPPORT.tiers.map(card).join('') + '</div>'
    + (live ? '' : '<p class="sup-pay soon">' + (isEn
        ? 'The support option is being set up. Nothing is charged from this page yet.'
        : 'خانة الدعم لسه بتتظبط. مفيش أي مبلغ بيتحسب من الصفحة دي لحد دلوقتي.') + '</p>')
    + '<section class="guide-rel"><h2>' + (isEn ? 'Other ways to help' : 'طرق تانية تساعد بيها') + '</h2><ul>'
    + '<li><a href="' + CHANNELS[0] + '" target="_blank" rel="noopener">' + (isEn ? 'Share the Telegram channel' : 'شارك قناة التيليجرام') + '</a></li>'
    + '<li><a href="' + L('/contact') + '">' + (isEn ? 'Send us a file we are missing' : 'ابعتلنا ملف ناقص') + '</a></li>'
    + '</ul></section></article>';
}

function bodyGuide(g, isEn) {
  const L = (p) => (isEn ? '/en' : '') + p;
  const crumb = '<nav class="crumbs"><a href="' + L('/') + '">' + (isEn ? 'Home' : 'الرئيسية') + '</a> · <a href="' + L('/guide/channels') + '">'
    + (isEn ? 'Install guides' : 'أدلة التركيب') + '</a> · ' + xh(g.h1) + '</nav>';
  const faq = (g.faq && g.faq.length)
    ? '<section class="faq"><h2>' + (isEn ? 'Common questions' : 'أسئلة شائعة') + '</h2>'
      + g.faq.map((f) => '<h3>' + xh(f.q) + '</h3><p>' + guideLinkify(f.a, isEn) + '</p>').join('') + '</section>'
    : '';
  const links = guideLinks(g);
  const fileBlock = '<section class="guide-files"><h2>' + (isEn ? 'Files' : 'الملفات') + '</h2>'
    + (links.brand ? '<p><a href="' + L('/brand/' + encodeURIComponent(links.brand.id)) + '">'
        + (isEn ? 'All ' + xh(links.brand.en) + ' files' : 'كل ملفات ' + xh(links.brand.ar)) + ' (' + links.brand.count + ')</a></p>' : '')
    + ((GUIDEFILES[g.slug] || []).length ? '<ul>' + GUIDEFILES[g.slug].map((f) => '<li><a href="' + L(f.path) + '">'
        + xh(f.title) + '</a> <span>' + xh(f.size) + '</span></li>').join('') + '</ul>' : '')
    + '<p><a href="' + L(links.hub) + '">' + (isEn ? 'All channel files' : 'كل ملفات القنوات') + '</a></p></section>';
  const related = '<section class="guide-rel"><h2>' + (isEn ? 'Useful pages' : 'صفحات مفيدة') + '</h2><ul>'
    + [['/nilesat', isEn ? 'Nile Sat channel files' : 'ملفات قنوات نايل سات'],
       ['/type/channels', isEn ? 'All channel files' : 'كل ملفات القنوات'],
       ['/loaders', isEn ? 'Receiver loaders' : 'اللودرات'],
       ['/brands', isEn ? 'All brands' : 'كل الماركات']]
      .map((x) => '<li><a href="' + L(x[0]) + '">' + xh(x[1]) + '</a></li>').join('') + '</ul></section>';
  return crumb + '<article class="guide"><h1>' + xh(g.h1) + '</h1>' + guideBlocks(g.intro, isEn)
    + g.sections.map((sec) => '<h2>' + xh(sec.h2) + '</h2>' + guideBlocks(sec.blocks, isEn)).join('')
    + faq + fileBlock + related + '</article>';
}

function siteLd() {
  return { '@type': 'WebSite', name: SITE_NAME, alternateName: 'MktabetSoftat', url: SITE_URL + '/', inLanguage: 'ar', publisher: orgLd() };
}

let __smCache = { at: 0, xml: '' };
function sitemapXml() {
  if (__smCache.xml && Date.now() - __smCache.at < 300000) return __smCache.xml;
  const d = readDB();
  const visible = d.files.filter((f) => !f.demo && !f.hidden);
  const byBrand = new Map();
  for (const f of visible) {
    const cur = byBrand.get(f.brand);
    if (!cur || (f.date || '') > cur) byBrand.set(f.brand, f.date || '');
  }
  const newest = visible.reduce((m, f) => ((f.date || '') > m ? f.date : m), '');
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  const push = (loc, lastmod, cf, pr) => {
    out.push('<url><loc>' + xh(loc) + '</loc>' + (lastmod ? '<lastmod>' + xh(lastmod) + '</lastmod>' : '') + (cf ? '<changefreq>' + cf + '</changefreq>' : '') + (pr ? '<priority>' + pr + '</priority>' : '') + '</url>');
  };
  push(SITE_URL + '/', newest, 'daily', '1.0');
  const hubMod = newest;
  for (const hp of ['/brands', '/type/channels', '/type/tools', '/loaders', '/offline', '/new', '/top']) {
    push(SITE_URL + hp, hubMod, 'daily', '0.7');
    push(SITE_URL + '/en' + hp, hubMod, 'daily', '0.5');
  }
  push(SITE_URL + '/offline/2507l', '', 'weekly', '0.8');
  push(SITE_URL + '/en/offline/2507l', '', 'weekly', '0.5');
  push(SITE_URL + '/1506', '', 'weekly', '0.9');
  push(SITE_URL + '/en/1506', '', 'weekly', '0.5');
  push(SITE_URL + '/nilesat', '', 'weekly', '0.9');
  push(SITE_URL + '/en/nilesat', '', 'weekly', '0.6');
  for (const g of GUIDES) {
    push(SITE_URL + '/guide/' + g.slug, '', 'monthly', '0.8');
    push(SITE_URL + '/en/guide/' + g.slug, '', 'monthly', '0.5');
  }
  push(SITE_URL + '/privacy', '', 'monthly', '0.3');
  push(SITE_URL + '/contact', '', 'monthly', '0.3');
  push(SITE_URL + '/en/privacy', '', 'monthly', '0.3');
  push(SITE_URL + '/en/contact', '', 'monthly', '0.3');
  for (const b of d.brands) {
    if (!byBrand.has(b.id)) continue;
    push(SITE_URL + '/brand/' + encodeURIComponent(b.id), byBrand.get(b.id), 'daily', '0.8');
  }
  for (const f of visible) push(SITE_URL + '/f/' + encodeURIComponent(f.id), f.date || '', 'weekly', '0.6');
  out.push('</urlset>');
  __smCache = { at: Date.now(), xml: out.join('\n') };
  return __smCache.xml;
}


/* ---------- server-rendered body: real text and real links before JS ---------- */
const fileSize = (f) => (f.size ? (f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB') : '');
const fTitle = (f) => (f.title || f.model || f.id);
function listFiles(files, isEn, n) {
  return '<ul>' + files.slice(0, n).map((f) => '<li><a href="/f/' + encodeURIComponent(f.id) + '">' + xh(fTitle(f)) + '</a>' +
    (fileSize(f) ? ' — ' + xh(fileSize(f)) : '') + (f.date ? ' — ' + xh(f.date) : '') + '</li>').join('') + '</ul>';
}
function crumbs(items) {
  return '<nav aria-label="breadcrumb">' + items.map((x, i) => (x[1] ? '<a href="' + x[1] + '">' + xh(x[0]) + '</a>' : xh(x[0]))).join(' › ') + '</nav>';
}
const visibleFiles = (d) => d.files.filter((f) => !f.demo && !f.hidden);

function bodyHome(d, isEn) {
  const vis = visibleFiles(d).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const counts = new Map();
  for (const f of vis) counts.set(f.brand, (counts.get(f.brand) || 0) + 1);
  const brands = d.brands.filter((b) => counts.get(b.id));
  return '<h1>' + (isEn ? 'Mktabet Softat — receiver firmware and channel files' : 'مكتبة سوفتات — سوفت وملفات قنوات الرسيفرات') + '</h1>' +
    '<p>' + (isEn
      ? 'An Arabic library of firmware and channel files for satellite receivers, sorted by brand and model, with release date, file size and a one-screen install guide.'
      : 'مكتبة عربية لفهرسة وتحميل سوفتات الرسيفرات وملفات القنوات، مرتبة بالماركة والموديل مع تاريخ الإصدار والحجم وشرح التركيب في شاشة واحدة.') + '</p>' +
    '<h2>' + (isEn ? 'Newest files' : 'أحدث الملفات') + '</h2>' + listFiles(vis, isEn, 20) +
    '<h2>' + (isEn ? 'Brands' : 'الماركات') + '</h2><ul>' +
    brands.map((b) => '<li><a href="/brand/' + encodeURIComponent(b.id) + '">' + xh(b.ar) + '</a> (' + counts.get(b.id) + (isEn ? ' files' : ' ملف') + ')</li>').join('') + '</ul>' +
    '<h2>' + (isEn ? 'Sections' : 'الأقسام') + '</h2><ul>' +
    [['/brands', isEn ? 'All brands' : 'كل الماركات'], ['/type/channels', isEn ? 'Channel files' : 'ملفات القنوات'],
     ['/type/tools', isEn ? 'Tools' : 'برامج'], ['/loaders', isEn ? 'Loaders' : 'لودرات'], ['/offline', isEn ? 'Offline' : 'أوفلاين'],
     ['/new', isEn ? 'Newest' : 'أحدث الملفات'], ['/top', isEn ? 'Most downloaded' : 'الأكثر تحميلًا']]
      .map((x) => '<li><a href="' + (isEn ? '/en' + x[0] : x[0]) + '">' + xh(x[1]) + '</a></li>').join('') + '</ul>' +
    ('<section class="appblock"><div class="appblock__txt"><h3>' + (isEn ? 'The Mktabet Softat app' : 'تطبيق مكتبة سوفتات') + '</h3>'
    + '<p>' + (isEn ? 'The same library on your home screen, opening faster than the browser.' : 'نفس المكتبة على شاشة موبايلك، بتفتح أسرع من المتصفح.') + '</p></div>'
    + '<a class="btn ink appblock__btn" href="/app/mktabetsoftat.apk">' + (isEn ? 'Install the app' : 'ثبّت التطبيق') + '</a>'
    + '<ol class="appblock__steps"><li>' + (isEn ? 'Download the file.' : 'نزّل الملف.') + '</li>'
    + '<li>' + (isEn ? 'Allow your browser to install from unknown sources, once.' : 'اسمح للمتصفح بالتثبيت من مصادر غير معروفة، مرة واحدة.') + '</li>'
    + '<li>' + (isEn ? 'Open the file and install.' : 'افتح الملف وثبّت.') + '</li></ol></section>') +
    '<footer><a href="/privacy">' + (isEn ? 'Privacy' : 'سياسة الخصوصية') + '</a> · <a href="/contact">' + (isEn ? 'Contact' : 'اتصل بنا') + '</a>'
    + ' · <a href="' + (isEn ? '/en/guide/channels' : '/guide/channels') + '">' + (isEn ? 'Install guides' : 'أدلة التركيب') + '</a>'
    + ' · <a href="' + CHANNELS[0] + '" target="_blank" rel="noopener">' + (isEn ? 'Telegram channel' : 'قناة تيليجرام') + '</a>'
    + ' · <a href="' + CHANNELS[1] + '" target="_blank" rel="noopener">' + (isEn ? 'WhatsApp channel' : 'قناة واتساب') + '</a>'
    + ' · <a href="/app/mktabetsoftat.apk">' + (isEn ? 'Download the app' : 'حمّل التطبيق') + '</a>'
    + ' · <a href="/admin" class="foot-admin">' + (isEn ? 'Admin' : 'الإدارة') + '</a></footer>';
}

function bodyBrand(d, b, isEn) {
  const mine = visibleFiles(d).filter((f) => f.brand === b.id).sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
  const others = d.brands.filter((x) => x.id !== b.id).slice(0, 10);
  return crumbs([[isEn ? 'Home' : 'الرئيسية', isEn ? '/en/' : '/'], [isEn ? 'Brands' : 'الماركات', isEn ? '/en/brands' : '/brands'], [b.ar, null]]) +
    '<h1>' + xh(b.ar) + '</h1>' +
    '<p>' + mine.length + (isEn ? ' firmware and channel files for ' : ' ملف سوفت وملفات قنوات لماركة ') + xh(b.ar) +
    (isEn ? ', sorted by model with release date and size.' : '، مرتبة حسب الموديل مع تاريخ الإصدار والحجم.') + '</p>' +
    listFiles(mine, isEn, 60) +
    '<h2>' + (isEn ? 'Other brands' : 'ماركات تانية') + '</h2><ul>' +
    others.map((x) => '<li><a href="/brand/' + encodeURIComponent(x.id) + '">' + xh(x.ar) + '</a></li>').join('') + '</ul>';
}

function bodyFile(d, f, isEn) {
  const b = d.brands.find((x) => x.id === f.brand);
  const similar = visibleFiles(d).filter((x) => x.id !== f.id && (x.brand === f.brand || x.type === f.type)).slice(0, 8);
  const row = (k, v) => (v ? '<dt>' + xh(k) + '</dt><dd>' + xh(v) + '</dd>' : '');
  return crumbs([[isEn ? 'Home' : 'الرئيسية', isEn ? '/en/' : '/'], [b ? b.ar : f.brand, '/brand/' + encodeURIComponent(f.brand)], [f.model || '', null]]) +
    '<h1>' + xh(fTitle(f)) + '</h1>' +
    '<dl>' + row(isEn ? 'Version' : 'الإصدار', f.version)
    + (f.date ? '<dt>' + (isEn ? 'Release date' : 'تاريخ الإصدار') + '</dt><dd><time datetime="' + xh(f.date) + '">' + xh(f.date) + '</time></dd>' : '') +
    row(isEn ? 'Size' : 'الحجم', fileSize(f)) + row(isEn ? 'File name' : 'اسم الملف', f.original) +
    row(isEn ? 'Downloads' : 'عدد التحميلات', String(f.downloads || 0)) + '</dl>' +
    (isPaused()
      ? '<div class="pausebox">' + (isEn ? PAUSE_EN : PAUSE_AR) + '</div>'
      : '<p><a href="/download/' + encodeURIComponent(f.id) + '" rel="nofollow">' + (isEn ? 'Download ' : 'تحميل ') + xh(fTitle(f)) + '</a></p>') +
    '<h2>' + (isEn ? 'Similar files' : 'ملفات مشابهة') + '</h2>' + listFiles(similar, isEn, 8);
}

function bodyHub(d, pathname, isEn) {
  const vis = visibleFiles(d);
  const newest = vis.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const titles = { '/brands': ['كل الماركات', 'All brands'], '/type/channels': ['ملفات القنوات', 'Channel files'],
    '/type/tools': ['برامج ولانشرات', 'Tools and loaders'], '/loaders': ['لودرات', 'Loaders'], '/offline': ['أوفلاين', 'Offline'],
    '/new': ['أحدث الملفات', 'Newest files'], '/top': ['الأكثر تحميلًا', 'Most downloaded'] };
  const t = titles[pathname] || ['', ''];
  let list;
  if (pathname === '/brands') {
    const counts = new Map();
    for (const f of vis) counts.set(f.brand, (counts.get(f.brand) || 0) + 1);
    list = '<ul>' + d.brands.filter((b) => counts.get(b.id)).map((b) => '<li><a href="/brand/' + encodeURIComponent(b.id) + '">' + xh(b.ar) + '</a> (' + counts.get(b.id) + ')</li>').join('') + '</ul>';
  } else if (pathname === '/top') {
    list = listFiles(vis.slice().sort((a, b) => (b.downloads || 0) - (a.downloads || 0)), isEn, 60);
  } else if (pathname === '/type/channels') {
    list = listFiles(newest.filter((f) => f.type === 'channels'), isEn, 60);
  } else if (pathname === '/type/tools' || pathname === '/loaders') {
    list = listFiles(newest.filter((f) => f.type === 'tools'), isEn, 60);
  } else if (pathname === '/offline') {
    list = listFiles(newest.filter((f) => (f.title || '').indexOf('أوفلاين') !== -1 || (f.notes || '').indexOf('أوفلاين') !== -1), isEn, 60);
  } else {
    list = listFiles(newest, isEn, 60);
  }
  return crumbs([[isEn ? 'Home' : 'الرئيسية', isEn ? '/en/' : '/'], [t[isEn ? 1 : 0], null]]) +
    '<h1>' + xh(t[isEn ? 1 : 0]) + '</h1>' + list;
}

function bodyLegal(isEn, kind) {
  if (kind === 'privacy') return '<h1>' + (isEn ? 'Privacy policy' : 'سياسة الخصوصية') + '</h1>' +
    '<p>' + (isEn ? 'Mktabet Softat is an Arabic site that indexes and hosts firmware and channel files for satellite receivers. The site does not ask visitors to create an account and does not ask for personal data to download any file.' : '«مكتبة سوفتات» موقع عربي لفهرسة وتحميل سوفتات أجهزة استقبال القنوات وملفات القنوات. الموقع لا يطلب من الزائر تسجيل حساب ولا يطلب بيانات شخصية لتحميل أي ملف.') + '</p>' +
    '<h2>' + (isEn ? 'Data we collect' : 'البيانات التي نجمعها') + '</h2><p>' + (isEn ? 'Automatic technical data only: IP address, device and browser type, pages visited, the file downloaded and the time of the visit. We do not collect names, phone numbers or payment data.' : 'بيانات تقنية تلقائية فقط: عنوان IP، نوع الجهاز والمتصفح، الصفحات التي زرتها، الملف الذي حمّلته ووقت الزيارة. لا نجمع أسماء ولا أرقام هواتف ولا بيانات دفع.') + '</p>' +
    '<h2>' + (isEn ? 'Searches and requests' : 'البحث والطلبات') + '</h2><p>' + (isEn
      ? 'We record the search terms that return no results, and the model or file names visitors send through the «not found? request it» box, so we know what to add to the library. Nothing else is stored with them: no name, no email, no account.'
      : 'بنسجّل كلمات البحث اللي مطلعتش أي نتيجة، وأسماء الموديلات أو الملفات اللي الزائر بيبعتها من خانة «مش موجود؟ اطلبه»، عشان نعرف نضيف إيه للمكتبة. مش بنسجّل معاها أي حاجة تانية: لا اسم، ولا إيميل، ولا حساب.') + '</p>' +
    '<h2>' + (isEn ? 'Cookies and third-party advertising' : 'الكوكيز وإعلانات الطرف الثالث') + '</h2><p>' + (isEn ? 'We use cookies needed to run the pages and remember the chosen language, and external ad networks may set cookies, pixels or similar identifiers to measure ads. You can disable or delete cookies in your browser.' : 'نستخدم كوكيز ضرورية لتشغيل الصفحات وتذكّر اللغة، وقد تضع شبكات إعلانية خارجية كوكيز أو بيكسل لقياس الإعلانات. يمكنك تعطيل الكوكيز أو حذفها من المتصفح.') + '</p>' +
    '<h2>' + (isEn ? 'Contact' : 'التواصل') + '</h2><p>' + (isEn ? 'Contact coming soon' : 'التواصل قريبًا') + '</p>';
  return '<h1>' + (isEn ? 'Contact us' : 'اتصل بنا') + '</h1>' +
    '<p>' + (isEn ? 'Mktabet Softat is an Arabic site that indexes receiver firmware and channel files.' : '«مكتبة سوفتات» موقع عربي لفهرسة سوفتات الرسيفرات وملفات القنوات.') + '</p>' +
    '<p><b>' + (isEn ? 'Contact coming soon' : 'التواصل قريبًا') + '</b></p>' +
    '<h2>' + (isEn ? 'Reporting a file that belongs to you' : 'للإبلاغ عن ملف يخصك') + '</h2><p>' + (isEn ? 'If you own the rights to a file published here and want it removed, send the file name and link, the rights holder and proof of ownership.' : 'إذا كنت مالك حقوق ملف منشور على الموقع وتريد إزالته، اذكر اسم الملف ورابطه، والجهة صاحبة الحق، وما يثبت الملكية.') + '</p>' +
    '<h2>' + (isEn ? 'Advertising' : 'للإعلان على الموقع') + '</h2><p>' + (isEn ? 'For banner or sponsorship space, get in touch when the contact line is published.' : 'للاستفسار عن المساحات الإعلانية (بانر أو رعاية) راسلنا على وسيلة التواصل أول ما تُنشر.') + '</p>';
}

function seoRoute(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const isEn = pathname === '/en' || pathname.startsWith('/en/');
  if (isEn) pathname = pathname.slice(3) || '/';

  if (pathname === '/robots.txt') {
    const body = ['User-agent: *', 'Allow: /', 'Disallow: /api/\nDisallow: /s-', 'Disallow: /download/', 'Disallow: /admin\nDisallow: /support\nDisallow: /en/support', '', 'Sitemap: ' + SITE_URL + '/sitemap.xml', ''].join('\n');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    res.end(body);
    return true;
  }

  if (pathname === '/sitemap.xml') {
    const xml = sitemapXml();
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    res.end(xml);
    return true;
  }

  if (pathname === '/') {
    const arUrl = SITE_URL + '/';
    const enUrl = SITE_URL + '/en/';
    if (isEn) {
      sendPage(res, 200, headBlock({
        title: 'Mktabet Softat · receiver firmware and channel files',
        desc: 'Mktabet Softat: the latest firmware and channel files for Echolink, Qmax, StarSat, Tiger and other satellite receivers, sorted by brand and model with release date, size and a download guide.',
        canonical: enUrl,
        altAr: arUrl, altEn: enUrl, lang: 'en',
        jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Mktabet Softat', alternateName: 'مكتبة سوفتات', url: enUrl, inLanguage: 'en', publisher: orgLd() }
      }), 'en', bodyHome(readDB(), true));
    } else {
      sendPage(res, 200, headBlock({
        title: SITE_NAME + ' · سوفت وملفات قنوات الرسيفرات',
        desc: 'أحدث سوفت وير وملفات قنوات رسيفرات إيكولينك، كيوماكس، ستارسات، تايجر وغيرها، مرتبة بالماركة والموديل مع تاريخ الإصدار والحجم وطريقة التركيب.',
        canonical: arUrl,
        image: ogImg('page-home'),
        altAr: arUrl, altEn: enUrl, lang: 'ar',
        jsonld: siteLd()
      }), 'ar', bodyHome(readDB(), false));
    }
    return true;
  }

  // ---- hub pages: their own head, canonical and OG (they used to inherit the home head)
  const HUBS = {
    '/brands': ['كل ماركات الرسيفرات', 'All receiver brands',
      'كل ماركات الرسيفرات في مكتبة سوفتات مرتبة بالأقسام: إيكولينك، كيوماكس، ستارسات، تايجر وغيرها، مع عدد ملفات كل ماركة.',
      'Every receiver brand in Mktabet Softat: Echolink, Qmax, StarSat, Tiger and more, with the number of files for each brand.'],
    '/type/channels': ['ملفات قنوات الرسيفرات', 'Receiver channel files',
      'ملفات قنوات جاهزة للرسيفرات مرتبة بالموديل: نايل سات وعرب سات، مع تاريخ الإصدار والحجم وطريقة التركيب.',
      'Ready-made channel files for satellite receivers sorted by model, with release date, size and install steps.'],
    '/type/tools': ['برامج ولانشرات الرسيفرات', 'Tools and loaders',
      'برامج ولانشرات ولوادرات تحديث الرسيفرات للكمبيوتر، مرتبة بالموديل مع الحجم وتاريخ الإصدار.',
      'PC tools and loaders for updating satellite receivers, sorted by model with size and release date.'],
    '/loaders': ['لودرات الرسيفرات', 'Receiver loaders',
      'لودرات الرسيفرات لتفليش الجهاز من الكمبيوتر، مرتبة بالموديل مع الحجم وتاريخ الإصدار.',
      'Receiver loaders for flashing from a PC, sorted by model with size and release date.'],
    '/offline': ['سوفت أوفلاين', 'Offline firmware',
      'سوفت أوفلاين للرسيفرات — ملفات كاملة تُحمَّل مرة واحدة وتُستخدم بدون إنترنت.',
      'Offline firmware for receivers: complete files downloaded once and used without a connection.'],
    '/new': ['أحدث السوفتات', 'Newest files',
      'أحدث سوفتات وملفات قنوات الرسيفرات المضافة لمكتبة سوفتات، مرتبة من الأجدد مع تاريخ الإصدار والحجم.',
      'The newest receiver firmware and channel files added to Mktabet Softat, newest first with date and size.'],
    '/top': ['الأكثر تحميلًا', 'Most downloaded',
      'أكتر ملفات سوفتات وملفات قنوات اتحمّلت من مكتبة سوفتات، مرتبة بعدد التحميلات.',
      'The most downloaded firmware and channel files on Mktabet Softat, ranked by downloads.'],
    '/privacy': ['سياسة الخصوصية', 'Privacy policy',
      'سياسة الخصوصية في مكتبة سوفتات: البيانات التي نجمعها، الكوكيز، إعلانات الطرف الثالث وحقوق الزائر.',
      'Mktabet Softat privacy policy: the data we collect, cookies, third-party advertising and visitor rights.'],
    '/contact': ['تواصل معنا', 'Contact us',
      'التواصل مع مكتبة سوفتات: الإبلاغ عن ملف يخصك، أو الاستفسار عن المساحات الإعلانية.',
      'Contact Mktabet Softat: report a file you own, or ask about advertising space.']
  };
  if (HUBS[pathname]) {
    const h = HUBS[pathname];
    const arUrl = SITE_URL + pathname, enUrl = SITE_URL + '/en' + pathname;
    sendPage(res, 200, headBlock({
      title: (isEn ? h[1] : h[0]) + ' · ' + (isEn ? 'Mktabet Softat' : SITE_NAME),
      desc: isEn ? h[3] : h[2],
      image: ogImg('page-' + ({ '/brands': 'brands', '/type/channels': 'channels', '/type/tools': 'tools', '/loaders': 'loaders', '/offline': 'offline' }[pathname] || 'home')),
      canonical: isEn ? enUrl : arUrl,
      altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
      jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: isEn ? h[1] : h[0], url: isEn ? enUrl : arUrl, isPartOf: siteLd() }
    }), isEn ? 'en' : 'ar', pathname === '/privacy' ? bodyLegal(isEn, 'privacy') : pathname === '/contact' ? bodyLegal(isEn, 'contact') : bodyHub(readDB(), pathname, isEn));
    return true;
  }

  // ---- chipset pages (سوفت أوفلاين 2507L) and the /1506 family hub
  const cm = pathname.match(/^(?:\/en)?\/offline\/([a-z0-9]+)\/?$/) || pathname.match(/^(?:\/en)?\/(1506)\/?$/);
  if (cm && CHIPSETS[cm[1]]) {
    const got = chipsetFiles(cm[1]);
    const cpath = CHIPSETS[cm[1]].path;
    const arUrl = SITE_URL + cpath, enUrl = SITE_URL + '/en' + cpath;
    const t = isEn ? got.cfg.en : got.cfg.ar;
    sendPage(res, 200, headBlock({
      title: t + ' · ' + (isEn ? 'Mktabet Softat' : SITE_NAME),
      image: ogImg('page-chipset-' + cm[1]),
      desc: (isEn ? 'Download ' : 'تحميل ') + got.files.length + (isEn ? ' files: ' : ' ملف: ') + (isEn ? got.cfg.en : got.cfg.ar) + (isEn ? ', grouped by model.' : '، مجموعة بالموديل.'),
      canonical: isEn ? enUrl : arUrl,
      altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
      jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: t, url: isEn ? enUrl : arUrl, inLanguage: isEn ? 'en' : 'ar', isPartOf: siteLd(), publisher: orgLd() }
    }), isEn ? 'en' : 'ar', chipsetHtml(cm[1], isEn));
    return true;
  }

  // ---- support / tip jar
  if (pathname === '/support' || pathname === '/en/support') {
    const arUrl = SITE_URL + '/support', enUrl = SITE_URL + '/en/support';
    sendPage(res, 200, headBlock({
      title: (isEn ? 'Support the library' : 'ادعم المكتبة') + ' · ' + (isEn ? 'Mktabet Softat' : SITE_NAME),
      desc: isEn ? 'Keep the library running: a cup of tea, a coffee or a pack of cigarettes, 10, 25 or 50 EGP.'
                  : 'ادعم مكتبة سوفتات: كوباية شاي أو قهوة أو علبة سجائر، ١٠ أو ٢٥ أو ٥٠ جنيه.',
      canonical: isEn ? enUrl : arUrl,
      altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar', noindex: true,
      jsonld: { '@context': 'https://schema.org', '@type': 'WebPage', name: isEn ? 'Support the library' : 'دعم المكتبة', url: isEn ? enUrl : arUrl, inLanguage: isEn ? 'en' : 'ar', isPartOf: siteLd(), publisher: orgLd() }
    }), isEn ? 'en' : 'ar', supportHtml(isEn));
    return true;
  }

  // ---- Nile Sat 2026 channel files landing page
  if (pathname === '/nilesat' || pathname === '/en/nilesat') {
    const arUrl = SITE_URL + '/nilesat', enUrl = SITE_URL + '/en/nilesat';
    const t = isEn ? 'Nile Sat 2026 channel file - direct download' : 'ملف قنوات نايل سات 2026 — تحميل مباشر';
    sendPage(res, 200, headBlock({
      title: t + ' · ' + (isEn ? 'Mktabet Softat' : SITE_NAME),
      image: ogImg('page-nilesat'),
      desc: isEn
        ? 'Download the Nile Sat 2026 channel file: single Sunplus Daky files in Arabic, English and moving background, plus the full Kimo Sat December 2026 package of 293 files.'
        : 'تحميل ملف قنوات نايل سات 2026: ملفات صن بلص داكي عربي وانجليزي ومتحرك، وباكدج كيمو سات ديسمبر 2026 فيه 293 ملف لكل الموديلات.',
      canonical: isEn ? enUrl : arUrl,
      altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
      jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: t, url: isEn ? enUrl : arUrl,
        inLanguage: isEn ? 'en' : 'ar', isPartOf: siteLd(), publisher: orgLd(),
        hasPart: NILESAT.map((x) => ({ '@type': 'CreativeWork', name: x.title, contentSize: String(x.bytes) + ' bytes', sameAs: x.link })) }
    }), isEn ? 'en' : 'ar', nilesatHtml(isEn));
    return true;
  }

  // ---- install guides: their own head, canonical, hreflang and JSON-LD
  const gm = pathname.match(/^(?:\/en)?\/guide\/([a-z0-9-]+)\/?$/);
  if (gm) {
    const g = GUIDES.find((x) => x.slug === gm[1]);
    if (g) {
      const arUrl = SITE_URL + '/guide/' + g.slug, enUrl = SITE_URL + '/en/guide/' + g.slug;
      const guideDesc = (g.intro && g.intro[0] && g.intro[0].text ? g.intro[0].text : g.h1).replace(/\[\[a:([^|\]]+)\|([^\]]+)\]\]/g, '$2').slice(0, 200);
      sendPage(res, 200, headBlock({
        title: g.h1 + ' · ' + (isEn ? 'Mktabet Softat' : SITE_NAME),
        desc: guideDesc,
        image: ogImg('page-guide-' + g.slug),
        canonical: isEn ? enUrl : arUrl,
        altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
        jsonld: { '@context': 'https://schema.org', '@type': 'HowTo', name: g.h1, description: guideDesc,
          url: isEn ? enUrl : arUrl, inLanguage: isEn ? 'en' : 'ar', isPartOf: siteLd(), publisher: orgLd() }
      }), isEn ? 'en' : 'ar', bodyGuide(g, isEn));
      return true;
    }
  }
  if (pathname === '/admin' || pathname === '/en/admin') {
    sendPage(res, 200, headBlock({
      title: 'لوحة التحكم · ' + SITE_NAME, desc: 'لوحة تحكم مكتبة سوفتات.',
      canonical: SITE_URL + '/admin', altAr: SITE_URL + '/admin', altEn: SITE_URL + '/admin', lang: 'ar', noindex: true
    }), 'ar', null, { noBanner: true });
    return true;
  }

  const mBrand = pathname.match(/^\/brand\/([^/]+)\/?$/);
  const mFile = pathname.match(/^\/f\/([^/]+)\/?$/);
  const isSearch = /^\/search\/?$/.test(pathname);
  if (!mBrand && !mFile && !isSearch) {
    // unknown page path: a real 404, not the home page with a 200
    if (!/\.[a-z0-9]{2,5}$/i.test(pathname) && pathname !== '/account') {
      const arUrl = SITE_URL + '/';
      sendPage(res, 404, headBlock({
        title: (isEn ? 'Page not found · ' : 'الصفحة غير موجودة · ') + (isEn ? 'Mktabet Softat' : SITE_NAME),
        desc: isEn ? 'This page does not exist on Mktabet Softat.' : 'الصفحة دي مش موجودة في مكتبة سوفتات.',
        canonical: arUrl, altAr: arUrl, altEn: SITE_URL + '/en/', lang: isEn ? 'en' : 'ar', noindex: true
      }), isEn ? 'en' : 'ar', '<h1>' + (isEn ? 'Page not found' : 'الصفحة غير موجودة') + '</h1><p><a href="/">' + (isEn ? 'Home' : 'الرئيسية') + '</a> · <a href="/brands">' + (isEn ? 'Brands' : 'الماركات') + '</a></p>');
      return true;
    }
    return false;
  }

  const d = readDB();

  if (isSearch) {
    const sAr = SITE_URL + '/search', sEn = SITE_URL + '/en/search';
    sendPage(res, 200, headBlock({
      title: (isEn ? 'Search · ' : 'بحث · ') + (isEn ? 'Mktabet Softat' : SITE_NAME),
      desc: isEn
        ? 'Search Mktabet Softat by brand, model or file type: firmware and channel files for Echolink, Qmax, StarSat, Tiger and other receivers.'
        : 'دوّر في مكتبة سوفتات بالماركة أو الموديل أو نوع الملف: سوفت وير وملفات قنوات لرسيفرات إيكولينك، كيوماكس، ستارسات، تايجر وغيرها.',
      canonical: isEn ? sEn : sAr,
      altAr: sAr, altEn: sEn, lang: isEn ? 'en' : 'ar',
      noindex: true,
      jsonld: { '@context': 'https://schema.org', '@type': 'SearchResultsPage', name: 'Search', url: isEn ? sEn : sAr, isPartOf: siteLd() }
    }), isEn ? 'en' : 'ar', '<h1>' + (isEn ? 'Search' : 'بحث') + '</h1><p>' + (isEn ? 'Search by brand or model.' : 'دوّر بالماركة أو الموديل.') + '</p>');
    return true;
  }

  if (mBrand) {
    const slug = decodeURIComponent(mBrand[1]);
    const b = d.brands.find((x) => String(x.id).toLowerCase() === slug.toLowerCase());
    if (!b) { sendPage(res, 404, headBlock({ title: 'الصفحة غير موجودة · ' + SITE_NAME, desc: 'الماركة دي مش موجودة في مكتبة سوفتات.', canonical: SITE_URL + '/', noindex: true })); return true; }
    if (slug !== b.id) {
      res.writeHead(301, { Location: (isEn ? '/en' : '') + '/brand/' + encodeURIComponent(b.id) });
      res.end();
      return true;
    }
    const mine = d.files.filter((f) => f.brand === b.id && !f.demo && !f.hidden);
    const arUrl = SITE_URL + '/brand/' + encodeURIComponent(b.id);
    const enUrl = SITE_URL + '/en/brand/' + encodeURIComponent(b.id);
    const canonical = isEn ? enUrl : arUrl;
    const brandEn = b.en || b.ar;
    // three brands share the name «صن بلص» (sunplus / 1506 / 1507): give each its own title
    const dupe = d.brands.filter((x) => (x.ar || '') === (b.ar || '')).length > 1;
    const suffix = dupe ? ' ' + String(b.id).toUpperCase() : '';
    const title = isEn ? (brandEn + suffix + ' firmware · Mktabet Softat') : ('سوفتات ' + b.ar + suffix + ' · ' + SITE_NAME);
    const desc = isEn
      ? trimTo(brandEn + suffix + ' receiver firmware and channel files: ' + mine.length + ' files available to download, sorted by model with release date, size and install guide.', 300)
      : trimTo('سوفت وير وملفات قنوات ' + b.ar + suffix + (b.en ? ' (' + b.en + ')' : '') + ': ' + mine.length + ' ملف متاح للتحميل، مرتبة حسب الموديل مع تاريخ الإصدار والحجم وشرح التركيب.', 300);
    const top = mine.slice().sort((a, z) => (z.date || '').localeCompare(a.date || '')).slice(0, 20);
    sendPage(res, 200, headBlock({
      title,
      desc,
      canonical,
      image: ogImg('brand-' + b.id),
      altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
      jsonld: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description: desc,
        url: canonical,
        inLanguage: isEn ? 'en' : 'ar',
        isPartOf: siteLd(),
        about: { '@type': 'Brand', name: b.ar, alternateName: b.en || undefined },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: mine.length,
          itemListElement: top.map((f, i) => ({ '@type': 'ListItem', position: i + 1, name: f.title, url: SITE_URL + '/f/' + encodeURIComponent(f.id) }))
        }
      }
    }), isEn ? 'en' : 'ar', bodyBrand(d, b, isEn));
    return true;
  }

  const id = decodeURIComponent(mFile[1]);
  const f = d.files.find((x) => x.id === id);
  if (!f || f.demo) { sendPage(res, 404, headBlock({ title: 'الملف غير موجود · ' + SITE_NAME, desc: 'الملف المطلوب مش موجود في مكتبة سوفتات.', canonical: SITE_URL + '/', noindex: true })); return true; }
  const b = brandById(f.brand) || { ar: f.brand, en: f.brand };
  const arUrl = SITE_URL + '/f/' + encodeURIComponent(f.id);
  const enUrl = SITE_URL + '/en/f/' + encodeURIComponent(f.id);
  const canonical = isEn ? enUrl : arUrl;
  const desc = isEn
    ? trimTo((f.notes ? f.notes + ' — ' : '') + 'Download ' + f.title + ' · ' + formatSize(f.size) + ' · ' + (f.date || '') + ' — Mktabet Softat: receiver firmware and channel files.', 200)
    : trimTo((f.notes ? f.notes + ' — ' : '') + 'تحميل ' + f.title + ' · ' + formatSize(f.size) + ' · ' + (f.date || '') + ' — مكتبة سوفتات: سوفت وير وملفات قنوات رسيفرات.', 200);
  const isSoft = f.type === 'software';
  sendPage(res, 200, headBlock({
    title: f.title + (isEn ? ' · Mktabet Softat' : ' · ' + SITE_NAME),
    desc,
    canonical,
    altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
    image: ogImg('brand-' + f.brand),
    ogType: 'article',
    noindex: !!f.hidden,
    jsonld: [Object.assign({
      '@context': 'https://schema.org',
      '@type': isSoft ? 'SoftwareApplication' : 'CreativeWork',
      name: f.title,
      description: desc,
      url: canonical,
      image: ogImg('brand-' + f.brand),
      inLanguage: isEn ? 'en' : 'ar',
      datePublished: f.date || undefined,
      dateModified: f.date || undefined,
      isPartOf: siteLd(),
      publisher: orgLd(),
      about: { '@type': 'Brand', name: b.ar, alternateName: b.en || undefined }
    }, isSoft
      ? { applicationCategory: 'UtilitiesApplication', operatingSystem: 'Receiver firmware', softwareVersion: f.version || undefined, fileSize: String(f.size || '') + ' bytes' }
      : { encodingFormat: 'application/octet-stream', contentSize: String(f.size || '') + ' bytes' }),
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: isEn ? 'Home' : 'الرئيسية', item: SITE_URL + (isEn ? '/en/' : '/') },
        { '@type': 'ListItem', position: 2, name: isEn ? (b.en || b.ar) : b.ar, item: SITE_URL + (isEn ? '/en' : '') + '/brand/' + encodeURIComponent(b.id) },
        { '@type': 'ListItem', position: 3, name: f.title, item: canonical }
      ]
    }]
  }), isEn ? 'en' : 'ar', bodyFile(d, f, isEn));
  return true;
}

/* ------------------------------- pause ----------------------------------- */
/* one switch: db.site.paused on the volume. true = the site is paused. */
function isPaused() {
  try { const d = readDB(); return Boolean(d.site && d.site.paused); } catch (_) { return false; }
}
const PAUSE_AR = 'الموقع موقوف مؤقتًا. الملفات والتحميل هيرجعوا قريب، ولو محتاج حاجة كلّمنا.';
const PAUSE_EN = 'The site is paused for now. Files and downloads come back soon.';
function pauseNoticeHtml(isEn) {
  const L = (x) => (isEn ? '/en' : '') + x;
  return '<nav class="crumbs"><a href="' + L('/') + '">' + (isEn ? 'Home' : 'الرئيسية') + '</a></nav>'
    + '<article class="guide"><h1>' + (isEn ? 'The site is paused' : 'الموقع موقوف مؤقتًا') + '</h1>'
    + '<p class="deck">' + (isEn ? PAUSE_EN : PAUSE_AR) + '</p>'
    + '<p><a class="btn ink" href="' + L('/') + '">' + (isEn ? 'Back to the library' : 'رجوع للمكتبة') + '</a></p></article>';
}
function pauseBannerHtml(isEn) {
  return '<div class="pausebar" role="status">' + (isEn ? PAUSE_EN : PAUSE_AR) + '</div>';
}

/* ------------------------------ manifest pages ---------------------------- */
// a standalone manifest page, served as its own document so nothing on the site rewrites it
const SUNPLUS_PAGE = path.join(PUBLIC, 'pages', 'sunplus.html');
function serveStandalone(req, res, file, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    if (req.method === 'HEAD') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': st.size }); return res.end(); }
    fs.readFile(file, (e2, buf) => {
      if (e2) { res.writeHead(500); return res.end('error'); }
      writeMaybeGzip(res, 200, buf, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache || 'no-cache' });
    });
  });
}

/* ---------------------------------- app ---------------------------------- */
// the Android build, served with its own type so the phone downloads it
const APK_PATH = path.join(PUBLIC, 'app', 'mktabetsoftat.apk');
function serveApk(req, res) {
  fs.stat(APK_PATH, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': st.size,
      'Content-Disposition': 'attachment; filename="mktabetsoftat.apk"',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(APK_PATH).pipe(res);
  });
}

/* ------------------------------- static ---------------------------------- */

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.join(PUBLIC, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      // SPA fallback
      const index = path.join(PUBLIC, 'index.html');
      fs.readFile(index, (e2, buf) => {
        if (e2) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
        res.end(buf);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const cache = /\.(woff2|png|svg|jpg)$/.test(ext) ? 'public, max-age=604800' : 'no-cache';
    const textish = /\.(css|js|json|html|xml|txt|webmanifest)$/.test(ext);
    if (textish && st.size > 1024 && wantsGzip(req)) {
      fs.readFile(filePath, (e3, buf) => {
        if (e3) { res.writeHead(500); return res.end('error'); }
        writeMaybeGzip(res, 200, buf, { 'Content-Type': type, 'Cache-Control': cache });
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache, 'Content-Length': st.size });
    fs.createReadStream(filePath).pipe(res);
  });
}

/* ------------------------------- server ---------------------------------- */


/* ---------------------------- optional accounts ---------------------------
   Guest-first by design: every catalogue, brand, file and download route works
   with no account. Accounts only add saved favourites and a download history. */
const SESSION_COOKIE = 'sofa_session';
const SESSION_DAYS = 90;

function cookieGet(req, name) {
  const raw = req.headers.cookie || '';
  const m = raw.match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}

function sessionSecret() {
  db = readDB();
  if (!db.site) db.site = {};
  if (!db.site.sessionSecret) {
    db.site.sessionSecret = crypto.randomBytes(32).toString('hex');
    save();
  }
  return db.site.sessionSecret;
}

function signSession(userId) {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ u: userId, exp })).toString('base64url');
  const mac = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  return payload + '.' + mac;
}

function sessionUser(req) {
  const tok = cookieGet(req, SESSION_COOKIE);
  const dot = tok.indexOf('.');
  if (dot < 1) return null;
  const payload = tok.slice(0, dot);
  const mac = tok.slice(dot + 1);
  const want = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  if (mac.length !== want.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || !data.u || !data.exp || data.exp < Date.now()) return null;
    const u = (db.users || []).find((x) => x.id === data.u);
    return u || null;
  } catch (_) { return null; }
}

function setSessionCookie(req, res, userId) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const secure = proto === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', SESSION_COOKIE + '=' + encodeURIComponent(signSession(userId)) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (SESSION_DAYS * 24 * 60 * 60) + secure);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function hashPassword(pw, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  return { salt: s, hash: crypto.scryptSync(String(pw), s, 64).toString('hex') };
}

function passwordMatches(pw, user) {
  try {
    const got = Buffer.from(hashPassword(pw, user.salt).hash, 'hex');
    const want = Buffer.from(user.hash, 'hex');
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  } catch (_) { return false; }
}

function publicUser(u) {
  return {
    id: u.id,
    name: u.name || '',
    email: u.email,
    favorites: (u.favorites || []).slice(0, 500),
    downloads: (u.downloads || []).slice(0, 50),
    createdAt: u.createdAt || ''
  };
}

const authHits = new Map();
function authLimited(req) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
  const now = Date.now();
  let rec = authHits.get(ip);
  if (!rec || now > rec.reset) { rec = { n: 0, reset: now + 15 * 60 * 1000 }; }
  rec.n += 1;
  authHits.set(ip, rec);
  if (authHits.size > 5000) authHits.clear();
  return rec.n > 30;
}

/* ما حدش لقى اللي بيدور عليه: بنسجّل الكلمة والطلب عشان نعرف نضيف إيه */
const MISSED_FILE = path.join(DATA, 'missed-searches.json');
const REQUESTS_FILE = path.join(DATA, 'requests.json');
function readList(file, cap) {
  try {
    const a = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(a) ? a.slice(0, cap) : [];
  } catch (_) { return []; }
}
function appendList(file, item, cap) {
  try {
    const a = readList(file, cap);
    a.unshift(item);
    fs.writeFileSync(file, JSON.stringify(a.slice(0, cap)));
  } catch (_) {}
}
function missedSummary() {
  const missed = readList(MISSED_FILE, 5000);
  const counts = new Map();
  for (const m of missed) {
    const k = String(m.q || '').trim().toLowerCase();
    if (!k) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return {
    top: Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([q, n]) => ({ q, n })),
    newest: missed.slice(0, 25),
    requests: readList(REQUESTS_FILE, 60).slice(0, 40),
    totals: { missed: missed.length, requests: readList(REQUESTS_FILE, 5000).length }
  };
}

function readJSON(req, limit, cb) {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > (limit || 8192)) req.destroy(); });
  req.on('end', () => { try { cb(JSON.parse(body || '{}')); } catch (_) { cb(null); } });
}

const server = http.createServer((req, res) => {
  const parsed = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const pathname = parsed.pathname;
  const method = req.method;

  // عدّاد الزيارات + صفحة الإحصائيات الخاصة (تتعامل مع طلبها وترجع true، غير كده مفيش أي تأثير)
  if (analytics.handle(req, res, pathname, method, parsed)) return;

  // ---- API -------------------------------------------------------------
  if (pathname === '/api/health') return sendJSON(res, 200, { ok: true });

  // ---- optional accounts (never required to browse or download) ----------
  if (pathname === '/api/me' && method === 'GET') {
    db = readDB();
    const u = sessionUser(req);
    return sendJSON(res, 200, u ? { ok: true, user: publicUser(u) } : { ok: false });
  }

  if (pathname === '/api/auth/signup' && method === 'POST') {
    if (authLimited(req)) return sendJSON(res, 429, { ok: false, error: 'محاولات كتير، استنى شوية وجرب تاني' });
    return readJSON(req, 4096, (body) => {
      if (!body) return sendJSON(res, 400, { ok: false, error: 'البيانات مش مقروءة' });
      const email = String(body.email || '').trim().toLowerCase();
      const name = String(body.name || '').trim().slice(0, 60);
      const password = String(body.password || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return sendJSON(res, 400, { ok: false, error: 'اكتب إيميل صحيح' });
      if (password.length < 8) return sendJSON(res, 400, { ok: false, error: 'كلمة السر 8 حروف على الأقل' });
      db = readDB();
      if (!db.users) db.users = [];
      if (db.users.some((u) => u.email === email)) return sendJSON(res, 409, { ok: false, error: 'الإيميل ده عنده حساب بالفعل، جرّب تدخل' });
      const ph = hashPassword(password);
      const user = {
        id: 'u-' + crypto.randomBytes(9).toString('hex'),
        email, name: name || email.split('@')[0],
        salt: ph.salt, hash: ph.hash,
        createdAt: new Date().toISOString(),
        favorites: [], downloads: []
      };
      db.users.push(user);
      save();
      setSessionCookie(req, res, user.id);
      return sendJSON(res, 200, { ok: true, user: publicUser(user) });
    });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    if (authLimited(req)) return sendJSON(res, 429, { ok: false, error: 'محاولات كتير، استنى شوية وجرب تاني' });
    return readJSON(req, 4096, (body) => {
      if (!body) return sendJSON(res, 400, { ok: false, error: 'البيانات مش مقروءة' });
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      db = readDB();
      const user = (db.users || []).find((u) => u.email === email);
      if (!user || !passwordMatches(password, user)) return sendJSON(res, 401, { ok: false, error: 'الإيميل أو كلمة السر غلط' });
      setSessionCookie(req, res, user.id);
      return sendJSON(res, 200, { ok: true, user: publicUser(user) });
    });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    clearSessionCookie(res);
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname === '/api/me/favorite' && method === 'POST') {
    return readJSON(req, 4096, (body) => {
      db = readDB();
      const u = sessionUser(req);
      if (!u) return sendJSON(res, 401, { ok: false, error: 'محتاج تدخل الأول' });
      const id = String((body && body.fileId) || '');
      if (!db.files.some((f) => f.id === id)) return sendJSON(res, 404, { ok: false, error: 'الملف مش موجود' });
      const on = body && body.on !== undefined ? !!body.on : !(u.favorites || []).includes(id);
      u.favorites = (u.favorites || []).filter((x) => x !== id);
      if (on) u.favorites.unshift(id);
      u.favorites = u.favorites.slice(0, 500);
      save();
      return sendJSON(res, 200, { ok: true, on, favorites: u.favorites });
    });
  }

  if (pathname === '/api/me/download' && method === 'POST') {
    return readJSON(req, 4096, (body) => {
      db = readDB();
      const u = sessionUser(req);
      if (!u) return sendJSON(res, 200, { ok: false });
      const id = String((body && body.fileId) || '');
      const f = db.files.find((x) => x.id === id);
      if (!f) return sendJSON(res, 404, { ok: false });
      u.downloads = [{ id, ts: new Date().toISOString(), title: f.title, brand: f.brand, model: f.model, type: f.type }]
        .concat((u.downloads || []).filter((x) => x.id !== id)).slice(0, 200);
      save();
      return sendJSON(res, 200, { ok: true });
    });
  }

  if (pathname === '/api/catalog' && method === 'GET') return sendJSON(res, 200, catalog());

  if (pathname === '/api/missed' && method === 'POST') {
    return readJSON(req, 2048, (body) => {
      const q = String((body && body.q) || '').trim().slice(0, 120);
      if (!q) return sendJSON(res, 200, { ok: true });
      appendList(MISSED_FILE, { q, lang: (body && body.lang) === 'en' ? 'en' : 'ar', ts: new Date().toISOString() }, 5000);
      return sendJSON(res, 200, { ok: true });
    });
  }

  if (pathname === '/api/request' && method === 'POST') {
    return readJSON(req, 2048, (body) => {
      const q = String((body && body.q) || '').trim().slice(0, 120);
      if (!q) return sendJSON(res, 400, { ok: false });
      appendList(REQUESTS_FILE, { q, ts: new Date().toISOString() }, 5000);
      return sendJSON(res, 200, { ok: true });
    });
  }

  if (pathname === '/api/admin/missed' && method === 'GET') {
    if (!authOK(req)) return sendJSON(res, 401, { ok: false });
    return sendJSON(res, 200, missedSummary());
  }
  // ---- fast first paint: the home payload is the newest files and the counts, nothing else
  if (pathname === '/api/home' && method === 'GET') {
    const d = readDB();
    const vis = visibleFiles(d);
    const byDate = vis.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const byTop = vis.slice().sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    const seen = new Set();
    const files = [];
    for (const f of byDate.slice(0, 40).concat(byTop.slice(0, 20))) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      files.push(f);
    }
    const counts = {};
    for (const f of vis) counts[f.brand] = (counts[f.brand] || 0) + 1;
    const stats = { files: vis.length, brands: Object.keys(counts).length, downloads: vis.reduce((n, f) => n + (f.downloads || 0), 0) };
    const brands = d.brands.filter((b) => counts[b.id]).map((b) => Object.assign({}, b, { count: counts[b.id] }));
    return sendJSON(res, 200, { files, brands, counts, stats, total: vis.length, paused: isPaused() });
  }
  if (pathname.indexOf('/api/brand/') === 0 && method === 'GET') {
    let id = pathname.slice('/api/brand/'.length);
    try { id = decodeURIComponent(id); } catch (_) {}
    const d = readDB();
    const b = d.brands.find((x) => x.id === id);
    if (!b) return sendJSON(res, 404, { error: 'brand not found' });
    const files = visibleFiles(d).filter((f) => f.brand === id).sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
    return sendJSON(res, 200, { brand: b, files });
  }
  if (pathname.indexOf('/api/file/') === 0 && method === 'GET') {
    let id = pathname.slice('/api/file/'.length);
    try { id = decodeURIComponent(id); } catch (_) {}
    const d = readDB();
    const f = d.files.find((x) => x.id === id);
    if (!f) return sendJSON(res, 404, { error: 'file not found' });
    const similar = visibleFiles(d)
      .filter((x) => x.id !== f.id && (x.brand === f.brand || x.type === f.type))
      .slice(0, 4);
    return sendJSON(res, 200, { file: f, brand: d.brands.find((b) => b.id === f.brand) || null, similar, paused: isPaused() });
  }
  // ---- server-side search: the client never holds the whole catalog
  if (pathname === '/api/search' && method === 'GET') {
    if (isPaused()) return sendJSON(res, 200, { files: [], total: 0, paused: true });
    const u = new URL(req.url, 'http://localhost');
    const q = (u.searchParams.get('q') || '').trim().toLowerCase();
    const filters = {};
    u.searchParams.forEach((v, k) => { if (k !== 'q' && v) filters[k] = v; });
    const d = readDB();
    const vis = visibleFiles(d);
    const brandName = (id) => { const b = d.brands.find((x) => x.id === id) || {}; return (b.ar || '') + ' ' + (b.en || ''); };
    const hay = (f) => [f.title, f.model, f.version, f.notes, f.original, f.type, brandName(f.brand), f.attrs ? Object.values(f.attrs).join(' ') : ''].join(' ').toLowerCase();
    const out = [];
    for (const f of vis) {
      let ok = true;
      for (const k in filters) {
        if (k === 'brand') { if (f.brand !== filters[k]) { ok = false; break; } }
        else if (k === 'type') { if (f.type !== filters[k]) { ok = false; break; } }
        else if (!(f.attrs && String(f.attrs[k] || '') === filters[k])) { ok = false; break; }
      }
      if (!ok) continue;
      if (q && hay(f).indexOf(q) === -1) continue;
      out.push(f);
      if (out.length >= 80) break;
    }
    return sendJSON(res, 200, { files: out, total: out.length, capped: out.length >= 80 });
  }
  // ---- one list per page: newest, most downloaded, a type, the loaders, offline
  if (pathname.indexOf('/api/list/') === 0 && method === 'GET') {
    const kind = pathname.slice('/api/list/'.length).replace(/\/$/, '');
    const d = readDB();
    const vis = visibleFiles(d);
    const byDate = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
    const byTop = (a, b) => (b.downloads || 0) - (a.downloads || 0);
    let files = null;
    if (kind === 'new') files = vis.slice().sort(byDate).slice(0, 300);
    else if (kind === 'top') files = vis.slice().sort(byTop).slice(0, 300);
    else if (kind === 'channels' || kind === 'tools' || kind === 'software') files = vis.filter((f) => f.type === kind).sort(byDate).slice(0, 400);
    else if (kind === 'loaders') files = vis.filter((f) => /loader|لودر/i.test(String(f.title || '') + ' ' + String(f.model || '') + ' ' + String(f.original || ''))).sort(byDate).slice(0, 400);
    else if (kind === 'offline') files = vis.filter((f) => /أوفلاين|offline/i.test([f.brand, f.model, f.title, f.notes, f.original].join(' '))).sort(byDate).slice(0, 400);
    if (!files) return sendJSON(res, 404, { error: 'unknown list' });
    return sendJSON(res, 200, { kind, files, total: files.length });
  }
  // ---- a chipset page's files
  if (pathname.indexOf('/api/chipset/') === 0 && method === 'GET') {
    const key = pathname.slice('/api/chipset/'.length).replace(/\/$/, '');
    const got = chipsetFiles(key);
    if (!got) return sendJSON(res, 404, { error: 'unknown chipset' });
    return sendJSON(res, 200, { cfg: { ar: got.cfg.ar, en: got.cfg.en, top: !!got.cfg.top }, files: got.files });
  }
  if (pathname === '/api/support' && method === 'GET') return sendJSON(res, 200, SUPPORT);
  if (pathname === '/api/nilesat' && method === 'GET') return sendJSON(res, 200, { items: NILESAT, site: nilesatSite() });
  if (pathname.indexOf('/api/chipset/') === 0 && method === 'GET') {
    const got = chipsetFiles(pathname.slice('/api/chipset/'.length));
    if (!got) return sendJSON(res, 404, { ok: false });
    return sendJSON(res, 200, { key: pathname.split('/').pop(), count: got.files.length,
      files: got.files.map((f) => ({ id: f.id, title: f.title, brand: f.brand, model: f.model, date: f.date, size: f.size })) });
  }
  if (pathname.indexOf('/api/guide/') === 0 && method === 'GET') {
    const g = GUIDES.find((x) => x.slug === pathname.slice('/api/guide/'.length).replace(/\/$/, ''));
    if (g) return sendJSON(res, 200, Object.assign({}, g, { links: guideLinks(g), files: GUIDEFILES[g.slug] || [] }));
    return sendJSON(res, 404, { ok: false, error: 'not found' });
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let pass = '', user = '';
      try { const j = JSON.parse(body || '{}'); pass = j.password || ''; user = j.username || ''; } catch (_) {}
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (loginBlocked(ip)) return sendJSON(res, 429, { ok: false, error: 'محاولات كتير، جرّب تاني بعد ربع ساعة' });
      db = readDB();
      if (user) {
        const u = userByName(user);
        const ok = u ? checkPasswordFor(u, pass) : false;
        if (!ok) { noteLoginFail(ip); return sendJSON(res, 401, { ok: false, error: 'اسم المستخدم أو كلمة السر مش صح' }); }
        LOGIN_FAILS.delete(ip);
        return sendJSON(res, 200, { ok: true, token: makeSession(u.u), user: u.u });
      }
      if (checkAdminPassword(pass)) { LOGIN_FAILS.delete(ip); return sendJSON(res, 200, { ok: true, token: pass }); }
      noteLoginFail(ip);
      return sendJSON(res, 401, { ok: false, error: 'اسم المستخدم أو كلمة السر مش صح' });
    });
    return;
  }

  // pause switch (admin only)
  if (pathname === '/api/admin/pause' && method === 'POST') {
    if (!authOK(req)) return sendJSON(res, 401, { ok: false });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1024) req.destroy(); });
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body || '{}'); } catch (_) {}
      db = readDB();
      db.site = db.site || {};
      db.site.paused = Boolean(j.paused);
      writeDB(db);
      return sendJSON(res, 200, { ok: true, paused: db.site.paused });
    });
    return;
  }

  // create or replace a person's login (admin only)
  if (pathname === '/api/admin/user' && method === 'POST') {
    if (!authOK(req)) return sendJSON(res, 401, { ok: false });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 8192) req.destroy(); });
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body || '{}'); } catch (_) {}
      const name = String(j.username || '').trim().toLowerCase();
      const hash = String(j.hash || '');
      if (!/^[a-z0-9._-]{3,32}$/.test(name) || !hash.startsWith('scrypt$')) return sendJSON(res, 400, { ok: false, error: 'بيانات ناقصة' });
      db = readDB();
      db.site = db.site || {};
      const list = db.site.users || (db.site.users = []);
      const i = list.findIndex((u) => u.u === name);
      const row = { u: name, hash, created: new Date().toISOString() };
      if (i === -1) list.push(row); else list[i] = Object.assign({}, list[i], row);
      writeDB(db);
      return sendJSON(res, 200, { ok: true, user: name });
    });
    return;
  }

  // a signed-in person changes their own password
  if (pathname === '/api/admin/password' && method === 'POST') {
    const token = req.headers['x-admin-token'] || '';
    const who = personFromToken(token);
    if (!who) return sendJSON(res, 401, { ok: false, error: 'سجّل الدخول الأول' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body || '{}'); } catch (_) {}
      const cur = String(j.current || ''), next = String(j.next || '');
      if (next.length < 10) return sendJSON(res, 400, { ok: false, error: 'كلمة السر الجديدة 10 حروف على الأقل' });
      db = readDB();
      const u = userByName(who);
      if (!u || !checkPasswordFor(u, cur)) return sendJSON(res, 401, { ok: false, error: 'كلمة السر الحالية مش صح' });
      u.hash = hashAdminPassword(next);
      db.site.sessions = (db.site.sessions || []).filter((x) => x.t === token);
      writeDB(db);
      return sendJSON(res, 200, { ok: true });
    });
    return;
  }

  // rotate the scoped upload token: hashed in the data file, env value stops working
  if (pathname === '/api/admin/rotate-upload-token' && method === 'POST') {
    db = readDB();
    const hasHash = Boolean(db.site && db.site.uploadTokenHash);
    const allowed = hasHash ? authOK(req) : uploadAuthOK(req);
    if (!allowed) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let tok = '';
      try { tok = String(JSON.parse(body || '{}').token || ''); } catch (_) {}
      if (tok.length < 16) return sendJSON(res, 400, { ok: false, error: 'توكن قصير' });
      db = readDB();
      db.site = db.site || {};
      db.site.uploadTokenHash = crypto.createHash('sha256').update(tok).digest('hex');
      save();
      return sendJSON(res, 200, { ok: true, rotated: true });
    });
    return;
  }

  // rotate the admin password: authenticated with the current one, stored hashed
  if (pathname === '/api/admin/rotate-password' && method === 'POST') {
    // bootstrap: while no hash is stored yet, the scoped upload token may set the
    // first one (recovery path). Once a hash exists, only the admin password rotates it.
    db = readDB();
    const hasHash = Boolean(db.site && String(db.site.adminPasswordHash || '').startsWith('scrypt$'));
    const allowed = hasHash ? authOK(req) : uploadAuthOK(req);
    if (!allowed) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let pw = '';
      try { pw = String(JSON.parse(body || '{}').password || ''); } catch (_) {}
      if (pw.length < 8) return sendJSON(res, 400, { ok: false, error: 'كلمة السر قصيرة' });
      db = readDB();
      db.site = db.site || {};
      db.site.adminPasswordHash = hashAdminPassword(pw);
      delete db.site.adminPassword;
      save();
      return sendJSON(res, 200, { ok: true, rotated: true });
    });
    return;
  }

  if (pathname === '/api/admin/upload' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let meta;
    try {
      const raw = req.headers['x-meta'] || '{}';
      // header carries base64(UTF-8 JSON) so Arabic text survives; fall back to plain JSON
      let text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      meta = JSON.parse(text);
    } catch (_) { meta = null; }
    if (!meta || !meta.model || !meta.type) {
      return sendJSON(res, 400, { ok: false, error: 'بيانات الملف ناقصة (الموديل والنوع مطلوبين)' });
    }
    let original = String(req.headers['x-filename'] || 'file.bin');
    try { original = decodeURIComponent(original); } catch (_) {}
    original = path.basename(original);
    const safe = original.replace(/[^\w.\-\u0600-\u06FF]+/g, '_').slice(-80);
    const stamp = Date.now();
    const stored = `${stamp}-${safe}`;
    const target = path.join(UPLOADS, stored);
    const out = fs.createWriteStream(target);
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_UPLOAD) req.destroy(); });
    req.pipe(out);
    out.on('finish', () => {
      db = readDB();
      // brand: existing id, or create one from a new Arabic/English name
      let brandId = (meta.brand || '').trim();
      if (!brandId) brandId = slugify(meta.brandEn || meta.brandAr || 'other') || 'other';
      if (!brandById(brandId)) {
        db.brands.push({
          id: brandId,
          ar: (meta.brandAr || meta.brand || brandId).trim(),
          en: (meta.brandEn || brandId).trim(),
          tagline: '',
          color: '#00D3A7',
          order: 99
        });
      }
      const type = meta.type === 'channels' ? 'channels' : meta.type === 'tools' ? 'tools' : 'software';
      const typeAr = type === 'channels' ? 'ملف قنوات' : type === 'tools' ? 'برامج' : 'سوفت';
      const brandObj = brandById(brandId);
      const id = slugify(`${brandId}-${meta.model}-${type}-${stamp}`);
      const attrs = {};
      if (meta.attrs && typeof meta.attrs === 'object') {
        for (const k of ['ram', 'wifi']) {
          const val = String(meta.attrs[k] || '').trim().slice(0, 24);
          if (val) attrs[k] = val;
        }
      }
      const entry = {
        id,
        brand: brandId,
        model: String(meta.model).trim(),
        type,
        title: (meta.title || '').trim() || `${typeAr} ${brandObj.ar} ${meta.model}`,
        version: (meta.version || '').trim(),
        date: (meta.date === '' ? '' : (meta.date || new Date().toISOString().slice(0, 10))).slice(0, 10),
        size,
        notes: (meta.notes || '').trim(),
        downloads: 0,
        daily: {},
        stored,
        original,
        ...(meta.href && /^https?:\/\//i.test(String(meta.href)) ? { href: String(meta.href).trim() } : {}),
        ...(Object.keys(attrs).length ? { attrs } : {})
      };
      db.files.unshift(entry);
      if (!Array.isArray(brandObj.models)) brandObj.models = [];
      if (!brandObj.models.includes(entry.model)) brandObj.models.push(entry.model);
      save();
      sendJSON(res, 200, { ok: true, file: publicFile(entry) });
    });
    out.on('error', (e) => sendJSON(res, 500, { ok: false, error: String(e.message) }));
    return;
  }

  // one-off cleanup: drop the stored bytes of demo/placeholder rows, keep the rows themselves
  if (pathname === '/api/admin/purge-demo' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    db = readDB();
    let freed = 0, n = 0;
    for (const f of db.files) {
      if (!f.demo || !f.stored) continue;
      const target = path.join(UPLOADS, path.basename(f.stored));
      try {
        const st = fs.statSync(target);
        fs.unlinkSync(target);
        freed += st.size;
        n += 1;
      } catch (_) {}
      f.stored = null;
    }
    save();
    return sendJSON(res, 200, { ok: true, deleted: n, freedBytes: freed });
  }

  // create a catalog row for a file whose bytes live elsewhere (external href, no local copy)
  if (pathname === '/api/admin/add-external' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 16384) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      if (!p || !p.model || !p.href || !/^https?:\/\//i.test(p.href)) {
        return sendJSON(res, 400, { ok: false, error: 'الموديل والرابط مطلوبين' });
      }
      db = readDB();
      let brandId = String(p.brand || '').trim();
      if (!brandId) brandId = slugify(p.brandEn || p.brandAr || 'other') || 'other';
      if (!brandById(brandId)) {
        db.brands.push({
          id: brandId,
          ar: (p.brandAr || p.brand || brandId).trim(),
          en: (p.brandEn || brandId).trim(),
          tagline: '',
          color: '#00D3A7',
          order: 99
        });
      }
      const brandObj = brandById(brandId);
      const type = p.type === 'channels' ? 'channels' : p.type === 'tools' ? 'tools' : 'software';
      const typeAr = type === 'channels' ? 'ملف قنوات' : type === 'tools' ? 'برامج' : 'سوفت';
      const stamp = Date.now();
      const entry = {
        id: slugify(`${brandId}-${p.model}-${type}-${stamp}`),
        brand: brandId,
        model: String(p.model).trim(),
        type,
        title: (p.title || '').trim() || `${typeAr} ${brandObj.ar} ${p.model}`,
        version: (p.version || '').trim(),
        date: (p.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        size: Number(p.size) || 0,
        notes: (p.notes || '').trim(),
        downloads: 0,
        daily: {},
        stored: null,
        original: p.filename || '',
        href: String(p.href).trim(),
        ...(p.via ? { via: String(p.via).slice(0, 20) } : {}),
        ...(p.attrs && typeof p.attrs === 'object' && (p.attrs.ram || p.attrs.wifi)
          ? { attrs: { ...(p.attrs.ram ? { ram: String(p.attrs.ram) } : {}), ...(p.attrs.wifi ? { wifi: String(p.attrs.wifi) } : {}) } }
          : {}),
        ...(p.source ? { source: String(p.source).slice(0, 300) } : {})
      };
      db.files.unshift(entry);
      if (!Array.isArray(brandObj.models)) brandObj.models = [];
      if (!brandObj.models.includes(entry.model)) brandObj.models.push(entry.model);
      save();
      return sendJSON(res, 200, { ok: true, file: publicFile(entry) });
    });
    return;
  }

  // hide / unhide a row: hidden rows leave every listing but keep their page and link
  if (pathname === '/api/admin/hide' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 16384) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      if (!p || !p.id) return sendJSON(res, 400, { ok: false, error: 'معرف الملف مطلوب' });
      db = readDB();
      const f = db.files.find((x) => x.id === p.id);
      if (!f) return sendJSON(res, 404, { ok: false, error: 'الملف غير موجود' });
      f.hidden = !!p.hidden;
      if (typeof p.why === 'string') f.hiddenWhy = p.why.slice(0, 120);
      save();
      const hiddenCount = db.files.filter((x) => x.hidden).length;
      return sendJSON(res, 200, { ok: true, id: f.id, hidden: !!f.hidden, hiddenCount });
    });
    return;
  }

  // clear impossible dates / junk versions across the catalog
  if (pathname === '/api/admin/fix-dates' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 65536) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      p = p || {};
      db = readDB();
      const dry = !!p.dry;
      const now = new Date();
      const maxD = new Date(now.getTime() + 3 * 864e5).toISOString().slice(0, 10);
      const minD = '2008-01-01';
      const clearDates = new Set((Array.isArray(p.clear_dates) ? p.clear_dates : []).map((x) => String(x).slice(0, 10)));
      const isDateLike = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) || /^\d{1,2}[.\/]\d{1,2}[.\/]\d{2,4}$/.test(v);
      const isHash = (v) => /^[0-9a-f]{16,}$/i.test(v) || /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(v);
      const byYear = {};
      let badDates = 0, noDate = 0, badVersions = 0, clearedByList = 0;
      const samples = [];
      for (const f of db.files) {
        const d = String(f.date || '').slice(0, 10);
        if (!d) noDate++;
        else byYear[d.slice(0, 4)] = (byYear[d.slice(0, 4)] || 0) + 1;
        let clearD = false;
        if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < minD || d > maxD)) { clearD = true; badDates++; }
        else if (d && clearDates.has(d)) { clearD = true; clearedByList++; }
        const v = String(f.version || '').trim();
        const clearV = !!v && (isDateLike(v) || isHash(v) || (d && v === d));
        if (clearV) badVersions++;
        if (samples.length < 8 && (clearD || clearV)) samples.push({ id: f.id, model: f.model, date: f.date, version: f.version });
        if (!dry) {
          if (clearD) f.date = '';
          if (clearV) f.version = '';
        }
      }
      if (!dry) save();
      return sendJSON(res, 200, { ok: true, dry, bad_dates: badDates, cleared_by_list: clearedByList, no_date: noDate, bad_versions: badVersions, by_year: byYear, samples });
    });
    return;
  }

  // drop a row's local bytes once an external href serves the same file
  if (pathname === '/api/admin/drop-local' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      if (!p || !p.id) return sendJSON(res, 400, { ok: false, error: 'معرف الملف مطلوب' });
      db = readDB();
      const f = db.files.find((x) => x.id === p.id);
      if (!f) return sendJSON(res, 404, { ok: false, error: 'الملف غير موجود' });
      if (!f.href) return sendJSON(res, 400, { ok: false, error: 'مفيش رابط خارجي، مش هحذف الملف المحلي' });
      let freed = 0;
      if (f.stored) {
        const target = path.join(UPLOADS, path.basename(f.stored));
        try { freed = fs.statSync(target).size; fs.unlinkSync(target); } catch (_) {}
        f.stored = null;
      }
      save();
      return sendJSON(res, 200, { ok: true, freedBytes: freed });
    });
    return;
  }

  // drop duplicate rows that point at the same external href, keeping the first
  if (pathname === '/api/admin/dedupe' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    db = readDB();
    const seen = new Set();
    const keep = [];
    let removed = 0;
    for (const f of db.files) {
      const k = f.href || null;
      if (k) {
        if (seen.has(k)) { removed += 1; continue; }
        seen.add(k);
      }
      keep.push(f);
    }
    db.files = keep;
    // second pass: rows that ended up with the same id (slug collisions) — keep the last, drop the rest
    const seenIds = new Set();
    const keep2 = [];
    let dupIds = 0;
    for (let i = db.files.length - 1; i >= 0; i--) {
      const f = db.files[i];
      if (seenIds.has(f.id)) { dupIds += 1; continue; }
      seenIds.add(f.id);
      keep2.unshift(f);
    }
    db.files = keep2;
    save();
    return sendJSON(res, 200, { ok: true, removed, removedDupIds: dupIds, left: db.files.length });
  }

  // remove upload files that no catalog row references (leftovers from failed writes)
  if (pathname === '/api/admin/cleanup' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    db = readDB();
    const keep = new Set(db.files.filter((f) => f.stored).map((f) => path.basename(f.stored)));
    let freed = 0, n = 0;
    for (const name of fs.readdirSync(UPLOADS)) {
      if (keep.has(name)) continue;
      const target = path.join(UPLOADS, name);
      try {
        const st = fs.statSync(target);
        if (!st.isFile()) continue;
        fs.unlinkSync(target);
        freed += st.size;
        n += 1;
      } catch (_) {}
    }
    return sendJSON(res, 200, { ok: true, deleted: n, freedBytes: freed });
  }

  // verify stored bytes: md5 + size for a list of row ids
  if (pathname === '/api/admin/verify-md5' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 200000) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      const ids = (p && Array.isArray(p.ids)) ? p.ids.slice(0, 200) : null;
      if (!ids) return sendJSON(res, 400, { ok: false, error: 'ids مطلوبة' });
      db = readDB();
      const out = [];
      for (const id of ids) {
        const f = db.files.find((x) => x.id === String(id));
        if (!f || !f.stored) { out.push({ id, error: 'no-stored-file' }); continue; }
        const target = path.join(UPLOADS, path.basename(f.stored));
        try {
          const buf = fs.readFileSync(target);
          out.push({ id, bytes: buf.length, md5: crypto.createHash('md5').update(buf).digest('hex') });
        } catch (e) { out.push({ id, error: 'missing-on-disk' }); }
      }
      return sendJSON(res, 200, { ok: true, results: out });
    });
    return;
  }

  // storage report: how much the volume holds and how much is left
  if (pathname === '/api/admin/storage' && method === 'GET') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let bytes = 0, files = 0;
    try {
      for (const name of fs.readdirSync(UPLOADS)) {
        try { const st = fs.statSync(path.join(UPLOADS, name)); if (st.isFile()) { bytes += st.size; files += 1; } } catch (_) {}
      }
    } catch (_) {}
    let free = null, total = null;
    try { const sf = fs.statfsSync(DATA); free = sf.bavail * sf.bsize; total = sf.blocks * sf.bsize; } catch (_) {}
    return sendJSON(res, 200, { ok: true, uploadFiles: files, uploadBytes: bytes, freeBytes: free, totalBytes: total });
  }

  // bulk retitle: up to 500 rows per call, one save
  if (pathname === '/api/admin/retitle' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 512000) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      const items = (p && Array.isArray(p.items)) ? p.items.slice(0, 500) : null;
      if (!items) return sendJSON(res, 400, { ok: false, error: 'items مطلوبة' });
      db = readDB();
      const byId = new Map(db.files.map((f) => [f.id, f]));
      let changed = 0, missing = 0;
      for (const it of items) {
        const f = byId.get(String(it && it.id || ''));
        if (!f) { missing++; continue; }
        let touched = false;
        const t = String((it && it.title) || '').trim();
        if (t && t !== f.title) { f.title = t.slice(0, 180); touched = true; }
        const o = String((it && it.original) || '').trim();
        if (o && !f.original) { f.original = o.slice(0, 180); touched = true; }
        if (touched) changed++;
      }
      if (changed) save();
      return sendJSON(res, 200, { ok: true, changed, missing, total: db.files.length });
    });
    return;
  }

  if (pathname === '/api/admin/update' && method === 'POST') {
    if (!uploadAuthOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 16384) req.destroy(); });
    req.on('end', () => {
      let p = null;
      try { p = JSON.parse(body || '{}'); } catch (_) {}
      if (!p || !p.id) return sendJSON(res, 400, { ok: false, error: 'معرف الملف مطلوب' });
      db = readDB();
      const f = db.files.find((x) => x.id === p.id);
      if (!f) return sendJSON(res, 404, { ok: false, error: 'الملف غير موجود' });
      if (typeof p.via === 'string') f.via = p.via.trim().slice(0, 20);
      if (typeof p.model === 'string' && p.model.trim()) f.model = p.model.trim().slice(0, 120);
      if (typeof p.notes === 'string') f.notes = p.notes.trim().slice(0, 600);
      if (typeof p.version === 'string') f.version = p.version.trim().slice(0, 60);
      if (typeof p.date === 'string') f.date = p.date.slice(0, 10);
      if (typeof p.href === 'string') {
        const h = p.href.trim();
        if (h && !/^https?:\/\//i.test(h)) return sendJSON(res, 400, { ok: false, error: 'الرابط لازم يبدأ بـ http' });
        f.href = h;
      }
      for (const k of ['title', 'version', 'date', 'notes', 'model']) {
        if (typeof p[k] === 'string') f[k] = p[k].trim();
      }
      if (p.type === 'software' || p.type === 'channels' || p.type === 'tools') f.type = p.type;
      if (p.attrs && typeof p.attrs === 'object') {
        const a = {};
        for (const k of ['ram', 'wifi']) {
          const v = String(p.attrs[k] || '').trim().slice(0, 24);
          if (v) a[k] = v;
        }
        if (Object.keys(a).length) f.attrs = a; else delete f.attrs;
      }
      save();
      return sendJSON(res, 200, { ok: true, file: publicFile(f) });
    });
    return;
  }

  if (pathname === '/api/admin/delete' && method === 'POST') {
    if (!authOK(req)) return sendJSON(res, 401, { ok: false, error: 'غير مصرح' });
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let id = '';
      try { id = JSON.parse(body || '{}').id; } catch (_) {}
      db = readDB();
      const idx = db.files.findIndex((f) => f.id === id);
      if (idx === -1) return sendJSON(res, 404, { ok: false, error: 'الملف غير موجود' });
      const [removed] = db.files.splice(idx, 1);
      save();
      if (removed.stored) fs.unlink(path.join(UPLOADS, removed.stored), () => {});
      sendJSON(res, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/sunplus' || pathname === '/sunplus/' || pathname === '/sunplus.html') {
    if (isPaused()) { sendPage(res, 200, headBlock({ title: 'الموقع موقوف مؤقتًا · ' + SITE_NAME, desc: PAUSE_AR, canonical: SITE_URL + '/sunplus', noindex: true }), 'ar', pauseNoticeHtml(false)); return true; }
    serveStandalone(req, res, SUNPLUS_PAGE);
    return true;
  }
  if ((pathname === '/app/mktabetsoftat.apk' || pathname === '/app/mktabetsoftat-1.1.apk') && (method === 'GET' || method === 'HEAD')) { serveApk(req, res); return true; }
  if (pathname.startsWith('/download/') && method === 'GET') {
    if (isPaused()) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الموقع موقوف مؤقتًا · مكتبة سوفتات</title><style>body{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#0b0f1e;color:#e9ecf6;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}.c{background:#151a2b;border:1px solid #262c42;border-radius:16px;padding:30px;max-width:460px;text-align:center}h1{font-size:20px;margin:0 0 12px}p{color:#9aa3bd;line-height:1.8;margin:0 0 20px}a{display:inline-block;background:#2a2f9e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700}</style></head><body><div class="c"><h1>الموقع موقوف مؤقتًا</h1><p>' + PAUSE_AR + '</p><a href="/">رجوع للمكتبة</a></div></body></html>');
    }
    let id = pathname.slice('/download/'.length);
    try { id = decodeURIComponent(id); } catch (_) {}
    db = readDB();
    const f = db.files.find((x) => x.id === id);
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('الملف غير موجود'); }
    if (f.hidden) {
      const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>الملف بيتعاد استضافته · مكتبة سوفتات</title><style>body{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#f7f7fb;color:#171b2a;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}.c{background:#fff;border:1px solid #e4e6ef;border-radius:16px;padding:32px;max-width:460px;text-align:center}h1{font-size:20px;margin:0 0 10px}p{color:#5b6172;line-height:1.7;margin:0 0 20px}a{display:inline-block;background:#2a2f9e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700}</style></head><body><div class="c"><h1>الملف ده بيتعاد استضافته دلوقتي</h1><p>بننقله لمكان تحميل تاني وهيشتغل تاني قريب. جرّب بعد شوية، أو دوّر على نسخة تانية من نفس الموديل في المكتبة.</p><a href="/">رجوع للمكتبة</a></div></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(page);
    }
    f.downloads = (f.downloads || 0) + 1;
    const day = new Date().toISOString().slice(0, 10);
    f.daily = f.daily || {};
    f.daily[day] = (f.daily[day] || 0) + 1;
    save();
    if (f.href) {
      res.writeHead(302, { Location: f.href, 'Cache-Control': 'no-store' });
      return res.end();
    }
    const src = path.join(UPLOADS, f.stored || '');
    const dlName = encodeURIComponent(`${f.brand}-${f.model}-${f.type === 'channels' ? 'channels' : f.type === 'tools' ? 'tool' : 'software'}.${path.extname(f.stored || '') || 'bin'}`);
    if (!f.stored || !fs.existsSync(src)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('ملف التنزيل غير متاح');
    }
    const st = fs.statSync(src);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': st.size,
      'Content-Disposition': `attachment; filename*=UTF-8''${dlName}`,
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(src).pipe(res);
    return;
  }

  if (pathname.startsWith('/api/')) return sendJSON(res, 404, { ok: false, error: 'not found' });


  // ---- seo: robots, sitemap, per-page meta ------------------------------
  if (seoRoute(req, res, pathname)) return;

  // ---- static / SPA ----------------------------------------------------
  serveStatic(req, res, pathname);
});

scrubSecrets();

const taxChanges = mergeTaxonomy();
if (taxChanges) console.log(`taxonomy merged: ${taxChanges} change(s)`);

server.listen(PORT, HOST, () => {
  console.log(`مكتبة سوفتات — http://localhost:${PORT}`);
  if (!ADMIN_PASSWORD_FROM_ENV) {
    console.log(`[admin] مفيش ADMIN_PASSWORD في البيئة. كلمة سر عشوائية للجلسة دي: ${ADMIN_PASSWORD}`);
  }
});
