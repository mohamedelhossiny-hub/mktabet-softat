/* مكتبة سوفتات — front end (vanilla JS, no build step) */
'use strict';

const state = { brands: [], files: [], stats: {}, q: '', token: sessionStorage.getItem('sofa_token') || '' };

const $ = (s, r = document) => r.querySelector(s);
const app = () => document.getElementById('app');

/* ------------------------------- helpers -------------------------------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const compact = (n) => {
  n = Number(n || 0);
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace('.0', '') + ' مليون';
  if (n >= 1000) return (n / 1000).toFixed(1).replace('.0', '') + ' ألف';
  return String(n);
};
const dFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const parseDate = (s) => new Date(s + 'T12:00:00Z');
const relDate = (s) => {
  const days = Math.round((Date.now() - parseDate(s).getTime()) / 86400000);
  if (days <= 0) return 'النهاردة';
  if (days === 1) return 'امبارح';
  if (days < 7) return 'منذ ' + days + ' أيام';
  if (days < 30) return 'منذ ' + Math.round(days / 7) + ' أسبوع';
  return 'منذ ' + Math.round(days / 30) + ' شهر';
};
const isNew = (s) => (Date.now() - parseDate(s).getTime()) / 86400000 <= 7;
const typeAr = (t) => (t === 'channels' ? 'ملف قنوات' : 'سوفت');
const typeIcon = (t) => (t === 'channels' ? 'i-list' : 'i-chip');
const brandOf = (id) => state.brands.find((b) => b.id === id) || { id, ar: id, en: id, color: '#00D3A7' };
const byId = (id) => state.files.find((f) => f.id === id);

function toast(msg) {
  const el = $('#toast');
  el.innerHTML = '<svg><use href="#i-check"/></svg><span>' + esc(msg) + '</span>';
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
function fileCard(f, opts = {}) {
  const b = brandOf(f.brand);
  return `<a class="fcard" href="#/file/${encodeURIComponent(f.id)}">
    ${opts.tag ? '<span class="tag-new">' + esc(opts.tag) + '</span>' : ''}
    <span class="fcard-ico" data-t="${f.type}"><svg><use href="#${typeIcon(f.type)}"/></svg></span>
    <span class="fcard-body">
      <span class="fcard-title">${esc(f.title)}</span>
      <span class="fcard-meta"><span style="color:${b.color}">${esc(b.ar)}</span><span class="sep"></span>${esc(f.model)}<span class="sep"></span><span class="mono">${esc(f.sizeLabel)}</span><span class="sep"></span>${esc(relDate(f.date))}</span>
    </span>
    <span class="fcard-dl"><svg><use href="#i-download"/></svg><span class="mono">${compact(f.downloads)}</span></span>
  </a>`;
}

function brandCard(b) {
  return `<a class="bcard" style="--c:${b.color}" href="#/brand/${b.id}">
    <span class="bcard-mark">${esc((b.en || b.ar).slice(0, 2).toUpperCase())}</span>
    <span class="bcard-name">${esc(b.ar)}</span>
    <span class="bcard-en">${esc(b.en)}</span>
    <span class="bcard-count">${b.count} ملف · ${b.models.length} موديل</span>
  </a>`;
}

const adSlot = (label, h) => `<div class="ad" style="min-height:${h || 92}px"><b>${esc(label || 'مساحة إعلانية')}</b><span dir="ltr">320×100 · 728×90</span></div>`;

function phead(title, sub, back) {
  return `<div class="phead">
    <a class="back" href="${back || '#/'}" aria-label="رجوع"><svg><use href="#i-chev"/></svg></a>
    <div><h2>${esc(title)}</h2>${sub ? '<div class="sub">' + esc(sub) + '</div>' : ''}</div>
  </div>`;
}

/* ------------------------------- views ---------------------------------- */
function viewHome() {
  const newest = state.files.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const top = state.files.slice().sort((a, b) => b.downloads - a.downloads).slice(0, 5);
  const s = state.stats;
  return `
  <section class="hero">
    <span class="hero-badge"><span class="dot"></span> محدّث بتاريخ ${esc(dFmt.format(new Date()))}</span>
    <div class="hero-left">
      <h1>سوفتات وملفات قنوات<br><em>رسيفرك</em> في مكان واحد</h1>
      <p>حمّل أحدث إصدار لجهازك بضغطة واحدة. مرتب حسب الماركة والموديل، وبدون إعلانات مزعجة.</p>
    </div>
    <div class="hero-right">
      <a class="searchbar" href="#/search"><svg><use href="#i-search"/></svg><input readonly placeholder="دوّر على ماركة أو موديل…" aria-label="بحث"><span class="kbd">⌕</span></a>
      <div class="hero-stats">
        <div class="hstat"><b class="mono">${fmt(s.files)}</b><span>ملف متاح</span></div>
        <div class="hstat"><b class="mono">${fmt(s.brands)}</b><span>ماركة</span></div>
        <div class="hstat"><b class="mono">${compact(s.downloads)}</b><span>تحميل</span></div>
      </div>
    </div>
  </section>

  ${adSlot('مساحة إعلانية أعلى الصفحة', 96)}

  <section class="sec">
    <div class="sec-head"><div class="sec-title">أحدث الملفات</div><a class="sec-link" href="#/new">كل الملفات <svg><use href="#i-chev"/></svg></a></div>
    <div class="hscroll">${newest.map((f) => fileCard(f, { tag: isNew(f.date) ? 'جديد' : '' })).join('')}</div>
  </section>

  <section class="sec">
    <div class="sec-head"><div class="sec-title">الأقسام بالماركة</div><a class="sec-link" href="#/brands">الكل <svg><use href="#i-chev"/></svg></a></div>
    <div class="bgrid">${state.brands.slice(0, 10).map(brandCard).join('')}</div>
  </section>

  <section class="sec">
    <div class="sec-head"><div class="sec-title">الأكثر تحميلًا</div><a class="sec-link" href="#/top">الترتيب الكامل <svg><use href="#i-chev"/></svg></a></div>
    <div class="flist">${top.map((f, i) => `<div class="rank"><span class="rank-n mono">${i + 1}</span>${fileCard(f)}</div>`).join('')}</div>
  </section>

  ${adSlot('مساحة إعلانية وسط الصفحة', 110)}

  <section class="sec">
    <div class="card">
      <h3><svg><use href="#i-shield"/></svg> الملفات كلها متجربة</h3>
      <p>كل سوفت وكل ملف قنوات بنجرّبه على الجهاز قبل النشر، وبنكتب تاريخ الإصدار وحجم الملف والملاحظات قبل ما تحمّل. لو الملف مش شغال معاك، ابعت لنا الموديل والسوفت الحالي وهنساعدك.</p>
    </div>
  </section>

  <footer class="foot">
    <div class="foot-links"><a href="#/brands">الأقسام</a><a href="#/search">بحث</a><a href="#/admin">لوحة التحكم</a><a href="#/new">أحدث الملفات</a></div>
    <div>© ${new Date().getFullYear()} مكتبة سوفتات · كل الحقوق محفوظة</div>
    <div style="opacity:.7">تقدر تضيف الموقع على شاشة موبايلك من قائمة المتصفح: إضافة إلى الشاشة الرئيسية.</div>
  </footer>`;
}

function viewBrands() {
  return `${phead('كل الأقسام', state.stats.brands + ' ماركة · ' + state.stats.files + ' ملف')}
  <div class="bgrid">${state.brands.map(brandCard).join('')}</div>
  ${adSlot('مساحة إعلانية في صفحة الأقسام', 96)}
  ${footerMini()}`;
}

function footerMini() {
  return `<footer class="foot"><div class="foot-links"><a href="#/">الرئيسية</a><a href="#/search">بحث</a><a href="#/admin">لوحة التحكم</a></div><div>© ${new Date().getFullYear()} مكتبة سوفتات</div></footer>`;
}

function viewBrand(id, modelFilter) {
  const b = brandOf(id);
  const all = state.files.filter((f) => f.brand === id);
  if (!all.length) return `${phead('ماركة غير موجودة', '', '#/brands')}<div class="sempty"><b>مفيش ملفات لهذه الماركة</b><span>ارجع للأقسام واختار ماركة تانية</span></div>`;
  const models = [...new Set(all.map((f) => f.model))];
  const files = modelFilter ? all.filter((f) => f.model === modelFilter) : all;
  const sorted = files.slice().sort((x, y) => y.date.localeCompare(x.date));
  const dl = all.reduce((s, f) => s + f.downloads, 0);
  return `${phead('الأقسام', '', '#/brands')}
  <section class="bhero" style="--c:${b.color}">
    <div class="bhero-top">
      <span class="bhero-mark">${esc((b.en || b.ar).slice(0, 2).toUpperCase())}</span>
      <div><h2>${esc(b.ar)}</h2><div class="en">${esc(b.en)}</div></div>
    </div>
    <div class="bhero-stats">
      <div><b class="mono">${all.length}</b><span>ملف</span></div>
      <div><b class="mono">${models.length}</b><span>موديل</span></div>
      <div><b class="mono">${compact(dl)}</b><span>تحميل</span></div>
    </div>
  </section>
  <div class="chips">
    <a class="chip ${!modelFilter ? 'on' : ''}" href="#/brand/${id}">كل الموديلات</a>
    ${models.map((m) => `<a class="chip ${modelFilter === m ? 'on' : ''}" href="#/brand/${id}?model=${encodeURIComponent(m)}">${esc(m)}</a>`).join('')}
  </div>
  <div class="sec">
    <div class="sec-head"><div class="sec-title">${modelFilter ? esc(modelFilter) : 'كل الملفات'}</div><span class="sec-link">${sorted.length} ملف</span></div>
    <div class="flist">${sorted.map((f) => fileCard(f, { tag: isNew(f.date) ? 'جديد' : '' })).join('')}</div>
  </div>
  ${adSlot('مساحة إعلانية في صفحة الماركة', 96)}
  ${footerMini()}`;
}

function viewList(kind) {
  const files = state.files.slice();
  if (kind === 'top') files.sort((a, b) => b.downloads - a.downloads);
  else files.sort((a, b) => b.date.localeCompare(a.date));
  const title = kind === 'top' ? 'الأكثر تحميلًا' : 'أحدث الملفات';
  const list = kind === 'top'
    ? files.slice(0, 20).map((f, i) => `<div class="rank"><span class="rank-n mono">${i + 1}</span>${fileCard(f)}</div>`).join('')
    : files.map((f) => fileCard(f, { tag: isNew(f.date) ? 'جديد' : '' })).join('');
  return `${phead(title, files.length + ' ملف')}<div class="flist">${list}</div>${adSlot('مساحة إعلانية', 96)}${footerMini()}`;
}

function viewFile(id) {
  const f = byId(id);
  if (!f) return `${phead('الملف غير موجود', '', '#/')}<div class="sempty"><b>الملف مش موجود</b><span>يمكن اتحذف أو اللينك قديم</span></div>`;
  const b = brandOf(f.brand);
  const similar = state.files.filter((x) => x.id !== f.id && (x.brand === f.brand || x.type === f.type)).slice(0, 3);
  const days = Object.keys(f.daily || {}).sort().slice(-7);
  const max = Math.max(1, ...days.map((d) => f.daily[d]));
  const bars = days.map((d) => `<i style="height:${Math.max(8, Math.round((f.daily[d] / max) * 100))}%" title="${f.daily[d]} تحميل"></i>`).join('');
  const dayNames = days.map((d) => `<span>${esc(new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short' }).format(parseDate(d)))}</span>`).join('');
  return `${phead('تفاصيل الملف', '', '#/brand/' + f.brand)}
  <section class="fhero">
    <span class="typepill" data-t="${f.type}"><svg><use href="#${typeIcon(f.type)}"/></svg> ${typeAr(f.type)}</span>
    <h1>${esc(f.title)}</h1>
    <div class="path"><a href="#/brand/${f.brand}">${esc(b.ar)}</a> <span>·</span> <a href="#/brand/${f.brand}?model=${encodeURIComponent(f.model)}">${esc(f.model)}</a></div>
    <div class="metagrid">
      <div><span>الإصدار</span><b class="mono">${esc(f.version || '—')}</b></div>
      <div><span>تاريخ الإصدار</span><b>${esc(dFmt.format(parseDate(f.date)))}</b></div>
      <div><span>حجم الملف</span><b class="mono">${esc(f.sizeLabel)}</b></div>
      <div><span>عدد التحميلات</span><b class="mono" id="dlcount">${fmt(f.downloads)}</b></div>
    </div>
  </section>

  <div class="card">
    <h3><svg><use href="#i-list"/></svg> ملاحظات الإصدار</h3>
    <p>${esc(f.notes || 'لا توجد ملاحظات على هذا الإصدار.')}</p>
  </div>

  <div class="card">
    <h3><svg><use href="#i-download"/></svg> التحميلات آخر 7 أيام</h3>
    <div class="chart">${bars}</div>
    <div class="chart-x">${dayNames}</div>
  </div>

  <div class="card">
    <h3><svg><use href="#i-shield"/></svg> طريقة التحميل والتركيب</h3>
    <ol class="steps">
      <li>اضغط على زر التحميل تحت، وافتح الملف اللي اتحمّل على الكمبيوتر أو الموبايل.</li>
      <li>لو الملف مضغوط (ZIP أو RAR)، فك الضغط عنه على الفلاشة، وخلي الملف في الفلاشة الأساسي مش جوّا فولدر.</li>
      <li>وصل الفلاشة بالرسيفر، وادخل على قائمة USB أو التحديث، واختار الملف وابدأ.</li>
      <li>سيب الجهاز يخلص لوحده وما تفصلش الكهرباء عنه، وبعدها اعمل بحث تلقائي لو الملف سوفت.</li>
    </ol>
  </div>

  <div class="sec">
    <div class="sec-head"><div class="sec-title">ملفات مشابهة</div></div>
    <div class="flist">${similar.map((x) => fileCard(x)).join('')}</div>
  </div>

  ${adSlot('مساحة إعلانية أسفل التفاصيل', 96)}
  ${footerMini()}
  <div class="dlbar"><button class="btn" id="dlbtn"><svg><use href="#i-download"/></svg> تحميل ${typeAr(f.type)} · ${esc(f.sizeLabel)}</button></div>`;
}

function viewSearch() {
  return `${phead('بحث', 'اكتب ماركة أو موديل أو نوع الملف', '#/')}
  <div class="searchbar"><svg><use href="#i-search"/></svg><input id="q" type="search" placeholder="إيكولينك، كيوماكس H4، ملف قنوات…" value="${esc(state.q)}" autocomplete="off"><span class="kbd">⌕</span></div>
  <div class="chips" id="qchips">
    <button class="chip" data-q="ملف قنوات">ملفات قنوات</button>
    <button class="chip" data-q="سوفت">سوفتات</button>
    <button class="chip" data-q="إيكولينك">إيكولينك</button>
    <button class="chip" data-q="كيوماكس">كيوماكس</button>
    <button class="chip" data-q="تايجر">تايجر</button>
    <button class="chip" data-q="ستارسات">ستارسات</button>
  </div>
  <div id="sres" class="sres"></div>
  ${footerMini()}`;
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
    ? `<div class="sec-head" style="margin-top:6px"><div class="sec-title">${res.length} نتيجة</div></div>` + res.map((f) => fileCard(f)).join('')
    : `<div class="sempty"><b>مفيش نتائج لـ "${esc(state.q)}"</b><span>جرّب اسم الماركة بالإنجليزي أو رقم الموديل</span></div>`;
}

/* ------------------------------- admin ---------------------------------- */
function viewAdmin() {
  if (!state.token) {
    return `${phead('لوحة التحكم', 'دخول محمد فقط', '#/')}
    <div class="card">
      <h3><svg><use href="#i-shield"/></svg> تسجيل الدخول</h3>
      <div class="field"><label for="pass">كلمة السر</label><input id="pass" type="password" placeholder="••••••••" autocomplete="current-password"></div>
      <button class="btn" id="loginbtn">دخول</button>
      <div class="note">لوحة التحكم دي بتخليك ترفع سوفت أو ملف قنوات جديد، وتشوف عدد التحميلات، وتمسح ملف. كلمة السر الافتراضية في النسخة التجريبية: sofa2026</div>
    </div>`;
  }
  const recent = state.files.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  return `${phead('لوحة التحكم', 'مرحبًا محمد', '#/')}
  <div class="statgrid">
    <div><b class="mono">${fmt(state.stats.files)}</b><span>ملف منشور</span></div>
    <div><b class="mono">${compact(state.stats.downloads)}</b><span>إجمالي التحميلات</span></div>
    <div><b class="mono">${fmt(state.stats.brands)}</b><span>ماركة</span></div>
    <div><b class="mono">${fmt(state.stats.models)}</b><span>موديل</span></div>
  </div>

  <div class="card">
    <h3><svg><use href="#i-upload"/></svg> رفع ملف جديد</h3>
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
    <div class="note">الملف بيتحفظ على السيرفر، والعدّاد بيبدأ من صفر ويزيد مع كل تحميل.</div>
  </div>

  <div class="card">
    <h3><svg><use href="#i-list"/></svg> أحدث الملفات</h3>
    ${recent.map((f) => `<div class="adminrow">
      <span class="fcard-ico" data-t="${f.type}" style="width:34px;height:34px;border-radius:10px"><svg style="width:16px;height:16px"><use href="#${typeIcon(f.type)}"/></svg></span>
      <span class="t"><b>${esc(f.title)}</b><span>${esc(f.model)} · ${esc(f.sizeLabel)} · ${fmt(f.downloads)} تحميل</span></span>
      <button class="icon-mini danger" data-del="${f.id}" aria-label="حذف"><svg><use href="#i-trash"/></svg></button>
    </div>`).join('')}
  </div>
  <button class="btn-ghost" id="logout" style="margin-top:14px;width:100%">خروج</button>
  ${footerMini()}`;
}

/* ------------------------------- router --------------------------------- */
function setNav(name) {
  document.querySelectorAll('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.nav === name));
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
  else if (parts[0] === 'file') { html = viewFile(parts[1]); nav = ''; }
  else if (parts[0] === 'search') { html = viewSearch(); nav = 'search'; }
  else if (parts[0] === 'admin') { html = viewAdmin(); nav = 'admin'; }
  else if (parts[0] === 'new') { html = viewList('new'); }
  else if (parts[0] === 'top') { html = viewList('top'); }
  else { html = viewHome(); }
  app().innerHTML = html;
  setNav(nav);
  afterRender(parts);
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
    document.querySelectorAll('#qchips .chip').forEach((c) => c.addEventListener('click', () => {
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
