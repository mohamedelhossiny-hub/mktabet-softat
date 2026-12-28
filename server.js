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

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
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

function authOK(req) {
  const token = req.headers['x-admin-token'] || '';
  if (!token) return false;
  db = readDB();
  return checkAdminPassword(token);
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
let __indexTpl = null;
function indexTemplate() {
  if (__indexTpl == null) __indexTpl = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  return __indexTpl;
}
const xh = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trimTo = (v, n) => { const t = String(v || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };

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
    '<meta property="og:image" content="' + xh(OG_IMAGE) + '">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + xh(SITE_NAME + ' — ' + SITE_TAGLINE) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + xh(o.title) + '">',
    '<meta name="twitter:description" content="' + xh(o.desc) + '">',
    '<meta name="twitter:image" content="' + xh(OG_IMAGE) + '">',
    ld
  ].join('\n');
}

function sendPage(res, status, head, lang) {
  let html = indexTemplate().replace(/<!--SEO:HEAD-->[\s\S]*?<!--\/SEO:HEAD-->/, '<!--SEO:HEAD-->\n' + head + '\n<!--/SEO:HEAD-->');
  if (lang === 'en') html = html.replace('<html lang="ar" dir="rtl">', '<html lang="en" dir="ltr">');
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(html) });
  res.end(html);
}

function siteLd() {
  return { '@type': 'WebSite', name: SITE_NAME, alternateName: 'MktabetSoftat', url: SITE_URL + '/', inLanguage: 'ar' };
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

function seoRoute(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const isEn = pathname === '/en' || pathname.startsWith('/en/');
  if (isEn) pathname = pathname.slice(3) || '/';

  if (pathname === '/robots.txt') {
    const body = ['User-agent: *', 'Allow: /', 'Disallow: /api/\nDisallow: /s-', 'Disallow: /download/', 'Disallow: /admin', '', 'Sitemap: ' + SITE_URL + '/sitemap.xml', ''].join('\n');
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
    if (!isEn) return false;
    const arUrl = SITE_URL + '/';
    const enUrl = SITE_URL + '/en/';
    sendPage(res, 200, headBlock({
      title: 'Mktabet Softat · receiver firmware and channel files',
      desc: 'Mktabet Softat: the latest firmware and channel files for Echolink, Qmax, StarSat, Tiger and other satellite receivers, sorted by brand and model with release date, size and a download guide.',
      canonical: enUrl,
      altAr: arUrl, altEn: enUrl, lang: 'en',
      jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Mktabet Softat', alternateName: 'مكتبة سوفتات', url: enUrl, inLanguage: 'en' }
    }), 'en');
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
      canonical: isEn ? enUrl : arUrl,
      altAr: arUrl, altEn: enUrl, lang: isEn ? 'en' : 'ar',
      jsonld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: isEn ? h[1] : h[0], url: isEn ? enUrl : arUrl, isPartOf: siteLd() }
    }), isEn ? 'en' : 'ar');
    return true;
  }

  if (pathname === '/admin') {
    sendPage(res, 200, headBlock({
      title: 'لوحة التحكم · ' + SITE_NAME, desc: 'لوحة تحكم مكتبة سوفتات.',
      canonical: SITE_URL + '/admin', altAr: SITE_URL + '/admin', altEn: SITE_URL + '/admin', lang: 'ar', noindex: true
    }), 'ar');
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
      }), isEn ? 'en' : 'ar');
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
    }), isEn ? 'en' : 'ar');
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
    const title = isEn ? (brandEn + ' firmware · Mktabet Softat') : ('سوفتات ' + b.ar + ' · ' + SITE_NAME);
    const desc = isEn
      ? trimTo(brandEn + ' receiver firmware and channel files: ' + mine.length + ' files available to download, sorted by model with release date, size and install guide.', 300)
      : trimTo('سوفت وير وملفات قنوات ' + b.ar + (b.en ? ' (' + b.en + ')' : '') + ': ' + mine.length + ' ملف متاح للتحميل، مرتبة حسب الموديل مع تاريخ الإصدار والحجم وشرح التركيب.', 300);
    const top = mine.slice().sort((a, z) => (z.date || '').localeCompare(a.date || '')).slice(0, 20);
    sendPage(res, 200, headBlock({
      title,
      desc,
      canonical,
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
    }), isEn ? 'en' : 'ar');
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
    ogType: 'article',
    noindex: !!f.hidden,
    jsonld: Object.assign({
      '@context': 'https://schema.org',
      '@type': isSoft ? 'SoftwareApplication' : 'CreativeWork',
      name: f.title,
      description: desc,
      url: canonical,
      inLanguage: isEn ? 'en' : 'ar',
      datePublished: f.date || undefined,
      dateModified: f.date || undefined,
      isPartOf: siteLd(),
      publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL + '/' },
      about: { '@type': 'Brand', name: b.ar, alternateName: b.en || undefined }
    }, isSoft
      ? { applicationCategory: 'UtilitiesApplication', operatingSystem: 'Receiver firmware', softwareVersion: f.version || undefined, fileSize: String(f.size || '') + ' bytes' }
      : { encodingFormat: 'application/octet-stream', contentSize: String(f.size || '') + ' bytes' })
  }), isEn ? 'en' : 'ar');
  return true;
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

  if (pathname === '/api/admin/login' && method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let pass = '';
      try { pass = JSON.parse(body || '{}').password || ''; } catch (_) {}
      db = readDB();
      if (checkAdminPassword(pass)) return sendJSON(res, 200, { ok: true, token: pass });
      return sendJSON(res, 401, { ok: false, error: 'كلمة السر غير صحيحة' });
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

  if (pathname.startsWith('/download/') && method === 'GET') {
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
