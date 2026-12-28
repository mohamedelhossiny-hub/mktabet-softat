'use strict';
/*
  مكتبة سوفتات — عدّاد زيارات خاص (first-party visit analytics)

  No third party, no external account, no dependency. Everything is counted on
  this server and stored in small JSON day files next to the site data.

  What it records, per day:
    - page views and unique visitors
    - which pages were opened, which files were downloaded
    - the referrer host (where the visit came from)

  What it never records:
    - IP addresses (an IP is turned into a hash with a salt that changes every
      day and is used only to keep the unique-visitor count honest)
    - names, emails, accounts, anything that identifies a person
    - nothing is sent to any outside server

  Bots are ignored. A browser that sends Do Not Track / Global Privacy Control
  is not counted at all.

  Usage in server.js:
      const analytics = require('./analytics')({ dataDir: DATA });
      // at the very top of the http.createServer callback, after
      //   const method = req.method;
      if (analytics.handle(req, res, pathname, method, parsed)) return;
*/

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const COOKIE_VISITOR = 'msv';
const COOKIE_SESSION = 'msa';
const SESSION_DAYS = 30;
const RETENTION_DAYS = 400;
const MAX_PAGES_PER_DAY = 200;
const MAX_DL_PER_DAY = 100;
const MAX_REFS_PER_DAY = 30;
const MAX_VISITORS_PER_DAY = 60000;
const FLUSH_MS = 20000;
const MAX_BODY = 8192;

const BOT_RE = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|pinterest|vkshare|w3c_validator|feedfetcher|headless|phantomjs|puppeteer|playwright|lighthouse|pagespeed|pingdom|uptime|gtmetrix|monitor|python-requests|python-urllib|go-http-client|curl\/|wget\/|axios\/|node-fetch|okhttp|libwww|httpclient|ahrefs|semrush|mj12|dotbot|petalbot|yandex|baiduspider|applebot|googlebot|adsbot|mediapartners|apis-google|google-inspectiontool|chrome-lighthouse|facebookcatalog|telegrambot|whatsapp\/|skypeuripreview/i;

const STATIC_RE = /\.(?:css|js|mjs|cjs|json|map|png|jpe?g|gif|svg|ico|webp|avif|bmp|woff2?|ttf|otf|eot|txt|xml|webmanifest|bin|zip|rar|7z|apk|ipa|pdf|mp4|mp3|webm)$/i;

const MIME_HTML = 'text/html; charset=utf-8';

/* ------------------------------- helpers --------------------------------- */

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function fmt(n) {
  return Number(n || 0).toLocaleString('en-US');
}
function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (_) { return s; }
}
function parseCookies(header) {
  const out = Object.create(null);
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 1) return;
    const k = part.slice(0, i).trim();
    if (!k || k in out) return;
    let v = part.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    out[k] = v;
  });
  return out;
}
function clientIP(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (xff) return xff;
  const real = String(req.headers['x-real-ip'] || '').trim();
  if (real) return real;
  const sock = req.socket && req.socket.remoteAddress;
  return sock || '';
}
function addCookie(res, cookie) {
  try {
    if (res.headersSent) return;
    const prev = res.getHeader('Set-Cookie');
    if (!prev) res.setHeader('Set-Cookie', cookie);
    else res.setHeader('Set-Cookie', [].concat(prev, cookie));
  } catch (_) {}
}
function send(res, code, body, headers) {
  const buf = Buffer.from(String(body), 'utf8');
  const h = Object.assign({
    'Content-Type': MIME_HTML,
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
    'Referrer-Policy': 'no-referrer'
  }, headers || {});
  try {
    res.writeHead(code, h);
    res.end(buf);
  } catch (_) {}
}

/* ------------------------------- module ---------------------------------- */

module.exports = function createAnalytics(opts) {
  opts = opts || {};
  const baseDir = opts.dataDir || path.join(__dirname, 'data');
  const dir = path.join(baseDir, 'analytics');
  const daysDir = path.join(dir, 'days');
  const authPath = path.join(dir, 'auth.json');
  const visitorsPath = path.join(dir, 'visitors.txt');
  const secretPath = path.join(dir, 'secret.key');

  const STATS_PATH = String(process.env.STATS_PATH || opts.statsPath || '/s-7c4f1a9e2b60').replace(/\/+$/, '');
  const TZ_NAME = process.env.STATS_TZ || 'Africa/Cairo';
  const TZ_MIN = Number.isFinite(Number(process.env.STATS_TZ_OFFSET)) ? Number(process.env.STATS_TZ_OFFSET) : 120;
  let dayFmt = null;
  try {
    dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ_NAME, year: 'numeric', month: '2-digit', day: '2-digit' });
    if (dayFmt.format(new Date()).length !== 10) dayFmt = null;
  } catch (_) { dayFmt = null; }
  const SITE_NAME = opts.siteName || 'مكتبة سوفتات';

  let disabled = false;
  try {
    fs.mkdirSync(daysDir, { recursive: true });
  } catch (e) {
    disabled = true;
    console.warn('[analytics] disabled, cannot create', daysDir, e && e.message);
  }

  let secret = null;
  try {
    secret = fs.readFileSync(secretPath);
    if (!secret || secret.length < 16) throw new Error('short');
  } catch (_) {
    secret = crypto.randomBytes(32);
    try { fs.writeFileSync(secretPath, secret, { mode: 0o600 }); } catch (_) {}
  }
  function hmac(s) {
    return crypto.createHmac('sha256', secret).update(String(s)).digest('hex');
  }

  function dayKey(t) {
    const when = new Date(t || Date.now());
    if (dayFmt) {
      try { return dayFmt.format(when); } catch (_) {}
    }
    return new Date(when.getTime() + TZ_MIN * 60000).toISOString().slice(0, 10);
  }
  function keyMinus(key, n) {
    const d = new Date(key + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  }

  /* ----------------------------- storage -------------------------------- */

  const days = new Map(); // key -> day object
  let day = null;
  let allTimeVisitors = 0;

  function blankDay(key) {
    return {
      key,
      pv: 0,
      visitors: new Set(),
      ipua: new Set(),
      pages: new Map(),
      dl: new Map(),
      refs: new Map(),
      dirty: false
    };
  }
  function toObj(d) {
    const capMap = (m, cap) => {
      const arr = [...m.entries()].sort((a, b) => b[1] - a[1]);
      const out = {};
      let rest = 0;
      arr.forEach(([k, v], i) => {
        if (i < cap) out[k] = v;
        else rest += v;
      });
      if (rest) out['(أخرى)'] = (out['(أخرى)'] || 0) + rest;
      return out;
    };
    return {
      d: d.key,
      pv: d.pv,
      visitors: [...d.visitors].slice(0, MAX_VISITORS_PER_DAY),
      ipua: [...d.ipua],
      pages: capMap(d.pages, MAX_PAGES_PER_DAY),
      dl: capMap(d.dl, MAX_DL_PER_DAY),
      refs: capMap(d.refs, MAX_REFS_PER_DAY)
    };
  }
  function fromObj(o) {
    const d = blankDay(o.d);
    d.pv = Number(o.pv) || 0;
    (o.visitors || []).forEach((v) => d.visitors.add(v));
    (o.ipua || []).forEach((v) => d.ipua.add(v));
    Object.keys(o.pages || {}).forEach((k) => d.pages.set(k, Number(o.pages[k]) || 0));
    Object.keys(o.dl || {}).forEach((k) => d.dl.set(k, Number(o.dl[k]) || 0));
    Object.keys(o.refs || {}).forEach((k) => d.refs.set(k, Number(o.refs[k]) || 0));
    return d;
  }

  function flush() {
    if (disabled || !day || !day.dirty) return;
    try {
      const file = path.join(daysDir, day.key + '.json');
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(toObj(day)));
      fs.renameSync(tmp, file);
      day.dirty = false;
    } catch (e) {
      console.warn('[analytics] flush failed:', e && e.message);
    }
  }

  function loadDay(key) {
    if (days.has(key)) return days.get(key);
    let d = blankDay(key);
    try {
      const raw = fs.readFileSync(path.join(daysDir, key + '.json'), 'utf8');
      d = fromObj(JSON.parse(raw));
    } catch (_) {}
    days.set(key, d);
    return d;
  }

  function loadAll() {
    if (disabled) return;
    let files = [];
    try { files = fs.readdirSync(daysDir); } catch (_) { files = []; }
    const keep = new Set();
    for (let i = 0; i < RETENTION_DAYS; i++) keep.add(keyMinus(dayKey(), i));
    files.forEach((f) => {
      const m = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f);
      if (!m) return;
      if (!keep.has(m[1])) {
        try { fs.unlinkSync(path.join(daysDir, f)); } catch (_) {}
        return;
      }
      loadDay(m[1]);
    });
    day = loadDay(dayKey());
    try {
      const raw = fs.readFileSync(visitorsPath, 'utf8');
      allTimeVisitors = raw.split('\n').filter(Boolean).length;
    } catch (_) { allTimeVisitors = 0; }
  }

  let visitorBuf = [];
  function appendVisitor(h) {
    allTimeVisitors += 1;
    visitorBuf.push(h);
    flushVisitors();
  }
  function flushVisitors() {
    if (!visitorBuf.length) return;
    const chunk = visitorBuf.join('\n') + '\n';
    visitorBuf = [];
    try { fs.appendFileSync(visitorsPath, chunk); } catch (_) {}
  }

  loadAll();
  const timer = setInterval(() => { flush(); flushVisitors(); }, FLUSH_MS);
  if (timer.unref) timer.unref();
  ['SIGTERM', 'SIGINT', 'SIGHUP'].forEach((sig) => {
    try {
      const owned = process.listenerCount(sig) === 0;
      process.on(sig, () => {
        flush();
        flushVisitors();
        if (owned) { try { process.exit(0); } catch (_) {} }
      });
    } catch (_) {}
  });
  try { process.on('exit', () => { flush(); flushVisitors(); }); } catch (_) {}

  /* --------------------------- counting --------------------------------- */

  function bump(map, key) {
    if (!key) return;
    map.set(key, (map.get(key) || 0) + 1);
  }
  function refHost(referer, host) {
    if (!referer) return 'direct';
    try {
      const h = new URL(referer).hostname.replace(/^www\./, '');
      const me = String(host || '').replace(/^www\./, '').split(':')[0];
      if (!h) return 'direct';
      if (h === me) return 'داخل الموقع';
      return h;
    } catch (_) {
      return 'direct';
    }
  }

  const viewHits = new Map(); // vhash -> {n, ts}: caps one browser's page views per hour
  function viewAllowed(vhash) {
    const now = Date.now();
    const rec = viewHits.get(vhash);
    if (!rec || now - rec.ts > 3600000) {
      viewHits.set(vhash, { n: 1, ts: now });
      if (viewHits.size > 20000) viewHits.clear();
      return true;
    }
    if (rec.n >= 30) return false;
    rec.n += 1;
    return true;
  }

  const beaconHits = new Map(); // vhash -> {n, ts}
  function beaconAllowed(vhash) {
    const now = Date.now();
    const rec = beaconHits.get(vhash);
    if (!rec || now - rec.ts > 3600000) {
      beaconHits.set(vhash, { n: 1, ts: now });
      if (beaconHits.size > 5000) beaconHits.clear();
      return true;
    }
    if (rec.n >= 40) return false;
    rec.n += 1;
    return true;
  }

  function visitorFor(req, res) {
    const cookies = parseCookies(req.headers.cookie || '');
    const had = cookies[COOKIE_VISITOR];
    let vid = had;
    let fresh = false;
    if (!vid || !/^[a-f0-9]{32}$/.test(vid)) {
      vid = crypto.randomBytes(16).toString('hex');
      fresh = true;
    }
    const vhash = hmac('v|' + vid).slice(0, 13);
    if (fresh) {
      addCookie(res, COOKIE_VISITOR + '=' + vid + '; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure');
    }
    return { vhash, hadCookie: Boolean(had), ip: clientIP(req) };
  }

  function countVisit(req, res, pathname, isDownload, beaconPath) {
    if (disabled) return;
    const k = dayKey();
    if (!day || day.key !== k) {
      flush();
      day = loadDay(k);
    }
    const v = visitorFor(req, res);
    let newVisitor = false;
    if (!day.visitors.has(v.vhash) && day.visitors.size < MAX_VISITORS_PER_DAY) {
      if (!v.hadCookie) {
        const iph = hmac('ip|' + day.key + '|' + v.ip + '|' + String(req.headers['user-agent'] || '')).slice(0, 13);
        if (!day.ipua.has(iph)) {
          day.ipua.add(iph);
          day.visitors.add(v.vhash);
          newVisitor = true;
        }
      } else {
        day.visitors.add(v.vhash);
        newVisitor = true;
      }
    }
    if (isDownload) {
      const id = safeDecode(pathname.slice('/download/'.length)).split('?')[0];
      bump(day.dl, id);
    } else {
      if (!viewAllowed(v.vhash)) return; // one browser, more than 30 page views in an hour: a crawler
      day.pv += 1;
      bump(day.pages, beaconPath || pathname);
    }
    bump(day.refs, refHost(req.headers.referer, req.headers.host));
    day.dirty = true;
    if (newVisitor) appendVisitor(v.vhash);
    return { vhash: v.vhash };
  }

  function shouldCount(req, pathname, parsed) {
    try {
      if (parsed && parsed.searchParams && parsed.searchParams.has('check')) return false;
    } catch (_) {}
    const ck = parseCookies(req.headers.cookie || '');
    if (ck.mskip === '1') return false;
    const dnt = req.headers['dnt'] || req.headers['sec-gpc'];
    if (dnt === '1') return false;
    const ua = String(req.headers['user-agent'] || '');
    if (!ua || BOT_RE.test(ua)) return false;
    const purpose = String(req.headers['sec-purpose'] || req.headers['purpose'] || req.headers['x-purpose'] || '');
    if (/prefetch|prerender/i.test(purpose)) return false;
    if (pathname.startsWith('/download/')) return true;
    const acc = String(req.headers.accept || '');
    if (!acc.includes('text/html')) return false;
    if (STATIC_RE.test(pathname)) return false;
    if (pathname === '/sw.js' || pathname === '/manifest.webmanifest') return false;
    if (pathname.startsWith('/api/')) return false;
    if (pathname === STATS_PATH || pathname.startsWith(STATS_PATH + '/')) return false;
    return true;
  }

  /* ------------------------------ auth ---------------------------------- */

  function readAuth() {
    try {
      const a = JSON.parse(fs.readFileSync(authPath, 'utf8'));
      if (a && a.salt && a.hash) return a;
    } catch (_) {}
    return null;
  }
  function hashPassword(pw, salt) {
    return crypto.scryptSync(String(pw), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  }
  function saveAuth(pw) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(pw, salt);
    fs.writeFileSync(authPath, JSON.stringify({ v: 1, salt, hash, created: new Date().toISOString() }, null, 0), { mode: 0o600 });
    return true;
  }
  function checkPassword(pw) {
    const a = readAuth();
    if (!a) return false;
    const got = Buffer.from(hashPassword(pw, a.salt), 'hex');
    const want = Buffer.from(a.hash, 'hex');
    if (got.length !== want.length) return false;
    return crypto.timingSafeEqual(got, want);
  }
  function sessionCookie() {
    const exp = Date.now() + SESSION_DAYS * 86400000;
    const sig = hmac('sess|' + exp).slice(0, 32);
    return COOKIE_SESSION + '=' + exp + '.' + sig + '; Path=' + STATS_PATH + '; Max-Age=' + SESSION_DAYS * 86400 + '; HttpOnly; SameSite=Strict; Secure';
  }
  function sessionOK(req) {
    const c = parseCookies(req.headers.cookie || '')[COOKIE_SESSION];
    if (!c) return false;
    const i = c.indexOf('.');
    if (i < 1) return false;
    const exp = Number(c.slice(0, i));
    const sig = c.slice(i + 1);
    if (!Number.isFinite(exp) || exp < Date.now()) return false;
    const want = hmac('sess|' + exp).slice(0, 32);
    const a = Buffer.from(sig);
    const b = Buffer.from(want);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const attempts = new Map();
  function rateLimited(ip) {
    const now = Date.now();
    const rec = attempts.get(ip);
    if (!rec || now - rec.ts > 600000) {
      attempts.set(ip, { n: 1, ts: now });
      if (attempts.size > 5000) attempts.clear();
      return false;
    }
    rec.n += 1;
    return rec.n > 8;
  }

  function readBody(req, cb) {
    let body = '';
    let done = false;
    req.on('data', (c) => {
      body += c;
      if (body.length > MAX_BODY) { try { req.destroy(); } catch (_) {} }
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      cb(body);
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      cb('');
    });
  }
  function formField(body, name) {
    const s = String(body || '');
    try {
      if (s.trim().startsWith('{')) {
        const o = JSON.parse(s);
        return o && typeof o[name] === 'string' ? o[name] : '';
      }
    } catch (_) {}
    const parts = s.split('&');
    for (const p of parts) {
      const i = p.indexOf('=');
      if (i < 1) continue;
      if (safeDecode(p.slice(0, i).replace(/\+/g, ' ')) === name) {
        return safeDecode(p.slice(i + 1).replace(/\+/g, ' '));
      }
    }
    return '';
  }

  /* ------------------------------ data ---------------------------------- */

  let catCache = { at: 0, files: new Map(), brands: new Map() };
  function catalogIndex() {
    const now = Date.now();
    if (now - catCache.at < 60000) return catCache;
    const files = new Map();
    const brands = new Map();
    try {
      const raw = fs.readFileSync(path.join(baseDir, 'db.json'), 'utf8');
      const db = JSON.parse(raw);
      (db.files || []).forEach((f) => { if (f && f.id) files.set(f.id, f); });
      (db.brands || []).forEach((b) => { if (b && b.id) brands.set(b.id, b); });
    } catch (_) {}
    catCache = { at: now, files, brands };
    return catCache;
  }

  const HASH_LABELS = {
    '/brands': 'الأقسام',
    '/new': 'أحدث الملفات',
    '/top': 'الأكثر تحميلًا',
    '/search': 'بحث',
    '/account': 'حسابي',
    '/privacy': 'سياسة الخصوصية',
    '/contact': 'اتصل بنا',
    '/admin': 'لوحة التحكم'
  };

  function pageLabel(p) {
    const idx = catalogIndex();
    if (p === '/') return 'الصفحة الرئيسية';
    if (p === '/privacy' || p === '/en/privacy') return 'سياسة الخصوصية';
    if (p === '/contact' || p === '/en/contact') return 'اتصل بنا';
    if (p.startsWith('/f/')) {
      const id = safeDecode(p.slice(3));
      const f = idx.files.get(id);
      if (!f) return 'صفحة ملف (غير موجود)';
      const b = idx.brands.get(f.brand);
      const brand = (b && b.ar) || f.brandAr || f.brand || '';
      return (brand ? brand + ' ' : '') + (f.model || '') + ' — ' + (f.title || '');
    }
    if (p.startsWith('/brand/')) {
      const id = safeDecode(p.slice(7));
      const b = idx.brands.get(id);
      return 'قسم: ' + ((b && b.ar) || id);
    }
    if (p.startsWith('/en/')) return 'EN · ' + p;
    if (p.startsWith('/#/')) {
      const h = p.slice(2);
      const seg = h.split('?')[0].replace(/^\//, '');
      const base = '/' + seg.split('/')[0];
      if (HASH_LABELS[base]) return HASH_LABELS[base] + ' (داخل الموقع)';
      if (base === '/file' || base === '/f') {
        const id = safeDecode(seg.split('/')[1] || '');
        const f = idx.files.get(id);
        return f ? 'ملف: ' + (f.model || '') + ' — ' + (f.title || '') : 'صفحة ملف (داخل الموقع)';
      }
      if (base === '/brand') {
        const id = safeDecode(seg.split('/')[1] || '');
        const b = idx.brands.get(id);
        return 'قسم: ' + ((b && b.ar) || id);
      }
      return p;
    }
    return p;
  }

  function dlLabel(id) {
    const f = catalogIndex().files.get(id);
    if (!f) return id;
    return (f.model || '') + ' — ' + (f.title || '');
  }

  function rangeDays(n) {
    const out = [];
    const today = dayKey();
    for (let i = n - 1; i >= 0; i--) {
      const k = keyMinus(today, i);
      out.push(k === today && day ? day : loadDay(k));
    }
    return out;
  }
  function sum(list, field) {
    return list.reduce((s, d) => s + (d[field] || 0), 0);
  }
  function uniques(list) {
    const set = new Set();
    list.forEach((d) => d.visitors.forEach((v) => set.add(v)));
    return set.size;
  }
  function mergeMap(list, field, cap) {
    const m = new Map();
    list.forEach((d) => d[field].forEach((v, k) => m.set(k, (m.get(k) || 0) + v)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, cap || 20);
  }

  /* ------------------------------ html ---------------------------------- */

  const CSS = `
:root{--ink:#16181d;--dim:#6b7280;--line:#e5e0d6;--paper:#fcfbf8;--card:#fff;--accent:#0f766e;--warm:#b45309}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.6 "Cairo","Segoe UI",system-ui,-apple-system,sans-serif;padding:20px 16px 60px}
.wrap{max-width:900px;margin:0 auto}
h1{font-size:22px;margin:0 0 4px}
h2{font-size:16px;margin:28px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.sub{color:var(--dim);font-size:13px;margin:0 0 18px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.kpi b{display:block;font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums}
.kpi span{color:var(--dim);font-size:12px}
.kpi.hi{border-color:var(--accent)}
.kpi.hi b{color:var(--accent)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:13px}
th,td{padding:7px 10px;text-align:right;border-bottom:1px solid var(--line)}
th{background:#f5f2ea;font-weight:600;color:var(--dim);font-size:12px}
tr:last-child td{border-bottom:0}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap;width:1%}
td.l{max-width:520px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chart{display:flex;direction:ltr;align-items:flex-end;gap:3px;height:120px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px}
.chart div{flex:1;background:var(--accent);border-radius:2px 2px 0 0;min-height:2px;opacity:.85}
.chart div:hover{opacity:1}
.fine{color:var(--dim);font-size:12px;margin-top:10px}
form{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;max-width:360px}
label{display:block;font-size:13px;color:var(--dim);margin-bottom:6px}
input[type=password]{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:9px;font:inherit;background:#fff}
button{margin-top:12px;width:100%;padding:10px 12px;border:0;border-radius:9px;background:var(--ink);color:#fff;font:inherit;font-weight:600;cursor:pointer}
.err{color:#b91c1c;font-size:13px;margin:8px 0 0}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}
a.out{color:var(--dim);font-size:12px;text-decoration:none}
`;

  function shell(title, inner) {
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta name="robots" content="noindex,nofollow,noarchive,nosnippet">' +
      '<meta name="referrer" content="no-referrer">' +
      '<title>' + esc(title) + '</title><style>' + CSS + '</style></head><body><div class="wrap">' +
      inner + '</div></body></html>';
  }

  function loginPage(msg, setup) {
    const inner = '<h1>' + esc(SITE_NAME) + ' — إحصائيات الزيارات</h1>' +
      '<p class="sub">' + (setup ? 'أول مرة: اختر كلمة سر خاصة بك لهذه الصفحة.' : 'الصفحة خاصة. اكتب كلمة السر للمتابعة.') + '</p>' +
      '<form method="post" action="' + esc(STATS_PATH) + '">' +
      '<label for="pw">' + (setup ? 'كلمة السر الجديدة (12 حرفًا على الأقل)' : 'كلمة السر') + '</label>' +
      '<input id="pw" name="password" type="password" autocomplete="' + (setup ? 'new-password' : 'current-password') + '" autofocus>' +
      (setup ? '<input type="hidden" name="setup" value="1">' : '') +
      '<button type="submit">' + (setup ? 'حفظ وفتح الإحصائيات' : 'دخول') + '</button>' +
      (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
      '</form>' +
      '<p class="fine">هذه الصفحة غير مرتبطة بأي مكان في الموقع، وممنوع فهرستها في محركات البحث.</p>';
    return shell('إحصائيات الزيارات', inner);
  }

  function statsPage() {
    const today = rangeDays(1);
    const yest = rangeDays(2)[0];
    const d7 = rangeDays(7);
    const d30 = rangeDays(30);
    const all = [...days.values()];
    const pvAll = sum(all, 'pv');
    const uvAll = uniques(all) || allTimeVisitors;

    const series = rangeDays(30);
    const maxPv = Math.max(1, ...series.map((d) => d.pv));
    const bars = series.map((d) => {
      const h = Math.round((d.pv / maxPv) * 100);
      return '<div style="height:' + Math.max(2, h) + '%" title="' + esc(d.key) + ': ' + fmt(d.pv) + ' زيارة"></div>';
    }).join('');

    const kpi = (label, val, hi) => '<div class="kpi' + (hi ? ' hi' : '') + '"><b>' + fmt(val) + '</b><span>' + label + '</span></div>';

    const topPages = mergeMap(d30, 'pages', 15).map(([p, n]) =>
      '<tr><td class="l" title="' + esc(p) + '">' + esc(pageLabel(p)) + '</td><td class="n">' + fmt(n) + '</td></tr>').join('') ||
      '<tr><td colspan="2" class="fine">لا توجد بيانات بعد.</td></tr>';

    const topDl = mergeMap(d30, 'dl', 15).map(([id, n]) =>
      '<tr><td class="l" title="' + esc(id) + '">' + esc(dlLabel(id)) + '</td><td class="n">' + fmt(n) + '</td></tr>').join('') ||
      '<tr><td colspan="2" class="fine">لا توجد بيانات بعد.</td></tr>';

    const refs = mergeMap(d30, 'refs', 10).map(([h, n]) =>
      '<tr><td class="l">' + esc(h === 'direct' ? 'مباشر (بدون رابط)' : h) + '</td><td class="n">' + fmt(n) + '</td></tr>').join('');

    const table = rangeDays(14).slice().reverse().map((d) => {
      if (d.pv === 0 && d.visitors.size === 0) return '';
      const dls = [...d.dl.values()].reduce((a, b) => a + b, 0);
      return '<tr><td>' + esc(d.key) + '</td><td class="n">' + fmt(d.pv) + '</td><td class="n">' + fmt(d.visitors.size) + '</td><td class="n">' + fmt(dls) + '</td></tr>';
    }).join('');

    const inner =
      '<div class="top"><h1>' + esc(SITE_NAME) + ' — إحصائيات الزيارات</h1>' +
      '<span class="fine">آخر تحديث: ' + esc(new Date().toLocaleString('ar-EG-u-nu-latn', { timeZone: TZ_NAME, dateStyle: 'medium', timeStyle: 'short' })) + '</span></div>' +
      '<p class="sub">كل الأرقام محسوبة على خادم الموقع نفسه، بدون أي خدمة خارجية. الزوار الفريدون = متصفحات مختلفة (كوكي من طرف أول)، ومن يعطّل الكوكيز يُحسب بعنوان IP مجزّأ بملح يومي.</p>' +

      '<div class="grid">' +
      kpi('زيارات اليوم', today[0].pv, true) +
      kpi('زوار اليوم', today[0].visitors.size) +
      kpi('زيارات أمس', yest.pv) +
      kpi('زيارات آخر 7 أيام', sum(d7, 'pv')) +
      kpi('زوار آخر 7 أيام', uniques(d7)) +
      kpi('زيارات آخر 30 يوم', sum(d30, 'pv')) +
      kpi('زوار آخر 30 يوم', uniques(d30)) +
      kpi('إجمالي الزيارات', pvAll, true) +
      kpi('إجمالي الزوار الفريدين', uvAll) +
      '</div>' +

      '<h2>آخر 30 يوم</h2><div class="chart">' + bars + '</div>' +
      '<p class="fine">أعلى عمود = ' + fmt(maxPv) + ' زيارة في يوم.</p>' +

      '<h2>أكثر الصفحات زيارة (30 يوم)</h2><table><tr><th>الصفحة</th><th>زيارات</th></tr>' + topPages + '</table>' +

      '<h2>أكثر الملفات تحميلًا (30 يوم)</h2><table><tr><th>الملف</th><th>تحميلات</th></tr>' + topDl + '</table>' +

      '<h2>من أين جاء الزوار (30 يوم)</h2><table><tr><th>المصدر</th><th>زيارات</th></tr>' + refs + '</table>' +

      '<h2>يوم بيوم (آخر 14 يوم)</h2><table><tr><th>اليوم</th><th>زيارات</th><th>زوار</th><th>تحميلات</th></tr>' + (table || '<tr><td colspan="4" class="fine">لا توجد بيانات بعد.</td></tr>') + '</table>' +

      '<p class="fine">لا تُحفظ عناوين IP ولا بيانات شخصية. تُستثنى زيارات محركات البحث والروبوتات، والزيارات التي يرسل صاحبها إشارة «عدم التتبع». تُحفظ البيانات على الخادم فقط.</p>';

    return shell('إحصائيات الزيارات', inner);
  }

  /* ----------------------------- routes --------------------------------- */

  function statsRoute(req, res, method) {
    const auth = readAuth();
    if (method === 'GET' || method === 'HEAD') {
      if (!auth) return send(res, 200, loginPage('', true));
      if (sessionOK(req)) return send(res, 200, statsPage());
      return send(res, 200, loginPage('', false));
    }
    if (method !== 'POST') return send(res, 405, 'method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' });

    const ip = clientIP(req);
    if (rateLimited(ip)) return send(res, 429, loginPage('محاولات كثيرة. جرّب بعد عشر دقائق.', !auth));

    readBody(req, (body) => {
      const pw = formField(body, 'password') || '';
      const wantsSetup = formField(body, 'setup') === '1';
      if (!auth) {
        if (!wantsSetup) return send(res, 400, loginPage('', true));
        if (String(pw).length < 12) return send(res, 400, loginPage('كلمة السر قصيرة — 12 حرفًا على الأقل.', true));
        try { saveAuth(pw); } catch (e) {
          return send(res, 500, loginPage('تعذّر حفظ كلمة السر: ' + (e && e.message), true));
        }
        addCookie(res, sessionCookie());
        return send(res, 303, '', { Location: STATS_PATH, 'Content-Length': 0 });
      }
      if (wantsSetup) return send(res, 403, loginPage('كلمة السر متسجّلة بالفعل.', false));
      if (!checkPassword(pw)) return send(res, 401, loginPage('كلمة السر غير صحيحة.', false));
      addCookie(res, sessionCookie());
      return send(res, 303, '', { Location: STATS_PATH, 'Content-Length': 0 });
    });
    return true;
  }

  function beaconRoute(req, res) {
    readBody(req, (body) => {
      let p = '';
      try { p = (JSON.parse(body || '{}').p) || ''; } catch (_) { p = ''; }
      p = String(p || '').slice(0, 300);
      if (!p) { send(res, 204, '', { 'Content-Type': 'text/plain' }); return; }
      const bck = parseCookies(req.headers.cookie || '');
      if (bck.mskip === '1') { send(res, 204, '', { 'Content-Type': 'text/plain' }); return; }
      if (!p.startsWith('/#/')) p = '/#/' + p.replace(/^#?\/?/, '');
      const dnt = req.headers['dnt'] || req.headers['sec-gpc'];
      const ua = String(req.headers['user-agent'] || '');
      if (dnt !== '1' && ua && !BOT_RE.test(ua)) {
        const v = visitorFor(req, res);
        if (beaconAllowed(v.vhash)) {
          try { countVisit(req, res, '/', false, p); } catch (_) {}
        }
      }
      send(res, 204, '', { 'Content-Type': 'text/plain' });
    });
    return true;
  }

  /* ----------------------------- public --------------------------------- */

  function handle(req, res, pathname, method, parsed) {
    if (disabled) return false;
    try {
      const p = String(pathname || '/');
      if (p === STATS_PATH || p === STATS_PATH + '/') {
        statsRoute(req, res, method);
        return true;
      }
      if (p === '/api/pv' && method === 'POST') {
        beaconRoute(req, res);
        return true;
      }
      if (method === 'GET' && shouldCount(req, p, parsed)) {
        countVisit(req, res, p, p.startsWith('/download/'));
      }
    } catch (e) {
      console.warn('[analytics] skipped:', e && e.message);
    }
    return false;
  }

  return {
    handle,
    flush,
    statsPath: STATS_PATH,
    hasPassword: () => Boolean(readAuth())
  };
};
