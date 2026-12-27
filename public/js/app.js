/* مكتبة سوفتات — front end (vanilla JS, no build step) */
'use strict';

const state = { brands: [], files: [], stats: {}, q: '', token: sessionStorage.getItem('sofa_token') || '' };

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
const parseDate = (s) => new Date(s + 'T12:00:00Z');
const shortDate = (s) => {
  const d = parseDate(s);
  return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
};
const typeAr = (t) => (t === 'channels' ? 'ملف قنوات' : 'سوفت');
const brandOf = (id) => state.brands.find((b) => b.id === id) || { id, ar: id, en: id };
const byId = (id) => state.files.find((f) => f.id === id);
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
  state.files = data.files;
  state.stats = data.stats;
}

/* ------------------------------- components ----------------------------- */
function fileRow(f, i) {
  const b = brandOf(f.brand);
  return `<a class="row" href="#/file/${encodeURIComponent(f.id)}">
    <span class="idx">${String(i + 1).padStart(2, '0')}</span>
    <span class="body">
      <span class="rtitle">${esc(f.title)}</span>
      <span class="meta"><span class="type${f.type === 'channels' ? ' ch' : ''}">${typeAr(f.type)}</span><b>${esc(b.ar)}</b><i class="dot"></i>${esc(f.model)}<i class="dot"></i>${esc(f.sizeLabel)}<i class="dot"></i><span dir="ltr">${shortDate(f.date)}</span></span>
    </span>
    <span class="dl"><b>${compactParts(f.downloads).num}</b> <i>${compactParts(f.downloads).unit}</i><span>تحميل</span></span>
  </a>`;
}

const rows = (files) => `<div class="rows">${files.map((f, i) => fileRow(f, i)).join('')}</div>`;

function brandRow(b) {
  return `<a class="brow" href="#/brand/${b.id}"><b>${esc(b.ar)}</b><i>${esc(b.en)}</i><span>${b.count}</span></a>`;
}

const adSlot = (size) => `<div class="ad"><b>إعلان · مساحة إعلانية</b><span class="sz">${size}</span></div>`;

function footer() {
  return `<footer class="foot">
    <span class="fname">مكتبة سوفتات</span><span class="fen">MKTABETSOFTAT</span>
    <div class="foot-links"><a href="#/brands">الأقسام</a><a href="#/new">أحدث الملفات</a><a href="#/top">الأكثر تحميلًا</a><a href="#/search">بحث</a><a href="#/admin">لوحة التحكم</a></div>
    <div>© ${new Date().getFullYear()} مكتبة سوفتات · كل الحقوق محفوظة</div>
    <div class="fine">تقدر تضيف الموقع على شاشة موبايلك من قائمة المتصفح: إضافة إلى الشاشة الرئيسية.</div>
  </footer>`;
}

const backLink = (label, href) => `<a class="back" href="${href}"><svg><use href="#i-chev"/></svg>${esc(label)}</a>`;

/* ------------------------------- views ---------------------------------- */
function viewHome() {
  const s = state.stats;
  return `
  <div class="kicker">أحدث الإصدارات</div>
  <h1>سوفت وملفات قنوات، <em>مرتّبة ومراجَعة</em> لجهازك</h1>
  <p class="deck">كل ملف هنا منشور بتاريخ إصداره وحجمه وملاحظاته، ومجرَّب على أجهزة حقيقية قبل النشر. تدوّر بالموديل، تلاقي الإصدار الأخير في سطر واحد.</p>
  <a class="search" href="#/search"><svg><use href="#i-search"/></svg><span>دوّر بالماركة أو الموديل…</span><i class="hint">بحث</i></a>
  <div class="stats">
    <div class="stat"><b>${fmt(s.files)}</b><span>ملف متاح</span></div>
    <div class="stat"><b>${fmt(s.brands)}</b><span>ماركة</span></div>
    <div class="stat"><b>${compact(s.downloads)}</b><span>تحميل</span></div>
  </div>

  ${adSlot('320 × 100')}

  <section class="sec">
    <div class="shead"><h2>أحدث الملفات</h2><a href="#/new">كل الملفات ←</a></div>
    ${rows(newest(state.files).slice(0, 8))}
  </section>

  <section class="sec">
    <div class="shead"><h2>فهرس الماركات</h2><a href="#/brands">الكل ←</a></div>
    <div class="bidx">${state.brands.map(brandRow).join('')}</div>
  </section>

  ${adSlot('728 × 90')}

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
  ${adSlot('320 × 100')}
  ${footer()}`;
}

function viewBrand(id, modelFilter) {
  const b = brandOf(id);
  const all = state.files.filter((f) => f.brand === id);
  if (!all.length) return `${backLink('الأقسام', '#/brands')}<div class="sempty"><b>مفيش ملفات للماركة دي</b><span>ارجع للأقسام واختار ماركة تانية</span></div>`;
  const models = [...new Set(all.map((f) => f.model))];
  const files = modelFilter ? all.filter((f) => f.model === modelFilter) : all;
  const dl = all.reduce((s, f) => s + f.downloads, 0);
  return `${backLink('الأقسام', '#/brands')}
  <div class="kicker">الماركة</div>
  <h1>${esc(b.ar)}</h1>
  <p class="deck">${esc(b.en)} · ${all.length} ملف · ${models.length} موديل · ${compact(dl)} تحميل</p>
  <div class="modelrow">
    <a class="${!modelFilter ? 'on' : ''}" href="#/brand/${id}">كل الموديلات</a>
    ${models.map((m) => `<a class="${modelFilter === m ? 'on' : ''}" href="#/brand/${id}?model=${encodeURIComponent(m)}">${esc(m)}</a>`).join('')}
  </div>
  <section class="sec">
    <div class="shead"><h2>${modelFilter ? esc(modelFilter) : 'كل الملفات'}</h2><span>${newest(files).length} ملف</span></div>
    ${rows(newest(files))}
  </section>
  ${adSlot('320 × 100')}
  ${footer()}`;
}

function viewList(kind) {
  let files = state.files.slice();
  let title = 'أحدث الملفات';
  let sub = '';
  if (kind === 'top') { files = byTop(files).slice(0, 20); title = 'الأكثر تحميلًا'; sub = 'أعلى 20 ملف في عدد التحميلات'; }
  else if (kind === 'channels') { files = newest(files.filter((f) => f.type === 'channels')); title = 'ملفات القنوات'; sub = 'كل ملفات القنوات مرتبة بالأحدث'; }
  else { files = newest(files); sub = 'كل الملفات مرتبة بتاريخ الإصدار'; }
  return `${backLink('الرئيسية', '#/')}
  <div class="kicker">${kind === 'channels' ? 'ملفات قنوات' : kind === 'top' ? 'الترتيب' : 'الأرشيف'}</div>
  <h1>${title}</h1>
  <p class="deck">${sub} · ${files.length} ملف</p>
  <section class="sec">
    <div class="shead"><h2>${title}</h2><span>${files.length} ملف</span></div>
    ${rows(files)}
  </section>
  ${adSlot('320 × 100')}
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

  <div class="metagrid">
    <div><span>الإصدار</span><b dir="ltr">${esc(f.version || '—')}</b></div>
    <div><span>تاريخ الإصدار</span><b class="ar">${esc(dFmt.format(parseDate(f.date)))}</b></div>
    <div><span>حجم الملف</span><b class="ar">${esc(f.sizeLabel)}</b></div>
    <div><span>عدد التحميلات</span><b id="dlcount" dir="ltr">${fmt(f.downloads)}</b></div>
  </div>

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

  ${adSlot('320 × 100')}

  <section class="sec">
    <div class="shead"><h2>ملفات مشابهة</h2><span>${similar.length} ملف</span></div>
    ${rows(similar)}
  </section>
  ${footer()}
  <div class="dlbar"><div class="in"><button class="btn" id="dlbtn"><svg><use href="#i-download"/></svg> تحميل ${typeAr(f.type)} · ${esc(f.sizeLabel)}</button></div></div>`;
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
  <div id="sres" class="sres"></div>
  ${footer()}`;
}

function runSearch() {
  const box = $('#sres');
  if (!box) return;
  const q = state.q.trim().toLowerCase();
  if (!q) { box.innerHTML = `<div class="sempty"><b>ابدأ الكتابة</b><span>مثلًا: كيوماكس H4 أو ملف قنوات</span></div>`; return; }
  const res = state.files.filter((f) => {
    const b = brandOf(f.brand);
    return [f.title, f.model, b.ar, b.en, typeAr(f.type), f.version].join(' ').toLowerCase().includes(q);
  });
  box.innerHTML = res.length
    ? `<div class="shead" style="margin-top:22px"><h2>${res.length} نتيجة</h2><span>${esc(state.q)}</span></div>` + rows(newest(res))
    : `<div class="sempty"><b>مفيش نتائج لـ "${esc(state.q)}"</b><span>جرّب اسم الماركة بالإنجليزي أو رقم الموديل</span></div>`;
}

/* ------------------------------- admin ---------------------------------- */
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
      <div class="note">كلمة السر الافتراضية في النسخة التجريبية: sofa2026. غيّرها من متغير ADMIN_PASSWORD على السيرفر.</div>
    </section>`;
  }
  const recent = newest(state.files).slice(0, 10);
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
      <div class="field"><label>الماركة</label>
        <select id="brandsel">${state.brands.map((b) => `<option value="${b.id}">${esc(b.ar)} · ${esc(b.en)}</option>`).join('')}<option value="__new">+ ماركة جديدة</option></select>
      </div>
      <div class="grid2" id="newbrand" style="display:none">
        <div class="field"><label>اسم الماركة بالعربي</label><input id="brandAr" placeholder="مثال: سيناتور"></div>
        <div class="field"><label>بالإنجليزي</label><input id="brandEn" placeholder="Senator"></div>
      </div>
      <div class="grid2">
        <div class="field"><label>الموديل</label><input id="model" placeholder="مثال: H4" required></div>
        <div class="field"><label>النوع</label><select id="type"><option value="software">سوفت</option><option value="channels">ملف قنوات</option></select></div>
      </div>
      <div class="grid2">
        <div class="field"><label>الإصدار</label><input id="version" placeholder="2.05"></div>
        <div class="field"><label>التاريخ</label><input id="date" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
      </div>
      <div class="field"><label>ملاحظات الإصدار</label><textarea id="notes" placeholder="إيه الجديد في السوفت أو الملف؟"></textarea></div>
      <div class="field"><label>الملف</label>
        <label class="file-drop" id="drop" for="file">اضغط لاختيار الملف (BIN أو ZIP أو RAR)<input id="file" type="file" hidden></label>
      </div>
      <div class="prog" id="prog"><i></i></div>
      <button class="btn" type="submit" id="upbtn"><svg><use href="#i-upload"/></svg> نشر الملف</button>
    </form>
  </section>

  <section class="blk">
    <h3>أحدث الملفات</h3>
    ${recent.map((f) => `<div class="adminrow">
      <span class="tagon">${f.type === 'channels' ? 'قنوات' : 'سوفت'}</span>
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

function route() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (_) { return p; } });
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  let html = '';
  let nav = 'home';
  if (parts.length === 0) { html = viewHome(); }
  else if (parts[0] === 'brands') { html = viewBrands(); nav = 'brands'; }
  else if (parts[0] === 'brand') { html = viewBrand(parts[1], params.get('model')); nav = 'brands'; }
  else if (parts[0] === 'file') { html = viewFile(parts[1]); nav = 'file'; }
  else if (parts[0] === 'search') { html = viewSearch(); nav = 'search'; }
  else if (parts[0] === 'admin') { html = viewAdmin(); nav = 'admin'; }
  else if (parts[0] === 'new') { html = viewList('new'); }
  else if (parts[0] === 'top') { html = viewList('top'); }
  else if (parts[0] === 'type' && parts[1] === 'channels') { html = viewList('channels'); }
  else { html = viewHome(); }
  app().innerHTML = html;
  document.title = titleFor(parts);
  setNav(nav);
  afterRender(parts);
}

function titleFor(parts) {
  const SITE = 'مكتبة سوفتات';
  if (!parts.length) return SITE + ' · سوفت وملفات قنوات الرسيفرات';
  if (parts[0] === 'file') { const f = byId(parts[1]); return f ? f.title + ' · ' + SITE : SITE; }
  if (parts[0] === 'brand') { const b = brandOf(parts[1]); return b.ar + ' · ' + SITE; }
  if (parts[0] === 'brands') return 'كل الماركات · ' + SITE;
  if (parts[0] === 'search') return 'بحث · ' + SITE;
  if (parts[0] === 'admin') return 'لوحة التحكم · ' + SITE;
  if (parts[0] === 'new') return 'أحدث الملفات · ' + SITE;
  if (parts[0] === 'top') return 'الأكثر تحميلًا · ' + SITE;
  if (parts[0] === 'type') return 'ملفات القنوات · ' + SITE;
  return SITE;
}

function afterRender(parts) {
  const dl = $('#dlbtn');
  if (dl) {
    const id = parts[1];
    dl.addEventListener('click', () => startDownload(id, dl));
  }
  const q = $('#q');
  if (q) {
    q.addEventListener('input', () => { state.q = q.value; runSearch(); });
    runSearch();
    document.querySelectorAll('#qchips a').forEach((c) => c.addEventListener('click', (e) => {
      e.preventDefault();
      state.q = c.dataset.q; q.value = state.q; runSearch();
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
    sel.addEventListener('change', () => { $('#newbrand').style.display = sel.value === '__new' ? 'grid' : 'none'; });
    const drop = $('#drop'), file = $('#file');
    file.addEventListener('change', () => {
      if (file.files[0]) { drop.classList.add('has'); drop.textContent = file.files[0].name + ' · ' + (file.files[0].size / 1048576).toFixed(1) + ' ميجا'; }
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
    a.download = (f.brand + '-' + f.model + '-' + (f.type === 'channels' ? 'channels' : 'software') + '.bin').replace(/\s+/g, '-');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    await loadCatalog();
    const nf = byId(id);
    const el = $('#dlcount');
    if (el && nf) el.textContent = fmt(nf.downloads);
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
    notes: $('#notes').value.trim()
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
  if (md) md.textContent = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  try {
    await loadCatalog();
  } catch (e) {
    app().innerHTML = '<div class="sempty"><b>مش قادر أحمّل البيانات</b><span>جرّب تحديث الصفحة</span></div>';
    return;
  }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
