/* مكتبة سوفتات — front end (vanilla JS, no build step) */
'use strict';

const state = { brands: [], files: [], stats: {}, q: '', f: {}, token: sessionStorage.getItem('sofa_token') || '', me: null };

const $ = (s, r = document) => r.querySelector(s);
const app = () => document.getElementById('app');

/* ------------------------------- helpers -------------------------------- */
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
const dFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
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
  const d = parseDate(s);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
};
const typeAr = (t) => (t === 'channels' ? 'ملف قنوات' : t === 'tools' ? 'برامج' : 'سوفت');
const brandOf = (id) => (state.allBrands || state.brands).find((b) => b.id === id) || state.brands.find((b) => b.id === id) || { id, ar: id, en: id };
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
  return `<a class="row" href="#/file/${encodeURIComponent(f.id)}">
    <span class="idx">${String(i + 1).padStart(2, '0')}</span>
    <span class="body">
      <span class="rtitle">${esc(f.title)}</span>
      <span class="meta"><span class="type${f.type === 'channels' ? ' ch' : f.type === 'tools' ? ' tl' : ''}">${typeAr(f.type)}</span><b>${esc(b.ar)}</b><i class="dot"></i>${esc(f.model)}${attrText(f) ? '<i class="dot"></i>' + esc(attrText(f)) : ''}<i class="dot"></i>${esc(f.sizeLabel)}<i class="dot"></i><span dir="ltr">${shortDate(f.date)}</span></span>
    </span>
    <span class="dl"><b>${compactParts(f.downloads).num}</b> <i>${compactParts(f.downloads).unit}</i><span>تحميل</span></span>
  </a>`;
}

const rows = (files) => `<div class="rows">${files.map((f, i) => fileRow(f, i) + (i === 4 && files.length > 6 ? adSlot('320 × 100', 'v2') : '')).join('')}</div>`;

function brandRow(b) {
  return `<a class="brow" href="#/brand/${b.id}"><b>${esc(b.ar)}</b><i>${esc(b.en)}</i><span>${b.count}</span></a>`;
}

/* ---------------- إعلانات: نقطة التبديل الوحيدة ---------------- */
const AD = {
  mode: 'network', // 'house' = كرييتيف المكتبة | 'network' = شبكة إعلانية (أدسترّا)
  house: { href: '#/new', img: '/img/ad-d1-wide.png', alt: 'مكتبة سوفتات' },
  variants: {
    v1: { kind: 'img' },
    v2: { kind: 'text', bg: 'linear-gradient(135deg,#07332f,#0f7a6c)', ink: '#eafff9', accent: '#7ff0d4', title: 'ملفات القنوات جاهزة للتحميل', sub: 'شغّل الفلاشة وابحث تلقائي', href: '#/type/channels', glyph: '📡' },
    v3: { kind: 'text', bg: 'linear-gradient(135deg,#4a2a05,#a76a12)', ink: '#fff8ec', accent: '#ffd79a', title: 'اللودرات وأدوات الكمبيوتر', sub: 'تفليش الرسيفر من الويندوز', href: '#/loaders', glyph: '🛠' },
    v4: { kind: 'text', bg: 'linear-gradient(135deg,#141a33,#2f3f6b)', ink: '#eef1ff', accent: '#b9c6ff', title: 'بتدوّر على موديل معيّن؟', sub: 'اكتب الموديل في البحث وهتلاقيه', href: '#/new', glyph: '🔍' }
  },
  // شبكة أدسترّا: كل وحدة في iframe معزول حتى لا تتصادم المتغيرات بين البنرات
  network: {
    banner: {
      small: { key: 'ec8caa9d9840e405b759459acaccc162', width: 320, height: 50 },
      large: { key: 'c0dd717d1865b23fbc107c0e15c336d1', width: 300, height: 250 }
    },
    popunder: 'https://accountut.com/1/6ab6b0b844b6f66f688411bf129a5896'
  }
};

const netSnippet = (u) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style></head><body>
<script>atOptions=${JSON.stringify({ key: u.key, format: 'iframe', height: u.height, width: u.width, params: {} })};</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/${u.key}"><\/script>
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
      ? `<a class="ad__slot" href="${AD.house.href}"><img src="${AD.house.img}" alt="${AD.house.alt}" width="1600" height="600" loading="lazy" decoding="async"></a>`
      : `<a class="ad__slot ad__slot--house" href="${v.href}" style="background:${v.bg};color:${v.ink}">
           <span class="ad__glyph" aria-hidden="true">${v.glyph}</span>
           <span class="ad__txt"><b>${v.title}</b><i style="color:${v.accent}">${v.sub}</i></span>
         </a>`;
  return `<aside class="ad" data-ad="${size}" aria-label="مساحة إعلانية">
    <b class="ad__label">إعلان</b>
    ${body}
  </aside>`;
};


/* ------------------------------- share ---------------------------------- */
function pageUrl() {
  return location.origin + location.pathname + location.search + (location.hash || '');
}

function shareMenuHtml(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title);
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

function footer() {
  return `<footer class="foot">
    <span class="fname">مكتبة سوفتات</span><span class="fen">MKTABETSOFTAT</span>
    <div class="foot-links"><a href="#/brands">الأقسام</a><a href="#/new">أحدث الملفات</a><a href="#/top">الأكثر تحميلًا</a><a href="#/search">بحث</a><a href="#/account">حسابي</a><a href="#/admin">لوحة التحكم</a></div>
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
      <a class="ad-hero__cta" id="adcta" href="#/new">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M7.4 11.2L12 15.8l4.6-4.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19.4h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
        حمّل السوفت
      </a>
    </div>
    <div class="ad-hero__art">
    <svg viewBox="0 0 900 620" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <defs>
    <linearGradient id="bn-front" x1="0" y1="0" x2=".85" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".5" stop-color="#F5F4EE"/><stop offset="1" stop-color="#DBDAD1"/>
    </linearGradient>
    <linearGradient id="bn-top" x1="0" y1="1" x2=".6" y2="0">
    <stop offset="0" stop-color="#FAF9F3"/><stop offset=".6" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F2F1EA"/>
    </linearGradient>
    <linearGradient id="bn-side" x1="0" y1="0" x2=".5" y2="1">
    <stop offset="0" stop-color="#D6D5CE"/><stop offset=".55" stop-color="#B3B2C2"/><stop offset="1" stop-color="#8E8DA6"/>
    </linearGradient>
    <linearGradient id="bn-spec" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".28" stop-color="#fff" stop-opacity=".10"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/>
    </linearGradient>
    <linearGradient id="bn-refl" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#E8E7DF" stop-opacity=".16"/><stop offset="1" stop-color="#E8E7DF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="bn-badge" x1="0" y1="0" x2=".8" y2="1">
    <stop offset="0" stop-color="#6C7BFF"/><stop offset=".5" stop-color="#3D4DF2"/><stop offset="1" stop-color="#1B28C4"/>
    </linearGradient>
    <linearGradient id="bn-disp" x1="0" y1="0" x2=".2" y2="1">
    <stop offset="0" stop-color="#0A0F26"/><stop offset="1" stop-color="#1A2148"/>
    </linearGradient>
    <radialGradient id="bn-glow" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#6577FF" stop-opacity=".5"/><stop offset=".55" stop-color="#3A4BF0" stop-opacity=".16"/><stop offset="1" stop-color="#3A4BF0" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bn-shadow" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#03040E" stop-opacity=".8"/><stop offset=".55" stop-color="#03040E" stop-opacity=".34"/><stop offset="1" stop-color="#03040E" stop-opacity="0"/>
    </radialGradient>
    <filter id="bn-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="bn-soft8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
    <filter id="bn-soft3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
    <clipPath id="bn-boxclip"><polygon points="190,340 640,340 640,470 190,470"/><polygon points="190,340 640,340 745,274 295,274"/><polygon points="640,340 745,274 745,404 640,470"/></clipPath>
    <clipPath id="bn-frontclip"><polygon points="190,340 640,340 640,470 190,470"/></clipPath>
    <clipPath id="bn-topclip"><polygon points="190,340 640,340 745,274 295,274"/></clipPath>
    <clipPath id="bn-sideclip"><polygon points="640,340 745,274 745,404 640,470"/></clipPath>
    </defs>
    
    <!-- ambient -->
    <ellipse cx="440" cy="330" rx="400" ry="290" fill="url(#bn-glow)"/>
    <ellipse cx="240" cy="250" rx="180" ry="120" fill="url(#bn-glow)" opacity=".5"/>
    
    <!-- floor lines -->
    <g stroke="#8E9BFF" stroke-opacity=".18" stroke-width="1.5">
    <path d="M120 520 L780 520"/><path d="M150 556 L750 556"/><path d="M186 596 L714 596"/>
    <path d="M260 470 L200 620"/><path d="M620 470 L680 620"/>
    </g>
    <ellipse cx="420" cy="497" rx="268" ry="34" fill="url(#bn-shadow)" filter="url(#bn-soft8)"/>
    
    <!-- reflection sheen -->
    <rect x="190" y="472" width="450" height="70" fill="url(#bn-refl)"/>
    
    <!-- feet -->
    <g>
    <rect x="238" y="470" width="74" height="10" rx="5" fill="#3A3F52"/>
    <rect x="518" y="470" width="74" height="10" rx="5" fill="#3A3F52"/>
    <rect x="238" y="470" width="74" height="4" rx="2" fill="#767C93" opacity=".7"/>
    <rect x="518" y="470" width="74" height="4" rx="2" fill="#767C93" opacity=".7"/>
    </g>
    
    <!-- box -->
    <polygon points="640,340 745,274 745,404 640,470" fill="url(#bn-side)"/>
    <g clip-path="url(#bn-sideclip)" opacity=".5">
    <polygon points="660,392 706,362 706,368 660,398" fill="#0A0F26"/>
    <polygon points="660,406 706,376 706,382 660,412" fill="#0A0F26"/>
    <polygon points="660,420 706,390 706,396 660,426" fill="#0A0F26"/>
    <polygon points="640,340 745,274 745,300 640,366" fill="#FFFFFF" opacity=".22"/>
    </g>
    <polygon points="190,340 640,340 745,274 295,274" fill="url(#bn-top)"/>
    <g clip-path="url(#bn-topclip)" stroke="#111527" stroke-opacity=".14" stroke-width="2.5" stroke-linecap="round">
    <path d="M232 316 L682 316"/><path d="M248 302 L698 302"/><path d="M264 288 L714 288"/>
    </g>
    <path d="M190 340 L640 340" stroke="#FFFFFF" stroke-opacity=".9" stroke-width="2.5"/>
    <path d="M190 340 L295 274" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="2"/>
    
    <rect x="190" y="340" width="450" height="130" fill="url(#bn-front)"/>
    <g clip-path="url(#bn-frontclip)">
    <rect x="190" y="352" width="450" height="2" fill="#111527" opacity=".07"/>
    <!-- display -->
    <rect x="212" y="370" width="168" height="66" rx="9" fill="#0A0F26" opacity=".18" filter="url(#bn-soft3)"/>
    <rect x="210" y="368" width="168" height="66" rx="9" fill="url(#bn-disp)"/>
    <rect x="210" y="368" width="168" height="66" rx="9" fill="none" stroke="#111527" stroke-opacity=".3" stroke-width="2"/>
    <rect x="216" y="374" width="156" height="26" rx="5" fill="#5C6BFF" opacity=".06"/>
    <text x="294" y="417" text-anchor="middle" font-family="Cairo,sans-serif" font-size="38" font-weight="700" fill="#EDEFFF">2.05</text>
    <circle cx="228" cy="384" r="5" fill="#4DE3A8"/>
    
    <!-- buttons -->
    <g fill="#FFFFFF" stroke="#111527" stroke-opacity=".16" stroke-width="1.5">
    <rect x="404" y="378" width="44" height="22" rx="7"/><rect x="460" y="378" width="44" height="22" rx="7"/><rect x="516" y="378" width="44" height="22" rx="7"/>
    <rect x="404" y="408" width="44" height="22" rx="7"/><rect x="460" y="408" width="44" height="22" rx="7"/><rect x="516" y="408" width="44" height="22" rx="7"/>
    </g>
    <g fill="#111527" opacity=".22">
    <rect x="418" y="387" width="16" height="3" rx="1.5"/><rect x="474" y="387" width="16" height="3" rx="1.5"/><rect x="530" y="387" width="16" height="3" rx="1.5"/>
    <rect x="418" y="417" width="16" height="3" rx="1.5"/><rect x="474" y="417" width="16" height="3" rx="1.5"/><rect x="530" y="417" width="16" height="3" rx="1.5"/>
    </g>
    <!-- power + usb -->
    <circle cx="596" cy="389" r="9" fill="none" stroke="#2A3BD8" stroke-width="3"/>
    <circle cx="596" cy="389" r="3" fill="#2A3BD8"/>
    <rect x="574" y="412" width="44" height="20" rx="6" fill="#EDECE5" stroke="#111527" stroke-opacity=".16" stroke-width="1.5"/>
    <rect x="586" y="419" width="20" height="6" rx="2" fill="#111527" opacity=".3"/>
    <!-- brand mark -->
    <rect x="212" y="444" width="14" height="14" rx="4" fill="#2A3BD8"/>
    <rect x="234" y="449" width="34" height="4" rx="2" fill="#111527" opacity=".25"/>
    <!-- specular sweep -->
    <rect x="120" y="250" width="200" height="360" fill="url(#bn-spec)" transform="rotate(18 220 430)" opacity=".55"/>
    </g>
    <rect x="190" y="340" width="450" height="130" fill="none" stroke="#111527" stroke-opacity=".10" stroke-width="2"/>
    
    <!-- floating download badge -->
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

function viewHome() {
  const s = state.stats;
  return `
  ${adHero()}
  <a class="search" href="#/search"><svg><use href="#i-search"/></svg><span>دوّر بالماركة أو الموديل…</span><i class="hint">بحث</i></a>
  <div class="stats">
    <div class="stat"><b>${fmt(s.files)}</b><span>ملف متاح</span></div>
    <div class="stat"><b>${fmt(s.brands)}</b><span>ماركة</span></div>
    <div class="stat"><b>${compact(s.downloads)}</b><span>تحميل</span></div>
  </div>

  <div class="sharerow">${shareButton(location.origin + '/', 'مكتبة سوفتات · سوفت وملفات قنوات الرسيفرات', 'شارك المكتبة')}</div>

  ${adSlot('320 × 100', 'v1')}

  <section class="sec" id="newest">
    <div class="shead"><h2>أحدث الملفات</h2><a href="#/new">كل الملفات ←</a></div>
    ${rows(newest(state.files).slice(0, 8))}
  </section>

  <section class="sec">
    <div class="shead"><h2>فهرس الماركات</h2><a href="#/brands">الكل ←</a></div>
    <div class="bidx">${state.brands.map(brandRow).join('')}</div>
  </section>

  ${adSlot('728 × 90', 'v3')}

  <section class="sec">
    <div class="shead"><h2>الأكثر تحميلًا</h2><a href="#/top">الترتيب ←</a></div>
    ${rows(byTop(state.files).slice(0, 5))}
  </section>

  <section class="blk">
    <h3>الملفات كلها متجرَّبة</h3>
    <p>كل سوفت وكل ملف قنوات بنجرّبه على الجهاز قبل النشر، وبنكتب تاريخ الإصدار وحجم الملف والملاحظات قبل ما تحمّل. لو الملف مش شغال معاك، ابعت لنا الموديل والسوفت الحالي وهنساعدك.</p>
  </section>
  ${footer()}`;
}

function viewBrands() {
  return `${backLink('الرئيسية', '#/')}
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
  if (!models.length && !all.length) return `${backLink('الأقسام', '#/brands')}<div class="sempty"><b>مفيش ملفات للماركة دي</b><span>ارجع للأقسام واختار ماركة تانية</span></div>`;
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
    return '#/brand/' + encodeURIComponent(id) + (qs ? '?' + qs : '');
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
      <a class="btn ghost" style="display:block;text-align:center" href="#/brand/${encodeURIComponent(id)}">رجوع لكل موديلات ${esc(b.ar)}</a>`
    : !all.length
    ? `<div class="sempty"><b>ماركة ${esc(b.ar)} لسه من غير ملفات</b><span>الموديلات جاهزة فوق، وأول ما ينزل سوفت أو ملف قنوات هيظهر هنا.</span></div>`
    : `<div class="sempty"><b>مفيش ملفات بالفلاتر دي</b><span>جرّب تشيل فلتر أو تختار موديل تاني</span></div>
      <a class="btn ghost" style="display:block;text-align:center" href="#/brand/${encodeURIComponent(id)}">امسح الفلاتر</a>`;
  return `${backLink('الأقسام', '#/brands')}
  <div class="kicker">الماركة</div>
  <h1>${esc(b.ar)}</h1>
  <p class="deck">${esc(b.en)} · ${all.length} ملف · ${models.length} موديل · ${compact(dl)} تحميل</p>
  <div class="sharerow">${shareButton(location.origin + '/brand/' + encodeURIComponent(b.id), 'سوفتات ' + b.ar + ' · مكتبة سوفتات', 'شارك الماركة')}</div>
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
    chips = `<div class="modelrow"><a class="${kind === 'tools' ? 'on' : ''}" href="#/type/tools">كل البرامج (${tools.length})</a><a class="${kind === 'loaders' ? 'on' : ''}" href="#/loaders">لودرات (${loaders.length})</a>${kind === 'tools' ? `<a href="#/type/tools" class="plain">برامج أخرى (${others.length})</a>` : ''}</div>`;
  }
  else { files = newest(files); sub = 'كل الملفات مرتبة بتاريخ الإصدار'; }
  return `${backLink('الرئيسية', '#/')}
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
  return `${backLink('الرئيسية', '#/')}
  <div class="kicker">أوفلاين</div>
  <h1>أوفلاين</h1>
  <p class="deck">سوفتات وملفات الأوفلاين · ${files.length} ملف</p>
  ${body}
  ${adSlot('320 × 100', 'v4')}
  ${footer()}`;
}

function viewFile(id) {
  const f = byId(id);
  if (!f) return `${backLink('الرئيسية', '#/')}<div class="sempty"><b>الملف مش موجود</b><span>يمكن اتحذف أو اللينك قديم</span></div>`;
  const b = brandOf(f.brand);
  const similar = state.files.filter((x) => x.id !== f.id && (x.brand === f.brand || x.type === f.type)).slice(0, 4);
  const days = Object.keys(f.daily || {}).sort().slice(-7);
  const max = Math.max(1, ...days.map((d) => f.daily[d]));
  const bars = days.map((d) => `<i style="height:${Math.max(6, Math.round((f.daily[d] / max) * 100))}%" title="${f.daily[d]}"></i>`).join('');
  const dayNames = days.map((d) => `<span>${esc(new Intl.DateTimeFormat('ar-EG', { weekday: 'short' }).format(parseDate(d)))}</span>`).join('');
  return `${backLink(b.ar, '#/brand/' + f.brand)}
  <div class="kicker">${typeAr(f.type)}</div>
  <h1 class="ftitle">${esc(f.title.split('·')[0].trim())}</h1>
  ${f.title.includes('·') ? '<div class="vsub">' + esc(f.title.split('·').slice(1).join('·').trim()) + '</div>' : ''}
  <div class="path"><a href="#/brand/${f.brand}">${esc(b.ar)}</a><span class="sep">·</span><a href="#/brand/${f.brand}?model=${encodeURIComponent(f.model)}">${esc(f.model)}</a></div>
  <div class="sharerow">${shareButton(location.origin + '/f/' + encodeURIComponent(f.id), f.title + ' · مكتبة سوفتات', 'شارك الملف')}${favButton(f)}</div>
  ${f.type === 'tools' ? '<div class="toolwarn">أداة بتشتغل على الكمبيوتر (ويندوز)، مش بتتحط على الرسيفر.</div>' : ''}
  ${f.hidden ? '<div class="hostnote warn"><b>الملف ده بيتعاد استضافته دلوقتي وهيرجع قريب.</b> اللينك القديم لسه شغال وهيرجّعك لنفس الصفحة.</div>' : f.via === 'mediafire' ? '<div class="hostnote">التحميل مستضاف على ميديافاير</div>' : f.via === 'archive' ? '<div class="hostnote">التحميل مستضاف على أرشيف الإنترنت</div>' : ''}

  <div class="metagrid">
    <div><span>الإصدار</span><b dir="ltr">${esc(f.version || '—')}</b></div>
    <div><span>تاريخ الإصدار</span><b class="ar">${f.date ? esc(dFmt.format(parseDate(f.date))) : '—'}</b>${f.date && hijri(parseDate(f.date)) ? `<em class="hijri ar">· ${esc(hijri(parseDate(f.date)))}</em>` : ''}</div>
    <div><span>حجم الملف</span><b class="ar">${esc(f.sizeLabel)}</b></div>
    <div class="fnrow"><span>اسم الملف</span><b class="fnval" dir="ltr">${esc(f.original || f.id)}</b></div>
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
  ${footer()}
  <div class="dlbar"><div class="in">${f.hidden ? `<button class="btn" disabled>الملف بيتعاد استضافته</button>` : `<button class="btn" id="dlbtn"><svg><use href="#i-download"/></svg> تحميل ${typeAr(f.type)} · ${esc(f.sizeLabel)}</button>`}</div></div>`;
}

function favButton(f) {
  const on = !!(state.me && (state.me.favorites || []).includes(f.id));
  const label = state.me ? (on ? 'محفوظ' : 'احفظ') : 'احفظ';
  return `<button class="sharebtn favbtn${on ? ' on' : ''}" type="button" id="favbtn" data-id="${esc(f.id)}" aria-pressed="${on}"><svg aria-hidden="true"><use href="#i-star"/></svg><span>${label}</span></button>`;
}

function viewAccount() {
  const me = state.me;
  if (!me) {
    return `${backLink('الرئيسية', '#/')}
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
  return `${backLink('الرئيسية', '#/')}
  <div class="kicker">حسابك</div>
  <h1>${esc(me.name || me.email)}</h1>
  <p class="deck">${esc(me.email)} · ${fmt(favs.length)} ملف محفوظ · ${fmt(dl.length)} تحميل في السجل</p>
  <div class="shead"><h2>الملفات المحفوظة</h2><span>${favs.length} ملف</span></div>
  ${favs.length ? rows(favs) : '<div class="sempty"><b>مفيش ملفات محفوظة</b><span>افتح أي ملف واضغط «احفظ» وهتلاقيه هنا.</span></div>'}
  ${dl.length ? `<div class="shead"><h2>آخر التحميلات</h2><span>${dl.length}</span></div>${dl.slice(0, 12).map((d) => `<a class="row" href="#/file/${encodeURIComponent(d.id)}"><b>${esc(d.title)}</b><i>${esc((d.ts || '').slice(0, 10))}</i></a>`).join('')}` : ''}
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
  return `${backLink('الرئيسية', '#/')}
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
  const res = state.files.filter((f) => {
    for (const k of keys) { if (!(f.attrs && f.attrs[k] === state.f[k])) return false; }
    if (!q) return true;
    const b = brandOf(f.brand);
    return [f.title, f.model, b.ar, b.en, typeAr(f.type), f.version, attrText(f)].join(' ').toLowerCase().includes(q);
  });
  const label = q ? esc(state.q) : 'فلاتر';
  box.innerHTML = res.length
    ? `<div class="shead" style="margin-top:22px"><h2>${res.length} نتيجة</h2><span>${label}</span></div>` + rows(newest(res))
    : `<div class="sempty"><b>${q ? 'مفيش نتائج لـ "' + esc(state.q) + '"' : 'مفيش ملفات بالفلاتر دي'}</b><span>جرّب اسم الماركة بالإنجليزي أو رقم الموديل</span></div>`;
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

function viewAdmin() {
  if (!state.token) {
    return `${backLink('الرئيسية', '#/')}
    <div class="kicker">لوحة التحكم</div>
    <h1>دخول محمد</h1>
    <p class="deck">الصفحة دي ليك لوحدك. منها ترفع سوفت أو ملف قنوات جديد، وتشوف التحميلات، وتمسح أي ملف.</p>
    <section class="blk">
      <h3>تسجيل الدخول</h3>
      <div class="field"><label for="pass">كلمة السر</label><input id="pass" type="password" placeholder="••••••••" autocomplete="current-password"></div>
      <button class="btn ink" id="loginbtn">دخول</button>
    </section>`;
  }
  const recent = newest(state.allFiles || state.files).slice(0, 10);
  return `${backLink('الرئيسية', '#/')}
  <div class="kicker">لوحة التحكم</div>
  <h1>مرحبًا محمد</h1>
  <p class="deck">من هنا بتنشر ملف جديد في دقيقة، والعداد بيبدأ من صفر ويزيد مع كل تحميل.</p>

  <div class="statgrid">
    <div><b>${fmt(state.stats.files)}</b><span>ملف منشور</span></div>
    <div><b>${compact(state.stats.downloads)}</b><span>إجمالي التحميلات</span></div>
    <div><b>${fmt(state.stats.brands)}</b><span>ماركة</span></div>
    <div><b>${fmt(state.stats.models)}</b><span>موديل</span></div>
  </div>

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
      <span class="t"><b>${esc(f.title)}</b><span>${esc(f.model)} · ${esc(f.sizeLabel)} · ${fmt(f.downloads)} تحميل</span></span>
      <button class="btn-mini danger" data-del="${f.id}" aria-label="حذف"><svg style="width:14px;height:14px"><use href="#i-trash"/></svg></button>
    </div>`).join('')}
  </section>
  <button class="btn ghost" id="logout" style="margin-top:18px">خروج</button>
  ${footer()}`;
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
  const p = location.pathname.replace(/\/+$/, '') || '/';
  if (/^\/(brand|f)\/[^/]+$/.test(p) || p === '/search') return p + location.search;
  return '/';
}

function route() {
  const raw = currentPath();
  const [path, qs] = raw.split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (_) { return p; } });
  if (parts[0] === 'search' && params.get('q')) state.q = params.get('q');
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
  else if (parts[0] === 'new') { html = viewList('new'); }
  else if (parts[0] === 'top') { html = viewList('top'); }
  else if (parts[0] === 'type' && parts[1] === 'channels') { html = viewList('channels'); }
  else if (parts[0] === 'type' && parts[1] === 'tools') { html = viewList('tools'); }
  else if (parts[0] === 'loaders') { html = viewList('loaders'); }
  else if (parts[0] === 'offline') { html = viewOffline(); }
  else { html = viewHome(); }
  app().innerHTML = html;
  document.title = titleFor(parts);
  setNav(nav);
  afterRender(parts);
  mountAds();
  if (location.hash && (parts[0] === 'brand' || parts[0] === 'file') && parts[1]) {
    const clean = (parts[0] === 'brand' ? '/brand/' : '/f/') + encodeURIComponent(parts[1]);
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
  if (dl) {
    const id = parts[1];
    dl.addEventListener('click', () => startDownload(id, dl));
  }
  if (parts[0] === 'account') wireAccount();
  const fav = $('#favbtn');
  if (fav) {
    fav.addEventListener('click', async () => {
      if (!state.me) { location.hash = '#/account'; return; }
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
  const login = $('#loginbtn');
  if (login) {
    const go = async () => {
      const password = $('#pass').value;
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const d = await r.json();
      if (d.ok) { state.token = d.token; sessionStorage.setItem('sofa_token', d.token); toast('أهلاً يا محمد'); route(); }
      else toast('كلمة السر غير صحيحة');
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
      location.hash = '#/file/' + encodeURIComponent(d.file.id);
    } else toast(d.error || 'الرفع فشل، جرّب تاني');
  };
  xhr.onerror = () => { btn.disabled = false; prog.classList.remove('on'); toast('الرفع فشل، اتأكد من الاتصال'); };
  xhr.send(file);
}

/* ------------------------------- boot ----------------------------------- */
(async function boot() {
  const md = $('#mastdate');
  if (md) {
    const now = new Date();
    const g = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
    const h = hijri(now, true);
    md.innerHTML = `<span>${g}</span>${h ? `<span class="hijri">${h}</span>` : ''}`;
  }
  try {
    await loadCatalog();
    await Promise.race([loadMe().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  } catch (e) {
    app().innerHTML = '<div class="sempty"><b>مش قادر أحمّل البيانات</b><span>جرّب تحديث الصفحة</span></div>';
    return;
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
  const bootEl = document.getElementById('boot');
  if (bootEl) {
    bootEl.classList.add('off');
    setTimeout(() => bootEl.remove(), 260);
  }
  wireTheme();
  wireInstall();
  wireShare();
  mountPopunder();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
