/* مكتبة سوفتات — front end (vanilla JS, no build step) */
'use strict';

const state = { brands: [], files: [], stats: {}, q: '', f: {}, token: sessionStorage.getItem('sofa_token') || '', me: null, launchers: {}, partial: false, catalogLoading: false };

const $ = (s, r = document) => r.querySelector(s);
const app = () => document.getElementById('app');

/* ------------------------------- helpers -------------------------------- */
const CH_TG = 'https://t.me/MaktabetSoftat';
const CH_WA = 'https://whatsapp.com/channel/0029VbDMV7U96H4KPjAc8m09';
const langPrefix = () => (typeof SOFA_LANG !== 'undefined' && SOFA_LANG === 'en' ? '/en' : '');
// every internal link is a real path; /en is a prefix, never a hash
const L = (p) => langPrefix() + (String(p).charAt(0) === '/' ? String(p) : '/' + String(p));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const compact = (n) => {
  const p = compactParts(n);
  return p.unit ? p.num + ' ' + p.unit : p.num;
};
const compactParts = (n) => {
  n = Number(n || 0);
  if (n >= 1000000) return { num: (n / 1000000).toFixed(1).replace('.0', ''), unit: 'مليون' };
  if (n >= 1000) return { num: (n / 1000).toFixed(1).replace('.0', ''), unit: 'ألف' };
  return { num: String(n), unit: '' };
};
const isEN = () => typeof SOFA_LANG !== 'undefined' && SOFA_LANG === 'en';
const dFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const dFmtEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const dateFmt = (d) => (isEN() ? dFmtEN : dFmt).format(d);
// Umm al-Qura calendar table (CLDR/ICU data), AH 1420-1462.
// Each row: [hijri year, Julian day number of 1 Muharram, 12 month lengths where 1 = 30 days and 0 = 29 days].
// Baked in rather than read from Intl because some browsers ship without the islamic-umalqura calendar
// and silently fall back, which is what showed 19 Rajab 1444 for 28 December 2026.
const UAQ = [
  [1420, 2451286, '010010111101'],
  [1421, 2451641, '001000111101'],
  [1422, 2451995, '100100011101'],
  [1423, 2452349, '101010010101'],
  [1424, 2452703, '101101001010'],
  [1425, 2453057, '101101011010'],
  [1426, 2453412, '010101101101'],
  [1427, 2453767, '001010110110'],
  [1428, 2454121, '100100111011'],
  [1429, 2454476, '010010011011'],
  [1430, 2454830, '011001010101'],
  [1431, 2455184, '011010101001'],
  [1432, 2455538, '011101010100'],
  [1433, 2455892, '101101101010'],
  [1434, 2456247, '010101101100'],
  [1435, 2456601, '101010101101'],
  [1436, 2456956, '010101010101'],
  [1437, 2457310, '101100101001'],
  [1438, 2457664, '101110010010'],
  [1439, 2458018, '101110101001'],
  [1440, 2458373, '010111010100'],
  [1441, 2458727, '101011011010'],
  [1442, 2459082, '010101011010'],
  [1443, 2459436, '101010101011'],
  [1444, 2459791, '010110010101'],
  [1445, 2460145, '011101001001'],
  [1446, 2460499, '011101100100'],
  [1447, 2460853, '101110101010'],
  [1448, 2461208, '010110110101'],
  [1449, 2461563, '001010110110'],
  [1450, 2461917, '101001010110'],
  [1451, 2462271, '111001001101'],
  [1452, 2462626, '101100100101'],
  [1453, 2462980, '101101010010'],
  [1454, 2463334, '101101101010'],
  [1455, 2463689, '010110101101'],
  [1456, 2464044, '001010101110'],
  [1457, 2464398, '100100101111'],
  [1458, 2464753, '010010010111'],
  [1459, 2465107, '011001001011'],
  [1460, 2465461, '011010100101'],
  [1461, 2465815, '011010101100'],
  [1462, 2466169, '101011010110']
];
const UAQ_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const jdn = (y, m, d) => {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
};
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function hijri(date, arabicDigits) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return '';
  const day = jdn(date.getFullYear(), date.getMonth() + 1, date.getDate());
  let i = -1;
  for (let k = 0; k < UAQ.length; k++) { if (day >= UAQ[k][1]) i = k; else break; }
  if (i < 0 || day >= UAQ[UAQ.length - 1][1]) return '';
  const year = UAQ[i][0];
  let rem = day - UAQ[i][1], month = 0, mask = UAQ[i][2];
  while (month < 12) { const len = mask[month] === '1' ? 30 : 29; if (rem < len) break; rem -= len; month++; }
  if (month >= 12) return '';
  const out = (rem + 1) + ' ' + UAQ_MONTHS[month] + ' ' + year;
  return arabicDigits ? out.replace(/\d/g, (c) => AR_DIGITS[+c]) : out;
}
const parseDate = (s) => new Date(s + 'T12:00:00Z');
const shortDate = (s) => {
  if (!s) return '';
  const d = parseDate(s);
  if (isNaN(d.getTime())) return '';
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
};
const sizeText = (f) => (f && f.sizeLabel ? f.sizeLabel : 'حجم غير معروف');
const typeAr = (t) => (t === 'channels' ? 'ملف قنوات' : t === 'tools' ? 'برامج' : 'سوفت');
const brandOf = (id) => (state.allBrands || state.brands).find((b) => b.id === id) || state.brands.find((b) => b.id === id) || { id, ar: id, en: id };
function launcherFor(f) {
  const map = state.launchers || {};
  let best = '';
  for (const k in map) if (f.id.startsWith(k + '-') && k.length > best.length) best = k;
  return best ? map[best] : '';
}

const byId = (id) => state.files.find((f) => f.id === id) || (state.hidden || []).find((f) => f.id === id);

function attrGroups() {
  const map = new Map();
  state.brands.forEach((b) => (b.attrs || []).forEach((a) => {
    if (!map.has(a.key)) map.set(a.key, { key: a.key, label: a.label, options: [] });
    const g = map.get(a.key);
    (a.options || []).forEach((o) => { if (!g.options.some((x) => x.v === o.v)) g.options.push(o); });
  }));
  return [...map.values()];
}

function attrText(f) {
  const b = brandOf(f.brand);
  if (!f.attrs) return '';
  return (b.attrs || []).map((a) => {
    const o = (a.options || []).find((x) => x.v === f.attrs[a.key]);
    return o ? o.label : '';
  }).filter(Boolean).join(' · ');
}
const newest = (arr) => arr.slice().sort((a, b) => b.date.localeCompare(a.date));
const byTop = (arr) => arr.slice().sort((a, b) => b.downloads - a.downloads);

function toast(msg) {
  const el = $('#toast');
  el.innerHTML = '<span><svg><use href="#i-check"/></svg>' + esc(msg) + '</span>';
  el.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('on'), 2600);
}

/* ------------------------------- data ----------------------------------- */
/* first paint reads /api/home: newest files + counts, a few KB instead of 4.6 MB */
async function loadHome() {
  const r = await fetch('/api/home', { cache: 'no-cache' });
  const data = await r.json();
  state.brands = data.brands || [];
  state.files = data.files || [];
  state.stats = data.stats || {};
  state.counts = data.counts || {};
  state.paused = Boolean(data.paused);
  state.partial = true;
}
async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
/* every page fetches exactly what it draws: no visitor downloads the catalog */
async function loadRouteData(parts, params) {
  const p0 = parts[0] || '';
  if (!p0 || p0 === 'brands' || p0 === 'support' || p0 === 'privacy' || p0 === 'contact') return true;
  if (p0 === 'brand') {
    const d = await getJSON('/api/brand/' + encodeURIComponent(parts[1] || ''));
    state.files = d.files || [];
    state.brand = d.brand || null;
    return true;
  }
  if (p0 === 'f' || p0 === 'file') {
    const d = await getJSON('/api/file/' + encodeURIComponent(parts[1] || ''));
    state.files = d.file ? [d.file] : [];
    state.similar = d.similar || [];
    state.paused = Boolean(d.paused);
    return true;
  }
  if (p0 === 'search') return true;            // the search view fetches per query
  if (p0 === 'new' || p0 === 'top') {
    const d = await getJSON('/api/list/' + p0);
    state.files = d.files || [];
    return true;
  }
  if (p0 === 'type' && parts[1]) {
    const d = await getJSON('/api/list/' + encodeURIComponent(parts[1]));
    state.files = d.files || [];
    return true;
  }
  if (p0 === 'loaders' || p0 === 'offline' && !parts[1]) {
    const d = await getJSON('/api/list/' + p0);
    state.files = d.files || [];
    return true;
  }
  if (p0 === 'offline' && parts[1]) return true;   // the chipset view fetches its own list
  if (p0 === 'admin') { await loadCatalog(); return true; }   // admin is the only page that wants it all
  return true;
}
async function loadCatalog() {
  const r = await fetch('/api/catalog', { cache: 'no-store' });
  const data = await r.json();
  state.brands = data.brands;
  state.allBrands = data.allBrands || data.brands;
  state.allFiles = data.allFiles || data.files;
  state.hidden = data.files.filter((f) => f.hidden);
  state.files = data.files.filter((f) => !f.hidden);
  state.stats = data.stats;
}

/* ------------------------------- components ----------------------------- */
function fileRow(f, i) {
  const b = brandOf(f.brand);
  return `<a class="row" href="${L('/f/' + encodeURIComponent(f.id))}">
    <span class="idx">${String(i + 1).padStart(2, '0')}</span>
    <span class="body">
      <span class="rtitle">${esc(f.title)}</span>
      <span class="meta"><span class="type${f.type === 'channels' ? ' ch' : f.type === 'tools' ? ' tl' : ''}">${typeAr(f.type)}</span><b>${esc(b.ar)}</b>${metaBits([f.model, attrText(f), sizeText(f), shortDate(f.date)])}</span>
    </span>
    <span class="dl"><b>${compactParts(f.downloads).num}</b> <i>${compactParts(f.downloads).unit}</i><span>تحميل</span></span>
  </a>`;
}

function metaBits(parts) {
  return parts.filter((p) => p !== '' && p != null)
    .map((p) => `<i class="dot"></i>${/<\d/.test(String(p)) && /^[\d/]+$/.test(String(p)) ? `<span dir="ltr">${esc(p)}</span>` : esc(p)}`)
    .join('');
}

const rows = (files) => `<div class="rows">${files.map((f, i) => fileRow(f, i) + (i === 4 && files.length > 6 ? adSlot('320 × 100', 'v2') : '') + ((i + 1) % 8 === 0 && i + 1 < files.length && i < 24 ? adPlaceholder('feed-' + (i + 1), '320 × 100') : '')).join('')}</div>`;

function brandRow(b) {
  return `<a class="brow" href="${L('/brand/' + b.id)}"><b>${esc(b.ar)}</b><i>${esc(b.en)}</i><span>${b.count}</span></a>`;
}

/* ---------------- إعلانات: نقطة التبديل الوحيدة ---------------- */
const AD = {
  mode: 'network', // 'house' = كرييتيف المكتبة | 'network' = شبكة إعلانية (أدسترّا)
  house: { href: '/new', img: '/img/ad-d1-wide.png', alt: 'مكتبة سوفتات' },
  variants: {
    v1: { kind: 'img' },
    v2: { kind: 'text', bg: 'linear-gradient(135deg,#07332f,#0f7a6c)', ink: '#eafff9', accent: '#7ff0d4', title: 'ملفات القنوات جاهزة للتحميل', sub: 'شغّل الفلاشة وابحث تلقائي', href: '/type/channels', glyph: '📡' },
    v3: { kind: 'text', bg: 'linear-gradient(135deg,#4a2a05,#a76a12)', ink: '#fff8ec', accent: '#ffd79a', title: 'اللودرات وأدوات الكمبيوتر', sub: 'تفليش الرسيفر من الويندوز', href: '/loaders', glyph: '🛠' },
    v4: { kind: 'text', bg: 'linear-gradient(135deg,#141a33,#2f3f6b)', ink: '#eef1ff', accent: '#b9c6ff', title: 'بتدوّر على موديل معيّن؟', sub: 'اكتب الموديل في البحث وهتلاقيه', href: '/new', glyph: '🔍' }
  },
  // شبكة أدسترّا: كل وحدة في iframe معزول حتى لا تتصادم المتغيرات بين البنرات
  network: {
    banner: {
      small: { key: 'ec8caa9d9840e405b759459acaccc162', width: 320, height: 50 },
      large: { key: 'c0dd717d1865b23fbc107c0e15c336d1', width: 300, height: 250 }
    },
    popunder: 'https://accountut.com/1/6ab6b0b844b6f66f688411bf129a5896',
    hilltop: { src: '//untimely-hello.com/bOX.VHsed/G/le0EYcWjci/seRm/9suFZ_UHl/kkPaTQc/3mOzT/IP5_NMzNcct/NxzFcA5eM/j/ky4FMMQI', width: 300, height: 250 }
  }
};

const netSnippet = (u) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style></head><body>
<script>atOptions=${JSON.stringify({ key: u.key, format: 'iframe', height: u.height, width: u.width, params: {} })};</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/${u.key}"><\/script>
</body></html>`;

const htSnippet = (u) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style></head><body>
<script>(function(cgf){var d=document,s=d.createElement('script'),l=d.currentScript||d.scripts[d.scripts.length-1];s.settings=cgf||{};s.src="${u.src}";s.async=true;s.referrerPolicy='no-referrer-when-downgrade';l.parentNode.insertBefore(s,l);})({})<\/script>
</body></html>`;

const adSlot = (size, variant) => {
  const net = AD.mode === 'network';
  const v = AD.variants[variant] || AD.variants.v1;
  const unit = size && size.indexOf('728') === 0 ? AD.network.banner.large : AD.network.banner.small;
  const body = net
    ? `<div class="ad__slot ad__slot--net" data-net-slot="${size}">
         <iframe title="إعلان" scrolling="no" loading="lazy" width="${unit.width}" height="${unit.height}"
                 style="border:0;width:${unit.width}px;height:${unit.height}px;display:block"
                 srcdoc="${esc(netSnippet(unit))}"></iframe>
       </div>`
    : v.kind === 'img'
      ? `<a class="ad__slot" href="${L(AD.house.href)}"><img src="${AD.house.img}" alt="${AD.house.alt}" width="1600" height="600" loading="lazy" decoding="async"></a>`
      : `<a class="ad__slot ad__slot--house" href="${L(v.href)}" style="background:${v.bg};color:${v.ink}">
           <span class="ad__glyph" aria-hidden="true">${v.glyph}</span>
           <span class="ad__txt"><b>${v.title}</b><i style="color:${v.accent}">${v.sub}</i></span>
         </a>`;
  return `<aside class="ad" data-ad="${size}" aria-label="مساحة إعلانية">
    <b class="ad__label">إعلان</b>
    ${body}
  </aside>`;
};

/* مساحات إعلانية فاضية: تتعبّى بكود لاحقًا من غير ما تتلمس تخطيط الصفحة */
const adPlaceholder = (id, size) => `<aside class="ad ad--ph" data-ad-slot="${id}" data-ad-size="${size}" aria-label="مساحة إعلانية">
    <b class="ad__label">إعلان</b>
    <div class="ad__box" data-ad-code="${id}"><span class="ad__hint"><i class="ph-d">${size}</i><i class="ph-m">320 × 100</i></span></div>
  </aside>`;


/* ------------------------------- share ---------------------------------- */
function pageUrl() {
  return location.origin + location.pathname + location.search + (location.hash || '');
}

function shareMenuHtml(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title + (isEN() ? ' — channel: ' : ' — قناة المكتبة: ') + CH_TG);
  return `<div class="share" data-share-panel hidden>
    <div class="share__box">
      <b class="share__title">شارك الصفحة</b>
      <a class="share__opt" href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener">واتساب</a>
      <a class="share__opt" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener">فيسبوك</a>
      <a class="share__opt" href="https://t.me/share/url?url=${u}&text=${t}" target="_blank" rel="noopener">تيليجرام</a>
      <button class="share__opt" type="button" data-copy="${url}">انسخ اللينك</button>
      <button class="share__opt share__close" type="button" data-share-close>إلغاء</button>
    </div>
  </div>`;
}

function shareButton(url, title, label) {
  return `<button class="sharebtn" type="button" data-share data-url="${esc(url)}" data-title="${esc(title)}">
    <svg aria-hidden="true"><use href="#i-share"/></svg><span>${esc(label || 'شارك')}</span></button>${shareMenuHtml(url, title)}`;
}

function openShare(btn) {
  const url = btn.getAttribute('data-url') || pageUrl();
  const title = btn.getAttribute('data-title') || document.title;
  if (navigator.share) {
    navigator.share({ title, url }).catch(() => {});
    return;
  }
  const panel = btn.parentElement.querySelector('[data-share-panel]') || document.querySelector('[data-share-panel]');
  if (panel) { panel.hidden = false; panel.dataset.owner = url; }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('sofa_theme', theme); } catch (_) {}
  const btn = document.getElementById('themetoggle');
  if (btn) btn.innerHTML = `<svg aria-hidden="true"><use href="#i-${theme === 'dark' ? 'sun' : 'moon'}"/></svg>`;
  const meta = document.getElementById('themecolor');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0F1220' : '#FCFBF8');
}

let deferredInstall = null;

function wireInstall() {
  const bar = document.getElementById('installbar');
  const btn = document.getElementById('installbtn');
  const txt = document.getElementById('installtext');
  const x = document.getElementById('installdismiss');
  if (!bar || !btn) return;
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem('sofa_install_dismissed') === '1'; } catch (_) {}
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const show = () => { if (!standalone && !dismissed) bar.hidden = false; };


  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; show(); });
  window.addEventListener('appinstalled', () => {
    bar.hidden = true;
    try { localStorage.setItem('sofa_install_dismissed', '1'); } catch (_) {}
  });
  if (ios) { if (txt) txt.textContent = 'ثبّت التطبيق: من سفاري اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»'; btn.hidden = true; show(); }
  else if (deferredInstall) show();
  if (!btn.dataset.wired) {
    btn.dataset.wired = '1';
    btn.addEventListener('click', async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      try { await deferredInstall.userChoice; } catch (_) {}
      deferredInstall = null;
      bar.hidden = true;
    });
  }
  if (x && !x.dataset.wired) {
    x.dataset.wired = '1';
    x.addEventListener('click', () => {
      bar.hidden = true;
      try { localStorage.setItem('sofa_install_dismissed', '1'); } catch (_) {}
    });
  }
}

function wireTheme() {
  const btn = document.getElementById('themetoggle');
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(cur);
  if (btn && !btn.dataset.wired) {
    btn.dataset.wired = '1';
    btn.addEventListener('click', () => {
      const now = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(now);
    });
  }
}

function wireShare() {
  if (wireShare.done) return;
  wireShare.done = true;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-share]');
    if (btn) { e.preventDefault(); openShare(btn); return; }
    const copy = e.target.closest && e.target.closest('[data-copy]');
    if (copy) {
      const val = copy.getAttribute('data-copy');
      (navigator.clipboard ? navigator.clipboard.writeText(val) : Promise.reject())
        .then(() => toast('تم نسخ اللينك'))
        .catch(() => toast('مش قادر أنسخ، حدّد اللينك وانسخه يدوي'));
      return;
    }
    const close = e.target.closest && e.target.closest('[data-share-close]');
    if (close) { const p = close.closest('[data-share-panel]'); if (p) p.hidden = true; return; }
    if (!e.target.closest || !e.target.closest('[data-share-panel]')) {
      document.querySelectorAll('[data-share-panel]').forEach((p) => { p.hidden = true; });
    }
  });
}

function mountPopunder() {
  if (AD.mode !== 'network' || !AD.network.popunder) return;
  if (sessionStorage.getItem('ad_pop') === '1') return;
  const fire = (e) => {
    if (sessionStorage.getItem('ad_pop') === '1') return;
    const t = e.target;
    if (t && t.closest && t.closest('a,button')) return; // keep real navigation clean
    sessionStorage.setItem('ad_pop', '1');
    window.open(AD.network.popunder, '_blank', 'noopener');
  };
  document.addEventListener('click', fire, { once: true });
}

function mountAds() { /* الوحدات بقت في iframe معزول، مش محتاجة حقن سكربتات */ }

function viewSupport() {
  const cfg = state.support || {};
  const tiers = cfg.tiers || [];
  const live = Boolean(cfg.payUrl);
  const card = (t) => `<article class="dl-card sup-card"><h3>${esc(isEN() ? t.en : t.ar)}</h3>`
    + `<p class="sup-price"><b dir="ltr">${t.egp}</b> ${isEN() ? 'EGP' : 'جنيه'}</p>`
    + `<p class="dl-meta">${esc(isEN() ? t.line_en : t.line_ar)}</p>`
    + (live
      ? `<a class="btn ink" href="${esc(cfg.payUrl)}" target="_blank" rel="noopener">${isEN() ? 'Support with ' : 'ادعم بـ'}${t.egp}${isEN() ? ' EGP' : ' جنيه'}</a>`
      : '')
    + '</article>';
  return `<nav class="crumbs"><a href="${L('/')}">${isEN() ? 'Home' : 'الرئيسية'}</a> · ${isEN() ? 'Support the library' : 'دعم المكتبة'}</nav>`
    + '<article class="guide support"><h1>' + (isEN() ? 'Keep the library running' : 'ادعم المكتبة') + '</h1>'
    + `<p class="deck">${isEN() ? 'Every file here is free. If the library saved you a trip or a paid flash, a cup of tea keeps the server and the new files coming.' : 'كل الملفات هنا مجانية. لو المكتبة وفّرت عليك مشوار أو تفليش بفلوس، كوباية شاي بتسند السيرفر وتخلّي ملفات جديدة تنزل.'}</p>`
    + `<div class="dl-grid sup-grid">${tiers.map(card).join('')}</div>`
    + (live ? '' : `<p class="sup-pay soon">${isEN() ? 'The support option is being set up. Nothing is charged from this page yet.' : 'خانة الدعم لسه بتتظبط. مفيش أي مبلغ بيتحسب من الصفحة دي لحد دلوقتي.'}</p>`)
    + '</article>' + footer();
}
function footer() {
  return `<footer class="foot">
    <span class="fname">مكتبة سوفتات</span><span class="fen">MKTABETSOFTAT</span>
    <div class="foot-chan"><a class="chan-link chan--tg" href="${CH_TG}" target="_blank" rel="noopener"><svg aria-hidden="true" width="15" height="15" style="width:15px;height:15px;display:block;flex:none"><use href="#i-tg"/></svg><span>قناة تيليجرام</span></a><a class="chan-link chan--wa" href="${CH_WA}" target="_blank" rel="noopener"><svg aria-hidden="true" width="15" height="15" style="width:15px;height:15px;display:block;flex:none"><use href="#i-wa"/></svg><span>قناة واتساب</span></a></div>
    <div class="foot-links"><a href="${L('/brands')}">الأقسام</a><a href="${L('/new')}">أحدث الملفات</a><a href="${L('/top')}">الأكثر تحميلًا</a><a href="${L('/search')}">بحث</a><a href="${L('/account')}">حسابي</a><a href="${L('/guide/channels')}">أدلة التركيب</a><a href="${L('/privacy')}">سياسة الخصوصية</a><a href="${L('/contact')}">اتصل بنا</a><a href="/app/mktabetsoftat.apk">حمّل التطبيق</a><a class="foot-admin" href="${L('/admin')}">الإدارة</a></div>
    <div>© ${new Date().getFullYear()} مكتبة سوفتات · كل الحقوق محفوظة</div>
    <div class="fine">تقدر تضيف الموقع على شاشة موبايلك من قائمة المتصفح: إضافة إلى الشاشة الرئيسية.</div>
  </footer>`;
}

const backLink = (label, href) => `<a class="back" href="${href}"><svg><use href="#i-chev"/></svg>${esc(label)}</a>`;

/* ------------------------------- views ---------------------------------- */
function adHero() {
  return `
  <section class="ad-hero" aria-label="مكتبة سوفتات">
    <div class="ad-hero__copy">
      <h1 class="ad-hero__name"><span class="hw1">مكتبة</span><span class="hw2">سوفتات</span></h1>
      <p class="ad-hero__support">سوفت وملفات قنوات محدّثة لكل ماركة وموديل، تنزيل مباشر وشرح تركيب على شاشة واحدة.</p>
      <a class="ad-hero__cta" id="adcta" href="${L('/new')}">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M7.4 11.2L12 15.8l4.6-4.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19.4h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
        حمّل السوفت
      </a>
    </div>
    <div class="ad-hero__art">
      <picture>
        <source media="(min-width:720px)" srcset="/img/hero-receiver-1280.webp" type="image/webp">
        <source srcset="/img/hero-receiver-390.webp" type="image/webp">
        <img class="ad-hero__shot" src="/img/hero-receiver-1280.png" alt="ريسيفر">
      </picture>
      <svg class="ad-hero__badge" viewBox="0 0 900 620" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
      <linearGradient id="bn-badge" x1="0" y1="0" x2=".8" y2="1">
      <stop offset="0" stop-color="#6C7BFF"/><stop offset=".5" stop-color="#3D4DF2"/><stop offset="1" stop-color="#1B28C4"/>
      </linearGradient>
      <radialGradient id="bn-glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#6577FF" stop-opacity=".5"/><stop offset=".55" stop-color="#3A4BF0" stop-opacity=".16"/><stop offset="1" stop-color="#3A4BF0" stop-opacity="0"/>
      </radialGradient>
      <filter id="bn-soft8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
      </defs>
      <ellipse cx="166" cy="228" rx="132" ry="112" fill="url(#bn-glow)" opacity=".85"/>
      <g transform="rotate(-7 166 228)">
      <rect x="104" y="166" width="124" height="124" rx="33" fill="#060A22" opacity=".45" filter="url(#bn-soft8)" transform="translate(4,14)"/>
      <rect x="104" y="166" width="124" height="124" rx="33" fill="url(#bn-badge)"/>
      <rect x="104" y="166" width="124" height="124" rx="33" fill="none" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="2"/>
      <rect x="108" y="170" width="116" height="58" rx="29" fill="#FFFFFF" opacity=".10"/>
      <path d="M166 196v40" stroke="#FCFBF8" stroke-width="11" stroke-linecap="round"/>
      <path d="M146 222l20 20 20-20" stroke="#FCFBF8" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M142 256h48" stroke="#FCFBF8" stroke-width="11" stroke-linecap="round"/>
      </g>
      </svg>
    </div>
  </section>`;
}

function adDesk() {
  if (AD.mode !== 'network' || !AD.network.hilltop) return '';
  const unit = AD.network.hilltop;
  return `<aside class="ad ad--desk" data-ad="300 × 250" aria-label="مساحة إعلانية">
    <b class="ad__label">إعلان</b>
    <div class="ad__slot ad__slot--net">
      <iframe title="إعلان" scrolling="no" loading="lazy" width="${unit.width}" height="${unit.height}"
              style="border:0;width:${unit.width}px;height:${unit.height}px;display:block"
              srcdoc="${esc(htSnippet(unit))}"></iframe>
    </div>
  </aside>`;
}

function viewHome() {
  const s = state.stats;
  return `
  ${adHero()}
  <a class="search" href="${L('/search')}"><svg><use href="#i-search"/></svg><span>دوّر بالماركة أو الموديل…</span><i class="hint">بحث</i></a>
  <div class="stats">
    <div class="stat"><b>${fmt(s.files)}</b><span>ملف متاح</span></div>
    <div class="stat"><b>${fmt(s.brands)}</b><span>ماركة</span></div>
    <div class="stat"><b>${compact(s.downloads)}</b><span>التحميلات</span></div>
  </div>

  <div class="sharerow">${shareButton(location.origin + langPrefix() + '/', 'مكتبة سوفتات · سوفت وملفات قنوات الرسيفرات', 'شارك المكتبة')}</div>

  ${adPlaceholder('home-top', '728 × 90')}

  ${adDesk()}

  ${adSlot('320 × 100', 'v1')}

  <section class="sec" id="newest">
    <div class="shead"><h2>أحدث الملفات</h2><a href="${L('/new')}">كل الملفات ←</a></div>
    ${rows(newest(state.files).slice(0, 8))}
  </section>

  <section class="sec">
    <div class="shead"><h2>فهرس الماركات</h2><a href="${L('/brands')}">الكل ←</a></div>
    <div class="bidx">${state.brands.map(brandRow).join('')}</div>
  </section>

  ${adSlot('728 × 90', 'v3')}

  <section class="sec">
    <div class="shead"><h2>الأكثر تحميلًا</h2><a href="${L('/top')}">الترتيب ←</a></div>
    ${rows(byTop(state.files).slice(0, 5))}
  </section>

  <section class="appblock"><div class="appblock__txt"><h3>${isEN() ? 'The Mktabet Softat app' : 'تطبيق مكتبة سوفتات'}</h3><p>${isEN() ? 'The same library on your home screen, opening faster than the browser.' : 'نفس المكتبة على شاشة موبايلك، بتفتح أسرع من المتصفح.'}</p></div><a class="btn ink appblock__btn" href="/app/mktabetsoftat.apk">${isEN() ? 'Install the app' : 'ثبّت التطبيق'}</a><ol class="appblock__steps"><li>${isEN() ? 'Download the file.' : 'نزّل الملف.'}</li><li>${isEN() ? 'Allow your browser to install from unknown sources, once.' : 'اسمح للمتصفح بالتثبيت من مصادر غير معروفة، مرة واحدة.'}</li><li>${isEN() ? 'Open the file and install.' : 'افتح الملف وثبّت.'}</li></ol></section>
  <section class="blk">
    <h3>الملفات كلها متجرَّبة</h3>
    <p>كل سوفت وكل ملف قنوات بنجرّبه على الجهاز قبل النشر، وبنكتب تاريخ الإصدار وحجم الملف والملاحظات قبل ما تحمّل. لو الملف مش شغال معاك، ابعت لنا الموديل والسوفت الحالي وهنساعدك.</p>
  </section>
  ${footer()}`;
}

function viewBrands() {
  return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">الأقسام</div>
  <h1>كل الماركات</h1>
  <p class="deck">${state.stats.brands} ماركة و${state.stats.models} موديل و${state.stats.files} ملف. اختار ماركتك من تحت.</p>
  <section class="sec">
    <div class="shead"><h2>فهرس الماركات</h2><span>${state.stats.files} ملف</span></div>
    <div class="bidx">${state.brands.map(brandRow).join('')}</div>
  </section>
  ${adSlot('320 × 100', 'v4')}
  ${footer()}`;
}

function viewBrand(id, params) {
  const p = params || new URLSearchParams();
  const b = brandOf(id);
  const attrs = Array.isArray(b.attrs) ? b.attrs : [];
  const all = state.files.filter((f) => f.brand === id);
  const modelFilter = p.get('model') || '';
  const sel = {};
  attrs.forEach((a) => { const v = p.get(a.key); if (v) sel[a.key] = v; });
  const models = [...new Set([...(b.models || []), ...all.map((f) => f.model)])];
  if (!models.length && !all.length) return `${backLink('الأقسام', L('/brands'))}<div class="sempty"><b>مفيش ملفات للماركة دي</b><span>ارجع للأقسام واختار ماركة تانية</span></div>`;
  const files = all.filter((f) => (!modelFilter || f.model === modelFilter) && Object.keys(sel).every((k) => f.attrs && f.attrs[k] === sel[k]));
  const dl = all.reduce((sum, f) => sum + f.downloads, 0);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const qurl = (over) => {
    const u = new URLSearchParams();
    const m = has(over, 'model') ? over.model : modelFilter;
    if (m) u.set('model', m);
    attrs.forEach((a) => {
      const v = has(over, a.key) ? over[a.key] : sel[a.key];
      if (v) u.set(a.key, v);
    });
    const qs = u.toString();
    return L('/brand/' + encodeURIComponent(id)) + (qs ? '?' + qs : '');
  };
  const activeLabels = attrs.filter((a) => sel[a.key]).map((a) => {
    const o = (a.options || []).find((x) => x.v === sel[a.key]);
    return o ? o.label : sel[a.key];
  });
  const head = modelFilter || activeLabels.join(' · ') || 'كل الملفات';
  const attrRows = attrs.map((a) => `<div class="filterline">
    <span class="flabel">${esc(a.label)}</span>
    <div class="modelrow">
      <a class="${!sel[a.key] ? 'on' : ''}" href="${qurl({ [a.key]: '' })}">الكل</a>
      ${(a.options || []).map((o) => `<a class="${sel[a.key] === o.v ? 'on' : ''}" href="${qurl({ [a.key]: o.v })}">${esc(o.label)}</a>`).join('')}
    </div>
  </div>`).join('');
  const emptyModel = !!modelFilter && !all.some((f) => f.model === modelFilter);
  const empty = emptyModel
    ? `<div class="sempty"><b>موديل ${esc(modelFilter)} لسه من غير ملفات</b><span>المكتبة بتكبر أول بأول. لو عندك السوفت أو ملف القنوات للموديل ده ابعته وهينزل هنا.</span></div>
      <a class="btn ghost" style="display:block;text-align:center" href="${L('/brand/' + encodeURIComponent(id))}">رجوع لكل موديلات ${esc(b.ar)}</a>`
    : !all.length
    ? `<div class="sempty"><b>ماركة ${esc(b.ar)} لسه من غير ملفات</b><span>الموديلات جاهزة فوق، وأول ما ينزل سوفت أو ملف قنوات هيظهر هنا.</span></div>`
    : `<div class="sempty"><b>مفيش ملفات بالفلاتر دي</b><span>جرّب تشيل فلتر أو تختار موديل تاني</span></div>
      <a class="btn ghost" style="display:block;text-align:center" href="${L('/brand/' + encodeURIComponent(id))}">امسح الفلاتر</a>`;
  return `${backLink('الأقسام', L('/brands'))}
  <div class="kicker">الماركة</div>
  <h1>${esc(b.ar)}</h1>
  <p class="deck">${esc(b.en)} · ${all.length} ملف · ${models.length} موديل · ${compact(dl)} تحميل</p>
  <div class="sharerow">${shareButton(location.origin + langPrefix() + '/brand/' + encodeURIComponent(b.id), 'سوفتات ' + b.ar + ' · مكتبة سوفتات', 'شارك الماركة')}</div>
  ${adPlaceholder('brand-top', '728 × 90')}
  <div class="modelrow">
    <a class="${!modelFilter ? 'on' : ''}" href="${qurl({ model: '' })}">كل الموديلات</a>
    ${models.map((m) => `<a class="${modelFilter === m ? 'on' : ''}" href="${qurl({ model: m })}">${esc(m)}</a>`).join('')}
  </div>
  ${attrRows}
  <section class="sec">
    <div class="shead"><h2>${esc(head)}</h2><span>${files.length} ملف</span></div>
    ${files.length ? rows(newest(files)) : empty}
  </section>
  ${adSlot('320 × 100', 'v2')}
  ${footer()}`;
}

function isLoader(f) {
  return /loader|لودر/i.test(`${f.title || ''} ${f.model || ''} ${f.original || ''}`);
}

function viewList(kind) {
  let files = state.files.slice();
  let title = 'أحدث الملفات';
  let sub = '';
  let chips = '';
  if (kind === 'top') { files = byTop(files).slice(0, 20); title = 'الأكثر تحميلًا'; sub = 'أعلى 20 ملف في عدد التحميلات'; }
  else if (kind === 'channels') { files = newest(files.filter((f) => f.type === 'channels')); title = 'ملفات القنوات'; sub = 'كل ملفات القنوات مرتبة بالأحدث'; }
  else if (kind === 'tools' || kind === 'loaders') {
    const tools = files.filter((f) => f.type === 'tools');
    const loaders = tools.filter(isLoader);
    const others = tools.filter((f) => !isLoader(f));
    if (kind === 'loaders') {
      files = newest(loaders);
      title = 'لودرات';
      sub = 'برامج تفليش الرسيفر من الكمبيوتر (ويندوز) — مش بتتحط على الرسيفر';
    } else {
      files = newest(tools);
      title = 'برامج وأدوات';
      sub = 'أدوات ولودرات بتشتغل على الكمبيوتر مش على الرسيفر';
    }
    chips = `<div class="modelrow"><a class="${kind === 'tools' ? 'on' : ''}" href="${L('/type/tools')}">كل البرامج (${tools.length})</a><a class="${kind === 'loaders' ? 'on' : ''}" href="${L('/loaders')}">لودرات (${loaders.length})</a>${kind === 'tools' ? `<a href="${L('/type/tools')}" class="plain">برامج أخرى (${others.length})</a>` : ''}</div>`;
  }
  else { files = newest(files); sub = 'كل الملفات مرتبة بتاريخ الإصدار'; }
  return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">${kind === 'channels' ? 'ملفات قنوات' : kind === 'tools' ? 'برامج' : kind === 'loaders' ? 'لودر' : kind === 'top' ? 'الترتيب' : 'الأرشيف'}</div>
  <h1>${title}</h1>
  <p class="deck">${sub} · ${files.length} ملف</p>
  ${chips}
  <section class="sec">
    <div class="shead"><h2>${title}</h2><span>${files.length} ملف</span></div>
    ${rows(files)}
  </section>
  ${adSlot('320 × 100')}
  ${footer()}`;
}

function offlineFiles() {
  return (state.files || []).filter((f) => /أوفلاين|offline/i.test(`${f.brand || ''} ${f.model || ''} ${f.title || ''} ${f.notes || ''} ${f.original || ''}`));
}

function viewOffline() {
  const files = newest(offlineFiles());
  const body = files.length
    ? `<section class="sec">
         <div class="shead"><h2>ملفات الأوفلاين</h2><span>${files.length} ملف</span></div>
         ${rows(files)}
       </section>`
    : `<div class="sempty"><b>قسم الأوفلاين لسه بيتجهز</b><span>مفيش ملفات هنا لحد الآن. أول ما تنزل هتظهر في القسم ده زي باقي الأقسام.</span></div>`;
  const chipset = `<p class="offline-chip"><a href="${L('/offline/2507l')}">سوفت أوفلاين 2507L</a> — كل ملفات شيبست 2507L في صفحة واحدة</p>`;
  return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">أوفلاين</div>
  <h1>أوفلاين</h1>
  ${chipset}
  <p class="deck">سوفتات وملفات الأوفلاين · ${files.length} ملف</p>
  ${body}
  ${adSlot('320 × 100', 'v4')}
  ${footer()}`;
}

function viewFile(id) {
  const f = byId(id);
  if (!f) return `${backLink('الرئيسية', L('/'))}<div class="sempty"><b>الملف مش موجود</b><span>يمكن اتحذف أو اللينك قديم</span></div>`;
  const b = brandOf(f.brand);
  const similar = state.similar || [];
  const days = Object.keys(f.daily || {}).sort().slice(-7);
  const max = Math.max(1, ...days.map((d) => f.daily[d]));
  const bars = days.map((d) => `<i style="height:${Math.max(6, Math.round((f.daily[d] / max) * 100))}%" title="${f.daily[d]}"></i>`).join('');
  const dayNames = days.map((d) => `<span>${esc(new Intl.DateTimeFormat('ar-EG', { weekday: 'short' }).format(parseDate(d)))}</span>`).join('');
  return `${backLink(b.ar, L('/brand/' + f.brand))}
  <div class="kicker">${typeAr(f.type)}</div>
  <h1 class="ftitle">${esc(f.title.split('·')[0].trim())}</h1>
  ${f.title.includes('·') ? '<div class="vsub">' + esc(f.title.split('·').slice(1).join('·').trim()) + '</div>' : ''}
  <div class="path"><a href="${L('/brand/' + f.brand)}">${esc(b.ar)}</a><span class="sep">·</span><a href="${L('/brand/' + f.brand)}?model=${encodeURIComponent(f.model)}">${esc(f.model)}</a></div>
  <div class="sharerow">${shareButton(location.origin + langPrefix() + '/f/' + encodeURIComponent(f.id), f.title + ' · مكتبة سوفتات', 'شارك الملف')}${favButton(f)}</div>
  ${f.type === 'tools' ? '<div class="toolwarn">أداة بتشتغل على الكمبيوتر (ويندوز)، مش بتتحط على الرسيفر.</div>' : ''}
  ${f.hidden ? '<div class="hostnote warn"><b>الملف ده بيتعاد استضافته دلوقتي وهيرجع قريب.</b> اللينك القديم لسه شغال وهيرجّعك لنفس الصفحة.</div>' : f.via === 'mediafire' ? '<div class="hostnote">التحميل مستضاف على ميديافاير</div>' : f.via === 'archive' ? '<div class="hostnote">التحميل مستضاف على أرشيف الإنترنت</div>' : ''}

  <div class="metagrid">
    <div><span>الإصدار</span><b dir="ltr">${esc(f.version || '—')}</b></div>
    <div><span>تاريخ الإصدار</span><b class="ar">${f.date ? `<time datetime="${esc(f.date)}">${esc(dateFmt(parseDate(f.date)))}</time>` : '—'}</b>${f.date && !isEN() && hijri(parseDate(f.date)) ? `<em class="hijri ar">· ${esc(hijri(parseDate(f.date)))}</em>` : ''}</div>
    <div><span>حجم الملف</span><b class="ar">${esc(sizeText(f))}</b></div>
    <div class="fnrow"><span>اسم الملف</span><b class="fnval" dir="ltr">${esc(f.original || f.id)}</b></div>
    ${(() => { const lid = launcherFor(f); return lid ? `<div class="lrow"><span>اللانشر</span><b><a class="lbtn" href="${L('/f/' + encodeURIComponent(lid))}">تنزيل اللانشر</a></b></div>` : ''; })()}
    <div><span>عدد التحميلات</span><b id="dlcount" dir="ltr">${fmt(f.downloads)}</b></div>
    ${((b.attrs || []).filter((a) => f.attrs && f.attrs[a.key]).map((a) => {
      const o = (a.options || []).find((x) => x.v === f.attrs[a.key]);
      return `<div><span>${esc(a.label)}</span><b class="ar">${esc(o ? o.label : f.attrs[a.key])}</b></div>`;
    }).join(''))}
  </div>

  ${adSlot('320 × 100', 'v3')}

  <section class="blk">
    <h3>ملاحظات الإصدار</h3>
    <p>${esc(f.notes || 'لا توجد ملاحظات على الإصدار ده.')}</p>
  </section>

  <section class="blk">
    <h3>التحميلات آخر 7 أيام</h3>
    <div class="chart">${bars}</div>
    <div class="chart-x">${dayNames}</div>
  </section>

  <section class="blk">
    <h3>طريقة التحميل والتركيب</h3>
    <ol class="steps">
      <li>اضغط على زر التحميل تحت، وافتح الملف اللي اتحمّل على الكمبيوتر أو الموبايل.</li>
      <li>لو الملف مضغوط (ZIP أو RAR)، فك الضغط عنه على الفلاشة، وخلي الملف في الفلاشة الأساسي مش جوّا فولدر.</li>
      <li>وصل الفلاشة بالرسيفر، وادخل على قائمة USB أو التحديث، واختار الملف وابدأ.</li>
      <li>سيب الجهاز يخلص لوحده وما تفصلش الكهرباء عنه، وبعدها اعمل بحث تلقائي لو الملف سوفت.</li>
    </ol>
  </section>

  <section class="sec">
    <div class="shead"><h2>ملفات مشابهة</h2><span>${similar.length} ملف</span></div>
    ${rows(similar)}
  </section>
  ${adPlaceholder('file-end', '320 × 100')}
  ${adDesk()}
  ${footer()}
  <div class="dlbar"><div class="in">${state.paused ? `<button class="btn" disabled>الموقع موقوف مؤقتًا · التحميل هيرجع قريب</button>` : f.hidden ? `<button class="btn" disabled>الملف بيتعاد استضافته</button>` : `<a class="btn" id="dlbtn" href="${L('/download/' + encodeURIComponent(f.id))}" rel="nofollow"><svg aria-hidden="true"><use href="#i-download"/></svg> تحميل ${typeAr(f.type)} · ${esc(sizeText(f))}</a>`}</div></div>`;
}

function favButton(f) {
  const on = !!(state.me && (state.me.favorites || []).includes(f.id));
  const label = state.me ? (on ? 'محفوظ' : 'احفظ') : 'احفظ';
  return `<button class="sharebtn favbtn${on ? ' on' : ''}" type="button" id="favbtn" data-id="${esc(f.id)}" aria-pressed="${on}"><svg aria-hidden="true"><use href="#i-star"/></svg><span>${label}</span></button>`;
}


/* --------------------------- صفحات قانونية ------------------------------ */
const LEGAL_CONTACT = '<b class="soon">Contact coming soon</b>';
const legalPage = (title, sub, body) => `<div class="kicker">${sub}</div>
  <h1>${title}</h1>
  <section class="blk legal">${body}</section>`;

function viewPrivacy() {
  if (isEN()) return legalPage('Privacy policy', 'Mktabet Softat', `
    <p class="fine">Last updated: 28 December 2026</p>
    <h2>Who we are</h2>
    <p>Mktabet Softat is an Arabic site that indexes and hosts firmware and channel files for satellite receivers. The site does not ask visitors to create an account and does not ask for personal data to download any file.</p>
    <h2>Data we collect</h2>
    <ul>
      <li>Automatic technical data: device and browser type, operating system, the pages you visited, the file you downloaded and the time of the visit. This is used for visit statistics and to protect the site from automated downloading.</li>
      <li>We do not store the IP address of any visitor. To count unique visitors an address is turned into a one-way hash with a salt that changes every day, and that hash cannot be traced back to a person.</li>
      <li>We do not collect names, phone numbers or payment data from visitors.</li>
    </ul>
    <h2>Cookies and third-party advertising</h2>
    <ul>
      <li>The site uses cookies that are necessary to run the pages and to remember the chosen language (Arabic or English).</li>
      <li>Our own visit counter runs on this server, not on anyone else's. It sets one first-party cookie (from this site, not from any outside company) so that a returning browser is not counted as a new visitor, and it records which pages were opened and which files were downloaded. It stores no IP address, it does not follow you to other sites, and it does not run at all when your browser sends a Do Not Track signal.</li>
      <li>We use external advertising networks to show the ads that fund the site. Those networks may set cookies, pixels or similar identifiers on your browser and read your IP address and device type in order to measure ad performance and show relevant ads. We do not control those files and do not hold their data.</li>
      <li>You can disable or delete cookies from your browser settings and the site will remain usable.</li>
    </ul>
    <h2>How we use data</h2>
    <p>Running and improving the site, measuring visits and downloads, preventing abuse and automated downloading, and answering messages sent to us.</p>
    <h2>Sharing data</h2>
    <p>We do not sell visitor data and do not share it except with the technical providers that run the site and its advertising, or where a competent legal authority requires it.</p>
    <h2>Your rights</h2>
    <p>You can email us at the address below to request access to your technical data, its deletion, or to object to its use. We will reply within a reasonable period.</p>
    <h2>Children</h2>
    <p>The site is not directed at anyone under 13 and we do not knowingly collect their data.</p>
    <h2>Changes to this policy</h2>
    <p>We may update this page when our advertising or services change. The last-updated date appears at the top of the page.</p>
    <h2>Contact</h2>
    <p>For any privacy question or about a file published on the site: <b class="soon">Contact coming soon</b></p>`);
  return legalPage('سياسة الخصوصية', 'مكتبة سوفتات', `
    <p class="fine">آخر تحديث: 28 ديسمبر 2026</p>
    <h2>من نحن</h2>
    <p>«مكتبة سوفتات» موقع عربي لفهرسة وتحميل سوفتات أجهزة استقبال القنوات (الرسيفرات) وملفات القنوات. الموقع لا يطلب من الزائر تسجيل حساب ولا يطلب بيانات شخصية لتحميل أي ملف.</p>
    <h2>البيانات التي نجمعها</h2>
    <ul>
      <li>بيانات تقنية تلقائية: نوع الجهاز والمتصفح، نظام التشغيل، الصفحات التي زرتها، الملف الذي حمّلته، ووقت الزيارة. تُستخدم لإحصاءات الزيارات وحماية الموقع من التحميل الآلي.</li>
      <li>لا نخزّن عنوان IP لأي زائر. ولعدّ الزوار الفريدين يتحوّل العنوان إلى بصمة مشفّرة في اتجاه واحد (hash) بملح يتغيّر كل يوم، ولا يمكن الرجوع منها إلى شخص.</li>
      <li>لا نجمع أسماء ولا أرقام هواتف ولا بيانات دفع من الزوار.</li>
    </ul>
    <h2>الكوكيز وإعلانات الطرف الثالث</h2>
    <ul>
      <li>يستخدم الموقع كوكيز ضرورية لتشغيل الصفحات وتذكّر اللغة المختارة (عربي/إنجليزي).</li>
      <li>عدّاد الزيارات عندنا يعمل على خادم الموقع نفسه وليس عند أي شركة خارجية. يضع كوكي واحد من طرف أول (من موقعنا) حتى لا يُحسب المتصفح العائد زائرًا جديدًا، ويسجّل الصفحات التي فُتحت والملفات التي حُمّلت. لا يخزّن عنوان IP، ولا يتتبعك في مواقع أخرى، ولا يعمل إطلاقًا إذا كان متصفحك يرسل إشارة «عدم التتبع» (Do Not Track).</li>
      <li>نستعين بشبكات إعلانية خارجية لعرض الإعلانات التي تمول الموقع. هذه الشبكات قد تضع كوكيز أو بيكسل أو معرفات مشابهة على متصفحك، وتقرأ عنوان IP ونوع الجهاز، وذلك لقياس أداء الإعلانات وعرض إعلانات مناسبة. لا نتحكم في هذه الملفات ولا نملك بياناتها.</li>
      <li>يمكنك تعطيل الكوكيز أو حذفها من إعدادات متصفحك، وسيبقى الموقع قابلًا للاستخدام.</li>
    </ul>
    <h2>استخدام البيانات</h2>
    <p>تشغيل الموقع وتحسينه، قياس عدد الزيارات والتحميلات، منع الغش والتحميل الآلي، والرد على رسائل التواصل.</p>
    <h2>مشاركة البيانات</h2>
    <p>لا نبيع بيانات الزوار ولا نشاركها إلا مع مزوّدي الخدمات التقنية الذين يشغّلون الموقع والإعلانات، أو إذا طلبت ذلك جهة قانونية مختصة.</p>
    <h2>حقوقك</h2>
    <p>يمكنك مراسلتنا على البريد أدناه لطلب الاطلاع على بياناتك التقنية أو حذفها أو الاعتراض على استخدامها، وسنرد خلال مدة معقولة.</p>
    <h2>الأطفال</h2>
    <p>الموقع غير موجّه لمن هم دون 13 عامًا، ولا نجمع بياناتهم عن قصد.</p>
    <h2>تعديلات السياسة</h2>
    <p>قد نحدّث هذه الصفحة عند تغيير الإعلانات أو الخدمات، ويظهر تاريخ آخر تحديث في أعلى الصفحة.</p>
    <h2>التواصل</h2>
    <p>لأي سؤال عن الخصوصية أو عن ملف منشور على الموقع: <b class="soon">التواصل قريبًا</b></p>`);
}

function viewContact() {
  if (isEN()) return legalPage('Contact us', 'Mktabet Softat', `
    <p>Mktabet Softat is an Arabic site that indexes receiver firmware and channel files. To reach us:</p>
    <ul>
      <li>Contact: <b class="soon">Contact coming soon</b></li>
      <li>Reply time: one to three working days.</li>
    </ul>
    <h2>Reporting a file that belongs to you</h2>
    <p>If you own the rights to a file published on the site and want it removed, contact us through the line above once it is published and include:</p>
    <ol>
      <li>The file name and the link to its page on the site.</li>
      <li>The name of the rights holder or company.</li>
      <li>Evidence of your ownership or authorisation (the official page link or official correspondence).</li>
    </ol>
    <p>We review the request and remove the file or replace the link with an official source shortly after verification.</p>
    <h2>Advertising on the site</h2>
    <p>For advertising space (banner or sponsorship), use the contact line above once it is published and include your business name and the type of ad.</p>`);
  return legalPage('اتصل بنا', 'مكتبة سوفتات', `
    <p>«مكتبة سوفتات» موقع عربي لفهرسة سوفتات الرسيفرات وملفات القنوات. للتواصل معنا:</p>
    <ul>
      <li>التواصل: <b class="soon">التواصل قريبًا</b></li>
      <li>مدة الرد: من يوم إلى ثلاثة أيام عمل.</li>
    </ul>
    <h2>للإبلاغ عن ملف يخصك</h2>
    <p>إذا كنت مالك حقوق ملف منشور على الموقع وتريد إزالته، راسلنا على وسيلة التواصل أعلاه أول ما تُنشر واذكر:</p>
    <ol>
      <li>اسم الملف ورابط صفحته على الموقع.</li>
      <li>اسم الجهة أو الشركة صاحبة الحق.</li>
      <li>ما يثبت ملكيتك أو تفويضك (رابط الصفحة الرسمية أو مراسلة رسمية).</li>
    </ol>
    <p>نراجع الطلب ونزيل الملف أو نستبدل الرابط بمصدر رسمي خلال مدة قصيرة من التحقق.</p>
    <h2>للإعلان على الموقع</h2>
    <p>للاستفسار عن المساحات الإعلانية (بانر أو رعاية) راسلنا على وسيلة التواصل أعلاه أول ما تُنشر مع اسم النشاط ونوع الإعلان.</p>`);
}

function viewAccount() {
  const me = state.me;
  if (!me) {
    return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">حساب اختياري</div>
  <h1>حسابك في المكتبة</h1>
  <p class="deck">التصفح والتحميل شغالين من غير حساب خالص. الحساب بيفيدك لو عايز تحفظ ملفات وتلاقيها بسرعة على أي جهاز.</p>
  <div class="authcard">
    <div class="authtabs" id="authtabs"><button type="button" class="on" data-mode="login">دخول</button><button type="button" data-mode="signup">حساب جديد</button></div>
    <div class="field" id="fname" hidden><label for="auname">الاسم</label><input id="auname" type="text" autocomplete="name"></div>
    <div class="field"><label for="auemail">الإيميل</label><input id="auemail" type="email" inputmode="email" autocomplete="email" dir="ltr"></div>
    <div class="field"><label for="aupass">كلمة السر</label><input id="aupass" type="password" autocomplete="current-password" dir="ltr"><span class="hint">8 حروف على الأقل</span></div>
    <button class="btn" type="button" id="authgo">دخول</button>
    <div class="autherr" id="autherr" role="alert"></div>
  </div>
  ${footer()}`;
  }
  const favs = (me.favorites || []).map((id) => byId(id)).filter(Boolean);
  const dl = (me.downloads || []).map((d) => ({ id: d.id, title: d.title || (byId(d.id) || {}).title || d.id, ts: d.ts }));
  return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">حسابك</div>
  <h1>${esc(me.name || me.email)}</h1>
  <p class="deck">${esc(me.email)} · ${fmt(favs.length)} ملف محفوظ · ${fmt(dl.length)} تحميل في السجل</p>
  <div class="shead"><h2>الملفات المحفوظة</h2><span>${favs.length} ملف</span></div>
  ${favs.length ? rows(favs) : '<div class="sempty"><b>مفيش ملفات محفوظة</b><span>افتح أي ملف واضغط «احفظ» وهتلاقيه هنا.</span></div>'}
  ${dl.length ? `<div class="shead"><h2>آخر التحميلات</h2><span>${dl.length}</span></div>${dl.slice(0, 12).map((d) => `<a class="row" href="${L('/f/' + encodeURIComponent(d.id))}"><b>${esc(d.title)}</b><i>${esc((d.ts || '').slice(0, 10))}</i></a>`).join('')}` : ''}
  <button class="btn ghost" type="button" id="logoutbtn" style="margin-top:18px">خروج</button>
  ${footer()}`;
}

function wireAccount() {
  const tabs = document.getElementById('authtabs');
  const go = document.getElementById('authgo');
  const err = document.getElementById('autherr');
  const nameField = document.getElementById('fname');
  let mode = 'login';
  const say = (t) => { if (err) err.textContent = t || ''; };
  if (tabs) {
    tabs.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      mode = b.dataset.mode;
      tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      if (nameField) nameField.hidden = mode !== 'signup';
      if (go) go.textContent = mode === 'signup' ? 'اعمل حساب' : 'دخول';
      say('');
    }));
  }
  if (go) {
    go.addEventListener('click', async () => {
      const email = (document.getElementById('auemail') || {}).value || '';
      const password = (document.getElementById('aupass') || {}).value || '';
      const name = (document.getElementById('auname') || {}).value || '';
      go.disabled = true;
      say('');
      try {
        const r = await fetch('/api/auth/' + mode, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, name }) });
        const d = await r.json();
        if (d.ok) { state.me = d.user; toast(mode === 'signup' ? 'تم إنشاء الحساب' : 'أهلاً بيك'); route(); }
        else say(d.error || 'مش قادر أكمل');
      } catch (_) { say('الاتصال مش تمام، جرّب تاني'); }
      go.disabled = false;
    });
  }
  const out = document.getElementById('logoutbtn');
  if (out) out.addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    state.me = null;
    toast('خرجت من الحساب');
    route();
  });
}

async function loadMe() {
  try {
    const r = await fetch('/api/me', { cache: 'no-store' });
    const d = await r.json();
    state.me = d && d.ok ? d.user : null;
  } catch (_) { state.me = null; }
}

function viewSearch() {
  return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">بحث</div>
  <h1>دوّر على ملفك</h1>
  <p class="deck">اكتب اسم الماركة، أو رقم الموديل، أو نوع الملف. جرّب بالإنجليزي لو العربي مطلعش نتيجة.</p>
  <div class="search"><svg><use href="#i-search"/></svg><input id="q" type="search" placeholder="إيكولينك، كيوماكس H4، ملف قنوات…" value="${esc(state.q)}" autocomplete="off"></div>
  <div class="modelrow" id="qchips">
    <a href="#" data-q="ملف قنوات">ملفات قنوات</a>
    <a href="#" data-q="سوفت">سوفتات</a>
    <a href="#" data-q="إيكولينك">إيكولينك</a>
    <a href="#" data-q="كيوماكس">كيوماكس</a>
    <a href="#" data-q="تايجر">تايجر</a>
    <a href="#" data-q="ستارسات">ستارسات</a>
  </div>
  <div id="achips">${attrGroups().map((g) => `<div class="filterline">
    <span class="flabel">${esc(g.label)}</span>
    <div class="modelrow">
      <a href="#" data-k="${g.key}" data-v="" class="${!state.f[g.key] ? 'on' : ''}">الكل</a>
      ${g.options.map((o) => `<a href="#" data-k="${g.key}" data-v="${esc(o.v)}" class="${state.f[g.key] === o.v ? 'on' : ''}">${esc(o.label)}</a>`).join('')}
    </div>
  </div>`).join('')}</div>
  <div id="sres" class="sres"></div>
  ${footer()}`;
}

function runSearch() {
  const box = $('#sres');
  if (!box) return;
  const q = state.q.trim().toLowerCase();
  const keys = Object.keys(state.f || {}).filter((k) => state.f[k]);
  if (!q && !keys.length) { box.innerHTML = `<div class="sempty"><b>ابدأ الكتابة</b><span>مثلًا: كيوماكس H4 أو ملف قنوات</span></div>`; return; }
  const qs = new URLSearchParams();
  if (q) qs.set('q', state.q.trim());
  for (const k of keys) qs.set(k, state.f[k]);
  const token = (runSearch.seq = (runSearch.seq || 0) + 1);
  fetch('/api/search?' + qs.toString(), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : { files: [] }))
    .then((d) => { if (token === runSearch.seq) paintResults(box, d.files || [], q); })
    .catch(() => {});
  return;
}
function paintResults(box, res, q) {
  if (state.paused) { box.innerHTML = '<div class="sempty"><b>الموقع موقوف مؤقتًا</b><span>البحث والتحميل هيرجعوا قريب.</span></div>'; return; }
  const label = q ? esc(state.q) : 'فلاتر';
  if (res.length) {
    box.innerHTML = `<div class="shead" style="margin-top:22px"><h2>${res.length} نتيجة</h2><span>${label}</span></div>` + rows(newest(res));
    return;
  }
  box.innerHTML = `<div class="sempty"><b>${q ? 'مفيش نتائج لـ "' + esc(state.q) + '"' : 'مفيش ملفات بالفلاتر دي'}</b><span>جرّب اسم الماركة بالإنجليزي أو رقم الموديل</span></div>`
    + `<div class="reqbox" id="reqbox"><h3>مش موجود؟ اطلبه</h3>`
    + `<p>اكتب اسم الموديل أو الملف اللي بتدور عليه وهنحاول نجيبه وننزّله هنا.</p>`
    + `<div class="reqrow"><input id="reqq" type="text" maxlength="120" placeholder="مثال: سوفت ترومان 150 — ملف قنوات نايل سات 2026" value="${esc(state.q || '')}" autocomplete="off"><button class="btn ink" type="button" id="reqbtn">اطلبه</button></div>`
    + `<p class="reqnote" id="reqnote"></p></div>`;
  if (q) logMiss(state.q);
}

function logMiss(q) {
  try {
    const key = 'sofa_miss_' + String(q).trim().toLowerCase();
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    fetch('/api/missed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: q, lang: isEN() ? 'en' : 'ar' }) }).catch(() => {});
  } catch (_) {}
}

function wireRequest() {
  const btn = document.getElementById('reqbtn');
  const inp = document.getElementById('reqq');
  const note = document.getElementById('reqnote');
  if (!btn || !inp || btn.dataset.wired) return;
  btn.dataset.wired = '1';
  const send = async () => {
    const v = inp.value.trim();
    if (!v) { if (note) note.textContent = 'اكتب اسم الملف الأول'; return; }
    btn.disabled = true;
    try {
      const r = await fetch('/api/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: v }) });
      if (note) note.textContent = r.ok ? 'وصلنا طلبك، وهنحاول ننزّله قريب.' : 'مش قادر أبعت الطلب، جرّب تاني.';
      if (r.ok) inp.value = '';
    } catch (_) { if (note) note.textContent = 'مش قادر أبعت الطلب، جرّب تاني.'; }
    btn.disabled = false;
  };
  btn.addEventListener('click', send);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
}

/* ------------------------------- admin ---------------------------------- */
function renderAttrFields() {
  const box = $('#attrfields');
  if (!box) return;
  const b = brandOf($('#brandsel').value);
  const attrs = Array.isArray(b.attrs) ? b.attrs : [];
  if (!attrs.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = 'grid';
  box.innerHTML = attrs.map((a) => `<div class="field"><label>${esc(a.label)}</label>
    <select data-attr="${a.key}"><option value="">غير محدد</option>${(a.options || []).map((o) => `<option value="${esc(o.v)}">${esc(o.label)}</option>`).join('')}</select>
  </div>`).join('');
}

function loadMissed() {
  const box = document.getElementById('missedbox');
  if (!box) return;
  fetch('/api/admin/missed', { headers: { 'X-Admin-Token': state.token }, cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d) return;
      const top = (d.top || []).map((x) => `<li><b>${esc(x.q)}</b> <span>${x.n}</span></li>`).join('') || '<li>مفيش لحد الآن</li>';
      const reqs = (d.requests || []).map((x) => `<li><b>${esc(x.q)}</b> <span>${esc((x.ts || '').slice(0, 10))}</span></li>`).join('') || '<li>مفيش طلبات لحد الآن</li>';
      box.innerHTML = `<h3>اللي الناس بتدوّر عليه ومش موجود (${(d.totals && d.totals.missed) || 0})</h3><ol class="misslist">${top}</ol>`
        + `<h3>طلبات الزوار (${(d.totals && d.totals.requests) || 0})</h3><ol class="misslist">${reqs}</ol>`;
    })
    .catch(() => {});
}

function viewAdmin() {
  if (!state.token) {
    return `${backLink('الرئيسية', L('/'))}
    <div class="kicker">لوحة التحكم</div>
    <h1>تسجيل الدخول</h1>
    <p class="deck">الصفحة دي للإدارة. منها ترفع سوفت أو ملف قنوات جديد، وتشوف التحميلات، وتمسح أي ملف.</p>
    <section class="blk">
      <h3>تسجيل الدخول</h3>
      <div class="field"><label for="user">اسم المستخدم</label><input id="user" type="text" placeholder="mohamed" autocomplete="username" dir="ltr"></div>
      <div class="field"><label for="pass">كلمة السر</label><input id="pass" type="password" placeholder="••••••••" autocomplete="current-password" dir="ltr"></div>
      <button class="btn ink" id="loginbtn">دخول</button>
    </section>`;
  }
  const recent = newest(state.allFiles || state.files).slice(0, 10);
  return `${backLink('الرئيسية', L('/'))}
  <div class="kicker">لوحة التحكم</div>
  <h1>لوحة التحكم</h1>
  <p class="deck">من هنا بتنشر ملف جديد في دقيقة، والعداد بيبدأ من صفر ويزيد مع كل تحميل.</p>

  <div class="statgrid">
    <div><b>${fmt(state.stats.files)}</b><span>ملف منشور</span></div>
    <div><b>${compact(state.stats.downloads)}</b><span>إجمالي التحميلات</span></div>
    <div><b>${fmt(state.stats.brands)}</b><span>ماركة</span></div>
    <div><b>${fmt(state.stats.models)}</b><span>موديل</span></div>
  </div>

  <section class="blk" id="pauseblk">
    <h3>إيقاف الموقع مؤقتًا</h3>
    <p id="pausestate">…</p>
    <button class="btn ink" id="pausebtn" type="button">…</button>
  </section>

  <section class="blk" id="pwblk">
    <h3>تغيير كلمة السر</h3>
    <div class="field"><label for="pwcur">كلمة السر الحالية</label><input id="pwcur" type="password" autocomplete="current-password" dir="ltr"></div>
    <div class="field"><label for="pwnew">كلمة السر الجديدة</label><input id="pwnew" type="password" autocomplete="new-password" dir="ltr"><span class="hint">10 حروف على الأقل</span></div>
    <button class="btn ink" id="pwbtn" type="button">حفظ كلمة السر</button>
  </section>

  <section class="blk">
    <h3>رفع ملف جديد</h3>
    <form id="upform">
      <div class="field"><label>عنوان الملف</label><input id="title" placeholder="اكتب عنوان الملف زي ما تحب يظهر في الموقع"></div>
      <div class="field"><label>الماركة</label>
        <select id="brandsel">${(state.allBrands || state.brands).map((b) => `<option value="${b.id}">${esc(b.ar)} · ${esc(b.en)}</option>`).join('')}<option value="__new">+ ماركة جديدة</option></select>
      </div>
      <div class="grid2" id="newbrand" style="display:none">
        <div class="field"><label>اسم الماركة بالعربي</label><input id="brandAr" placeholder="مثال: سيناتور"></div>
        <div class="field"><label>بالإنجليزي</label><input id="brandEn" placeholder="Senator"></div>
      </div>
      <div class="grid2">
        <div class="field"><label>الموديل</label><input id="model" placeholder="مثال: H4" required></div>
        <div class="field"><label>النوع</label><select id="type"><option value="software">سوفت</option><option value="channels">ملف قنوات</option><option value="tools">برامج (أدوات ولودرات)</option></select></div>
      </div>
      <div class="grid2" id="attrfields" style="display:none"></div>
      <div class="grid2">
        <div class="field"><label>الإصدار</label><input id="version" placeholder="2.05"></div>
        <div class="field"><label>التاريخ</label><input id="date" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
      </div>
      <div class="field"><label>ملاحظات الإصدار</label><textarea id="notes" placeholder="إيه الجديد في السوفت أو الملف؟"></textarea></div>
      <div class="field"><label>الملف</label>
        <label class="file-drop" id="drop" for="file"><span id="droptxt">اضغط لاختيار الملف (BIN أو ZIP أو RAR)</span><input id="file" type="file" hidden></label>
      </div>
      <div class="prog" id="prog"><i></i></div>
      <button class="btn" type="submit" id="upbtn"><svg><use href="#i-upload"/></svg> نشر الملف</button>
    </form>
  </section>

  <section class="blk">
    <h3>أحدث الملفات</h3>
    ${recent.map((f) => `<div class="adminrow">
      <span class="tagon">${f.type === 'channels' ? 'قنوات' : f.type === 'tools' ? 'برامج' : 'سوفت'}</span>
      <span class="t"><b>${esc(f.title)}</b><span>${esc(f.model)} · ${esc(sizeText(f))} · ${fmt(f.downloads)} تحميل</span></span>
      <button class="btn-mini danger" data-del="${f.id}" aria-label="حذف"><svg style="width:14px;height:14px"><use href="#i-trash"/></svg></button>
    </div>`).join('')}
  </section>
  <section class="blk"><div id="missedbox"><p class="muted">…</p></div></section>
  <button class="btn ghost" id="logout" style="margin-top:18px">خروج</button>
  ${footer()}`;
}

/* ------------------------------- guides --------------------------------- */
function guideLink(text) {
  return esc(text).replace(/\[\[a:([^|\]]+)\|([^\]]+)\]\]/g, (m, p, label) => `<a href="${L(p)}">${label}</a>`);
}
function guideBlocks(blocks) {
  return (blocks || []).map((b) => {
    if (b.t === 'ul') return '<ul>' + b.items.map((i) => `<li>${guideLink(i)}</li>`).join('') + '</ul>';
    if (b.t === 'ol') return '<ol>' + b.items.map((i) => `<li>${guideLink(i)}</li>`).join('') + '</ol>';
    return `<p>${guideLink(b.text)}</p>`;
  }).join('');
}
function guideHtml(g) {
  const faq = (g.faq && g.faq.length)
    ? `<section class="faq"><h2>${isEN() ? 'Common questions' : 'أسئلة شائعة'}</h2>`
      + g.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${guideLink(f.a)}</p>`).join('') + '</section>'
    : '';
  const links = g.links || { models: [], hub: '/type/channels' };
  const fileBlock = `<section class="guide-files"><h2>${isEN() ? 'Files' : 'الملفات'}</h2>`
    + (links.brand ? `<p><a href="${L('/brand/' + encodeURIComponent(links.brand.id))}">${isEN() ? 'All ' + esc(links.brand.en) + ' files' : 'كل ملفات ' + esc(links.brand.ar)} (${links.brand.count})</a></p>` : '')
    + ((g.files || []).length ? '<ul>' + g.files.map((f) => `<li><a href="${L(f.path)}">${esc(f.title)}</a> <span>${esc(f.size)}</span></li>`).join('') + '</ul>' : '')
    + `<p><a href="${L(links.hub)}">${isEN() ? 'All channel files' : 'كل ملفات القنوات'}</a></p></section>`;
  const related = `<section class="guide-rel"><h2>${isEN() ? 'Useful pages' : 'صفحات مفيدة'}</h2><ul>`
    + [['/nilesat', isEN() ? 'Nile Sat channel files' : 'ملفات قنوات نايل سات'],
       ['/type/channels', isEN() ? 'All channel files' : 'كل ملفات القنوات'],
       ['/loaders', isEN() ? 'Receiver loaders' : 'اللودرات'],
       ['/brands', isEN() ? 'All brands' : 'كل الماركات']]
      .map((x) => `<li><a href="${L(x[0])}">${esc(x[1])}</a></li>`).join('') + '</ul></section>';
  return `<nav class="crumbs"><a href="${L('/')}">${isEN() ? 'Home' : 'الرئيسية'}</a> · <a href="${L('/guide/channels')}">${isEN() ? 'Install guides' : 'أدلة التركيب'}</a> · ${esc(g.h1)}</nav>`
    + `<article class="guide"><h1>${esc(g.h1)}</h1>` + guideBlocks(g.intro)
    + g.sections.map((sec) => `<h2>${esc(sec.h2)}</h2>` + guideBlocks(sec.blocks)).join('')
    + faq + fileBlock + related + '</article>';
}
function nilesatCard(it) {
  return `<article class="dl-card"><h3>${esc(it.title)}</h3>`
    + `<p class="dl-meta"><span dir="ltr">${esc(it.file)}</span> · <b dir="ltr">${esc(it.mb)}</b> ${isEN() ? 'MB' : 'ميجا'}</p>`
    + `<p class="dl-md5">MD5: <span dir="ltr">${esc(it.md5)}</span></p>`
    + `<a class="btn ink" href="${esc(it.link)}" target="_blank" rel="noopener nofollow">${isEN() ? 'Download' : 'تحميل'}</a></article>`;
}
function viewChipset(key) {
  return `<div data-chipset="${esc(key)}"><p class="muted">…</p></div>` + footer();
}
function loadChipset(key) {
  fetch('/api/chipset/' + encodeURIComponent(key), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const el = document.querySelector('[data-chipset]');
    if (!el || !d) return;
    const groups = new Map();
    for (const f of d.files) {
      if (!groups.has(f.brand)) groups.set(f.brand, []);
      groups.get(f.brand).push(f);
    }
    const rows = Array.from(groups.entries()).map(([bid, list]) => {
      const b = brandOf(bid);
      return `<h2>${esc(isEN() ? (b.en || b.ar) : b.ar)} (${list.length})</h2><ul class="chiplist">`
        + list.map((f) => `<li><a href="${L('/f/' + encodeURIComponent(f.id))}">${esc(f.title)}</a> <span>${esc(f.date || '')}</span></li>`).join('')
        + '</ul>';
    }).join('');
    el.outerHTML = `<nav class="crumbs"><a href="${L('/')}">${isEN() ? 'Home' : 'الرئيسية'}</a> · <a href="${L('/offline')}">${isEN() ? 'Offline' : 'أوفلاين'}</a> · 2507L</nav>`
      + `<article class="guide"><h1>${isEN() ? '2507L offline firmware' : 'سوفت أوفلاين 2507L'}</h1>`
      + `<p class="deck">${isEN() ? 'Every file in the library on the 2507L chipset, newest first. These are full offline files, so the receiver works without a subscription card.' : 'كل ملفات المكتبة اللي على شيبست 2507L، الأحدث الأول. دي ملفات أوفلاين كاملة، يعني الرسيفر بيشتغل من غير كارت اشتراك.'}</p>`
      + `<p class="nilesat-updated">${isEN() ? 'Files: ' : 'عدد الملفات: '}${d.count}</p>` + rows
      + `<section class="guide-rel"><h2>${isEN() ? 'Useful pages' : 'صفحات مفيدة'}</h2><ul>`
      + `<li><a href="${L('/offline')}">${isEN() ? 'All offline files' : 'كل ملفات الأوفلاين'}</a></li>`
      + `<li><a href="${L('/guide/ali')}">${isEN() ? 'How to update an ALI receiver' : 'طريقة تحديث رسيفر ALI'}</a></li>`
      + `<li><a href="${L('/loaders')}">${isEN() ? 'Loaders' : 'اللودرات'}</a></li></ul></section></article>`;
  }).catch(() => {});
}

function viewNilesat() {
  return `<div data-nilesat><p class="muted">…</p></div>` + footer();
}
function loadNilesat() {
  fetch('/api/nilesat', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
    const el = document.querySelector('[data-nilesat]');
    if (!el || !d || !d.items) return;
    const singles = d.items.filter((x) => x.kind === 'single');
    const bundle = d.items.filter((x) => x.kind === 'bundle');
    const site = d.site || { count: 0, newest: '', models: [] };
    const onSite = `<section class="guide-files"><h2>${isEN() ? 'Channel files on the site' : 'ملفات القنوات على الموقع'}</h2>`
      + `<p>${isEN() ? 'The library already carries ' + site.count + ' channel files, hosted here and downloading directly from the site.' : 'المكتبة فيها ' + site.count + ' ملف قنوات مستضاف على الموقع نفسه، بينزل تحميل مباشر من غير ما تسيب الصفحة.'}</p>`
      + '<ul>' + (site.models || []).map((m) => `<li><a href="${L('/brand/' + encodeURIComponent(m.brand))}?model=${encodeURIComponent(m.model)}">${esc(m.model)}</a> (${m.n}${isEN() ? ')' : ' ملف)'}</li>`).join('') + '</ul>'
      + `<p><a href="${L('/type/channels')}">${isEN() ? 'All channel files' : 'كل ملفات القنوات'}</a></p></section>`;
    const steps = `<section class="guide-steps"><h2>${isEN() ? 'How to install it' : 'طريقة التركيب'}</h2><ol>`
      + (isEN()
        ? '<li>Format a USB stick as FAT32 and put the .bin file at its root, not inside a folder.</li><li>Unplug the receiver, insert the stick, plug it back in.</li><li>From the remote: Menu, then Expansion or USB, then Channel List, pick the file and choose Upgrade.</li><li>Wait 30 seconds to two minutes, then restart the receiver from the remote.</li>'
        : '<li>فرمت الفلاشة FAT32 وحط ملف <bdi>.bin</bdi> على الروت، مش جوه فولدر.</li><li>افصل الرسيفر من الكهربا، حط الفلاشة، ورجّع الكهربا.</li><li>من الريموت: <bdi>Menu</bdi> ثم التوسعة أو <bdi>USB</bdi> ثم ملف القنوات، اختار الملف واختار تحميل.</li><li>استنى من ٣٠ ثانية لدقيقتين، وبعدين اقفل الرسيفر وافتحه من الريموت.</li>')
      + `</ol><p><a href="${L('/guide/channels')}">${isEN() ? 'The full step-by-step guide' : 'الدليل الكامل خطوة بخطوة'}</a></p></section>`;
    const updated = `<p class="nilesat-updated">${isEN() ? 'Last updated: ' : 'آخر تحديث: '}<bdi>${esc(site.newest || '')}</bdi></p>`;
    el.outerHTML = `<nav class="crumbs"><a href="${L('/')}">${isEN() ? 'Home' : 'الرئيسية'}</a> · <a href="${L('/type/channels')}">${isEN() ? 'Channel files' : 'ملفات القنوات'}</a> · ${isEN() ? 'Nile Sat 2026' : 'نايل سات 2026'}</nav>`
      + `<article class="guide nilesat"><h1>${isEN() ? 'Nile Sat 2026 channel file — direct download' : 'ملف قنوات نايل سات 2026 — تحميل مباشر'}</h1>`
      + `<p class="deck">${isEN() ? 'The Nile Sat 2026 channel file, ready to load: pick the single file for your receiver first. It is small, and it is what most receivers need.' : 'ملف قنوات نايل سات 2026 جاهز للتركيب. اختار الملف المنفرد اللي يناسب جهازك الأول: حجمه صغير، وهو اللي بيحتاجه أغلب الأجهزة.'}</p>`
      + updated + onSite
      + `<h2>${isEN() ? 'Single files' : 'الملفات المنفردة'}</h2><div class="dl-grid">${singles.map(nilesatCard).join('')}</div>`
      + `<h2>${isEN() ? 'Full package' : 'الباكدج الكامل'}</h2><p>${isEN() ? 'If you want everything at once: 293 channel files for all the models in one package, 208 MB.' : 'لو عايز كل حاجة مرة واحدة: 293 ملف قنوات لكل الموديلات في باكدج واحد، 208 ميجا.'}</p>`
      + `<div class="dl-grid">${bundle.map(nilesatCard).join('')}</div>`
      + `<section class="credit"><h2>${isEN() ? 'Credit' : 'حقوق الملفات'}</h2><p>${isEN() ? 'These channel files were collected by Samir Rashwan and published by Kimo Sat; the package itself carries the same notice.' : 'الملفات دي جمعها <b>سمير رشوان</b> وطلعها <b>كيمو سات</b>، والباكدج نفسه فيه نفس التنويه. الحقوق لأصحابها.'}</p></section>`
      + steps
      + `<p class="guide-next"><a href="${L('/guide/channels')}">${isEN() ? 'How to install a channel file, step by step' : 'طريقة تركيب ملف القنوات خطوة بخطوة'}</a></p></article>`;
    document.title = (isEN() ? 'Nile Sat 2026 channel file — direct download' : 'ملف قنوات نايل سات 2026 — تحميل مباشر') + ' · ' + (isEN() ? 'Mktabet Softat' : 'مكتبة سوفتات');
  }).catch(() => {
    const el = document.querySelector('[data-nilesat]');
    if (el) el.outerHTML = `<div class="sempty"><b>${isEN() ? 'Could not load the files' : 'مش قادر أحمّل الملفات'}</b><span><a href="${L('/type/channels')}">${isEN() ? 'All channel files' : 'كل ملفات القنوات'}</a></span></div>`;
  });
}
function viewGuide(slug) {
  return `<div data-guide="${esc(slug)}"><p class="muted">…</p></div>` + footer();
}
function loadGuide(slug) {
  fetch('/api/guide/' + encodeURIComponent(slug), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((g) => {
      const el = document.querySelector('[data-guide]');
      if (!el) return;
      if (!g || !g.h1) { el.outerHTML = `<div class="sempty"><b>${isEN() ? 'Guide not found' : 'الدليل مش موجود'}</b><span><a href="${L('/guide/channels')}">${isEN() ? 'All guides' : 'كل الأدلة'}</a></span></div>`; return; }
      el.outerHTML = guideHtml(g);
      document.title = g.h1 + ' · ' + (isEN() ? 'Mktabet Softat' : 'مكتبة سوفتات');
    })
    .catch(() => {});
}

/* ------------------------------- router --------------------------------- */
function setNav(name) {
  document.querySelectorAll('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.nav === name));
  document.querySelectorAll('#mastnav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === name));
  app().classList.toggle('with-dl', name === 'file');
}

function currentPath() {
  const hsh = location.hash.replace(/^#/, '');
  if (hsh) return hsh;
  const p = (location.pathname.replace(/^\/en(?=\/|$)/, '').replace(/\/+$/, '')) || '/';
  const STATIC_ROUTES = ['/brands', '/search', '/new', '/top', '/type/channels', '/type/tools', '/loaders', '/offline', '/privacy', '/contact', '/account', '/admin', '/nilesat', '/support'];
  if (/^\/(brand|f|guide|offline)\/[^/]+$/.test(p) || STATIC_ROUTES.indexOf(p) !== -1) return p + location.search;
  return '/';
}

function navigate(path, replace) {
  try {
    if (replace) history.replaceState(null, '', path);
    else history.pushState(null, '', path);
  } catch (_) { location.assign(path); return; }
  route();
}

/* one delegated listener: same-origin links navigate without a reload, so every
   internal link stays a real URL a crawler can follow */
function wireLinks() {
  if (wireLinks.done) return;
  wireLinks.done = true;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target || a.hasAttribute('download')) return;
    const href = a.getAttribute('href') || '';
    if (href.charAt(0) !== '/' || href.charAt(1) === '/') return;
    if (href.indexOf('/download/') === 0 || href.indexOf('/api/') === 0) return;
    let u;
    try { u = new URL(a.href, location.origin); } catch (_) { return; }
    if (u.host !== location.host) return;
    e.preventDefault();
    navigate(u.pathname + u.search);
  });
  window.addEventListener('popstate', () => route());
}

/* private visitor counter: the first load is counted server-side, so only
   in-app navigations beacon */
let __pvFirst = true;
function pv(path) {
  if (__pvFirst) { __pvFirst = false; return; }
  try {
    const dnt = navigator.doNotTrack || window.doNotTrack || navigator.msDoNotTrack;
    if (dnt === '1' || dnt === 'yes' || navigator.globalPrivacyControl === true) return;
    const body = JSON.stringify({ p: path });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/pv', new Blob([body], { type: 'application/json' }));
    else fetch('/api/pv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  } catch (_) {}
}

function mountStickyAd() {
  if (sessionStorage.getItem('adsticky_closed') === '1') return;
  if (document.querySelector('.dlbar')) return; /* صفحة الملف فيها شريط تحميل ثابت — مش هنحط إعلان فوقه */
  let el = document.getElementById('adsticky');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'adsticky';
    el.className = 'ad ad--ph ad--sticky';
    el.setAttribute('data-ad-slot', 'mobile-sticky');
    el.setAttribute('aria-label', 'مساحة إعلانية');
    const netUnit = AD.mode === 'network' ? AD.network.banner.small : null;
    el.innerHTML = '<b class="ad__label">إعلان</b>' + (netUnit
      ? '<div class="ad__box ad__box--net"><iframe title="إعلان" scrolling="no" loading="lazy" width="' + netUnit.width + '" height="' + netUnit.height + '" style="border:0;width:' + netUnit.width + 'px;height:' + netUnit.height + 'px;display:block" srcdoc="' + esc(netSnippet(netUnit)) + '"></iframe></div>'
      : '<div class="ad__box" data-ad-code="mobile-sticky"><span class="ad__hint">320 × 50</span></div>') + '<button class="ad__close" type="button" aria-label="إغلاق الإعلان">×</button>';
    el.querySelector('.ad__close').addEventListener('click', () => {
      sessionStorage.setItem('adsticky_closed', '1');
      document.body.classList.remove('has-sticky-ad');
      el.remove();
    });
    document.body.appendChild(el);
  }
  document.body.classList.add('has-sticky-ad');
}

async function route() {
  const raw = currentPath();
  const [path, qs] = raw.split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (_) { return p; } });
  if (parts[0] === 'search' && params.get('q')) state.q = params.get('q');
  try { await loadRouteData(parts, params); }
  catch (_) { return; }   // the server already sent this page's HTML; leave it be
  pv(raw.split('?')[0] || '/');
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  let html = '';
  let nav = 'home';
  if (parts.length === 0) { html = viewHome(); }
  else if (parts[0] === 'brands') { html = viewBrands(); nav = 'brands'; }
  else if (parts[0] === 'brand') { html = viewBrand(parts[1], params); nav = 'brands'; }
  else if (parts[0] === 'file' || parts[0] === 'f') { html = viewFile(parts[1]); nav = 'file'; }
  else if (parts[0] === 'search') { html = viewSearch(); nav = 'search'; }
  else if (parts[0] === 'admin') { html = viewAdmin(); nav = 'admin'; }
  else if (parts[0] === 'account') { html = viewAccount(); }
  else if (parts[0] === 'support') { html = viewSupport(); }
  else if (parts[0] === 'privacy') { html = viewPrivacy(); }
  else if (parts[0] === 'contact') { html = viewContact(); }
  else if (parts[0] === 'new') { html = viewList('new'); }
  else if (parts[0] === 'top') { html = viewList('top'); }
  else if (parts[0] === 'type' && parts[1] === 'channels') { html = viewList('channels'); }
  else if (parts[0] === 'type' && parts[1] === 'tools') { html = viewList('tools'); }
  else if (parts[0] === 'loaders') { html = viewList('loaders'); }
  else if (parts[0] === 'offline' && parts[1]) { html = viewChipset(parts[1]); }
  else if (parts[0] === 'offline') { html = viewOffline(); }
  else if (parts[0] === 'guide') { html = viewGuide(parts[1] || 'channels'); }
  else if (parts[0] === 'nilesat') { html = viewNilesat(); }
  else { html = viewHome(); }
  app().innerHTML = html;
  mountStickyAd();
  document.title = titleFor(parts);
  setNav(nav);
  if (typeof applyI18n === 'function') applyI18n(document.body);
  afterRender(parts);
  mountAds();
  if (location.hash && (parts[0] === 'brand' || parts[0] === 'file') && parts[1]) {
    const clean = (typeof SOFA_LANG !== 'undefined' && SOFA_LANG === 'en' ? '/en' : '') + (parts[0] === 'brand' ? '/brand/' : '/f/') + encodeURIComponent(parts[1]);
    try { history.replaceState(null, '', clean); } catch (_) {}
  }
}

function titleFor(parts) {
  const SITE = 'مكتبة سوفتات';
  if (!parts.length) return SITE + ' · سوفت وملفات قنوات الرسيفرات';
  if (parts[0] === 'file' || parts[0] === 'f') { const f = byId(parts[1]); return f ? f.title + ' · ' + SITE : SITE; }
  if (parts[0] === 'brand') { const b = brandOf(parts[1]); return b.ar + ' · ' + SITE; }
  if (parts[0] === 'brands') return 'كل الماركات · ' + SITE;
  if (parts[0] === 'search') return 'بحث · ' + SITE;
  if (parts[0] === 'admin') return 'لوحة التحكم · ' + SITE;
  if (parts[0] === 'new') return 'أحدث الملفات · ' + SITE;
  if (parts[0] === 'top') return 'الأكثر تحميلًا · ' + SITE;
  if (parts[0] === 'type') return 'ملفات القنوات · ' + SITE;
  if (parts[0] === 'loaders') return 'لودرات · ' + SITE;
  if (parts[0] === 'offline') return 'أوفلاين · ' + SITE;
  if (parts[0] === 'account') return 'حسابي · ' + SITE;
  if (parts[0] === 'privacy') return (isEN() ? 'Privacy policy' : 'سياسة الخصوصية') + ' · ' + SITE;
  if (parts[0] === 'contact') return (isEN() ? 'Contact us' : 'اتصل بنا') + ' · ' + SITE;
  return SITE;
}

function afterRender(parts) {
  const adcta = $('#adcta');
  if (adcta) adcta.addEventListener('click', (e) => {
    const t = document.getElementById('newest');
    if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  const onChip = document.querySelector('.modelrow a.on');
  if (onChip && onChip.parentElement.scrollWidth > onChip.parentElement.clientWidth + 4) {
    onChip.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  const dl = $('#dlbtn');
  if (dl && dl.tagName === 'A') {
    dl.addEventListener('click', () => noteDownload(parts[1]));
  } else if (dl) {
    dl.addEventListener('click', () => startDownload(parts[1], dl));
  }
  if (parts[0] === 'account') wireAccount();
  if (parts[0] === 'search') wireRequest();
  if (parts[0] === 'admin' && state.token) loadMissed();
  if (parts[0] === 'guide') loadGuide(parts[1] || 'channels');
  if (parts[0] === 'nilesat') loadNilesat();
  if (parts[0] === 'offline' && parts[1]) loadChipset(parts[1]);
  const fav = $('#favbtn');
  if (fav) {
    fav.addEventListener('click', async () => {
      if (!state.me) { navigate(L('/account')); return; }
      const id = fav.dataset.id;
      const on = !fav.classList.contains('on');
      fav.disabled = true;
      try {
        const r = await fetch('/api/me/favorite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileId: id, on }) });
        const d = await r.json();
        if (d.ok) {
          state.me.favorites = d.favorites;
          fav.classList.toggle('on', d.on);
          fav.setAttribute('aria-pressed', String(d.on));
          fav.querySelector('span').textContent = d.on ? 'محفوظ' : 'احفظ';
          toast(d.on ? 'اتحفظ في حسابك' : 'اتشال من المحفوظات');
        } else toast(d.error || 'مش قادر أحفظ');
      } catch (_) { toast('الاتصال مش تمام'); }
      fav.disabled = false;
    });
  }
  const q = $('#q');
  if (q) {
    q.addEventListener('input', () => { state.q = q.value; runSearch(); });
    runSearch();
    document.querySelectorAll('#qchips a').forEach((c) => c.addEventListener('click', (e) => {
      e.preventDefault();
      state.q = c.dataset.q; q.value = state.q; runSearch();
    }));
    document.querySelectorAll('#achips a[data-k]').forEach((c) => c.addEventListener('click', (e) => {
      e.preventDefault();
      state.f[c.dataset.k] = c.dataset.v;
      document.querySelectorAll('#achips a[data-k="' + c.dataset.k + '"]').forEach((x) => x.classList.toggle('on', x === c));
      runSearch();
    }));
    setTimeout(() => q.focus({ preventScroll: true }), 120);
  }
  const pausebtn = $('#pausebtn');
  if (pausebtn) {
    const show = (paused) => {
      $('#pausestate').textContent = paused ? 'الموقع موقوف دلوقتي: الزوار بيشوفوا التنبيه والتحميل مقفول.' : 'الموقع شغال عادي.';
      pausebtn.textContent = paused ? 'شغّل الموقع' : 'وقّف الموقع';
      pausebtn.dataset.next = paused ? '0' : '1';
    };
    show(Boolean(state.paused));
    pausebtn.addEventListener('click', async () => {
      const next = pausebtn.dataset.next === '1';
      const r = await fetch('/api/admin/pause', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-token': state.token }, body: JSON.stringify({ paused: next }) });
      const d = await r.json();
      if (d.ok) { state.paused = d.paused; show(d.paused); toast(d.paused ? 'الموقع اتوقف' : 'الموقع اشتغل'); }
      else toast('مش عارف أغيّر الحالة');
    });
  }
  const pwbtn = $('#pwbtn');
  if (pwbtn) {
    pwbtn.addEventListener('click', async () => {
      const current = $('#pwcur').value, next = $('#pwnew').value;
      const r = await fetch('/api/admin/password', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-token': state.token }, body: JSON.stringify({ current, next }) });
      const d = await r.json();
      toast(d.ok ? 'اتغيرت' : (d.error || 'مش عارف أغيّرها'));
      if (d.ok) { $('#pwcur').value = ''; $('#pwnew').value = ''; }
    });
  }
  const login = $('#loginbtn');
  if (login) {
    const go = async () => {
      const password = $('#pass').value;
      const username = ($('#user') ? $('#user').value : '').trim();
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      const d = await r.json();
      if (d.ok) { state.token = d.token; sessionStorage.setItem('sofa_token', d.token); toast('تم الدخول'); route(); }
      else toast(d.error || 'اسم المستخدم أو كلمة السر مش صح');
    };
    login.addEventListener('click', go);
    $('#pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }
  const sel = $('#brandsel');
  if (sel) {
    sel.addEventListener('change', () => { $('#newbrand').style.display = sel.value === '__new' ? 'grid' : 'none'; renderAttrFields(); });
    renderAttrFields();
    const drop = $('#drop'), file = $('#file');
    file.addEventListener('change', () => {
      if (file.files[0]) { drop.classList.add('has'); const txt = $('#droptxt'); if (txt) txt.textContent = file.files[0].name + ' · ' + (file.files[0].size / 1048576).toFixed(1) + ' ميجا'; }
    });
    $('#upform').addEventListener('submit', uploadFile);
    document.querySelectorAll('[data-del]').forEach((btn) => btn.addEventListener('click', async () => {
      if (!confirm('تحذف الملف ده نهائي؟')) return;
      const r = await fetch('/api/admin/delete', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': state.token }, body: JSON.stringify({ id: btn.dataset.del }) });
      const d = await r.json();
      if (d.ok) { await loadCatalog(); toast('تم الحذف'); route(); } else toast(d.error || 'مش قادر أحذف');
    }));
    const lo = $('#logout');
    if (lo) lo.addEventListener('click', () => { state.token = ''; sessionStorage.removeItem('sofa_token'); route(); });
  }
}

/* a download is a normal navigation now: no fetch, no blob, so Android and the
   in-app browsers hand the file to their own downloader */
function noteDownload(id) {
  try {
    const f = byId(id);
    const el = $('#dlcount');
    if (f && el) el.textContent = fmt((f.downloads || 0) + 1);
    toast('التحميل بدأ');
    if (state.me) fetch('/api/me/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileId: id }) }).catch(() => {});
  } catch (_) {}
}

async function startDownload(id, btn) {
  const f = byId(id);
  if (!f) return;
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<svg><use href="#i-download"/></svg> جاري التحميل…';
  try {
    const res = await fetch('/download/' + encodeURIComponent(id), { cache: 'no-store' });
    if (!res.ok) throw new Error('download failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (f.brand + '-' + f.model + '-' + (f.type === 'channels' ? 'channels' : f.type === 'tools' ? 'tool' : 'software') + '.bin').replace(/\s+/g, '-');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    await loadCatalog();
    const nf = byId(id);
    const el = $('#dlcount');
    if (el && nf) el.textContent = fmt(nf.downloads);
    if (state.me) fetch('/api/me/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileId: id }) }).catch(() => {});
    toast('بدأ التحميل · ' + (f.sizeLabel || ''));
  } catch (e) {
    toast('التحميل فشل، جرّب تاني');
  }
  btn.disabled = false;
  btn.innerHTML = label;
}

function uploadFile(e) {
  e.preventDefault();
  const sel = $('#brandsel').value;
  const isNew = sel === '__new';
  const meta = {
    brand: isNew ? '' : sel,
    brandAr: isNew ? $('#brandAr').value : '',
    brandEn: isNew ? $('#brandEn').value : '',
    model: $('#model').value.trim(),
    type: $('#type').value,
    version: $('#version').value.trim(),
    date: $('#date').value,
    title: ($('#title') ? $('#title').value.trim() : ''),
    notes: $('#notes').value.trim(),
    attrs: (() => {
      const o = {};
      document.querySelectorAll('#attrfields select[data-attr]').forEach((x) => { if (x.value) o[x.dataset.attr] = x.value; });
      return o;
    })()
  };
  const file = $('#file').files[0];
  if (!meta.model) return toast('اكتب اسم الموديل');
  if (isNew && !meta.brandAr) return toast('اكتب اسم الماركة الجديدة');
  if (!file) return toast('اختار الملف الأول');
  const prog = $('#prog'), bar = prog.querySelector('i'), btn = $('#upbtn');
  prog.classList.add('on');
  btn.disabled = true;
  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/admin/upload');
  xhr.setRequestHeader('X-Admin-Token', state.token);
  xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
  const metaB64 = btoa(Array.from(new TextEncoder().encode(JSON.stringify(meta))).map((b) => String.fromCharCode(b)).join(''));
  xhr.setRequestHeader('X-Meta', metaB64);
  xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) bar.style.width = Math.round((ev.loaded / ev.total) * 100) + '%'; };
  xhr.onload = async () => {
    let d = {};
    try { d = JSON.parse(xhr.responseText); } catch (_) {}
    btn.disabled = false;
    prog.classList.remove('on');
    bar.style.width = '0';
    if (xhr.status === 200 && d.ok) {
      await loadCatalog();
      toast('تم نشر الملف');
      navigate(L('/f/' + encodeURIComponent(d.file.id)));
    } else toast(d.error || 'الرفع فشل، جرّب تاني');
  };
  xhr.onerror = () => { btn.disabled = false; prog.classList.remove('on'); toast('الرفع فشل، اتأكد من الاتصال'); };
  xhr.send(file);
}

/* ------------------------------- boot ----------------------------------- */
(async function boot() {
  // our own checks carry ?check=1: mark this browser so neither the visit nor its
  // in-app beacons reach his visitor numbers
  try {
    if (/[?&]check=1/.test(location.search)) document.cookie = 'mskip=1; path=/; max-age=3600; samesite=lax';
  } catch (_) {}
  // old #/… links (bookmarks, shares, indexed pages) land on the real path
  if (location.hash.indexOf('#/') === 0) {
    const mapped = location.hash.slice(1).replace(/^\/file\//, '/f/');
    try { history.replaceState(null, '', mapped + location.search); } catch (_) {}
  }
  const md = $('#mastdate');
  if (md) {
    const now = new Date();
    const en = isEN();
    const g = new Intl.DateTimeFormat(en ? 'en-GB' : 'ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
    const h = en ? '' : hijri(now, true);
    md.innerHTML = `<span>${g}</span>${h ? `<span class="hijri">${h}</span>` : ''}`;
  }
  try {
    await loadHome();
    try { const sr = await fetch('/api/support', { cache: 'no-cache' }); if (sr.ok) state.support = await sr.json(); } catch (_) {}
    await Promise.race([loadMe().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    try {
      const lr = await fetch('/data/launchers.json', { cache: 'no-cache' });
      if (lr.ok) { const ld = await lr.json(); state.launchers = ld.models || {}; }
    } catch (_) {}
  } catch (e) {
    app().innerHTML = '<div class="sempty"><b>مش قادر أحمّل البيانات</b><span>جرّب تحديث الصفحة</span></div>';
    return;
  }
  window.addEventListener('hashchange', route);
  wireLinks();
  route();
  const bootEl = document.getElementById('boot');
  if (bootEl) {
    bootEl.classList.add('off');
    setTimeout(() => bootEl.remove(), 260);
  }
  wireTheme();
  if (typeof wireLang === 'function') wireLang();
  if (typeof applyI18n === 'function') applyI18n(document.body);
  wireInstall();
  wireShare();
  mountPopunder();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
