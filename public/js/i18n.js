/* مكتبة سوفتات — interface language (ar default, en optional) */
'use strict';

var SOFA_LANG = (function () {
  if (/^\/en(\/|$)/.test(location.pathname)) return 'en';
  try { return localStorage.getItem('sofa_lang') === 'en' ? 'en' : 'ar'; } catch (_) { return 'ar'; }
})();

var EN = {
  'مكتبة سوفتات': 'Mktabet Softat',
  'سوفت وملفات قنوات الرسيفرات': 'Receiver firmware and channel files',
  'مليون': 'M',
  'ألف': 'K',
  'حجم غير معروف': 'Unknown size',
  'ملف قنوات': 'Channel file',
  'برامج': 'Tools',
  'سوفت': 'Firmware',
  'تحميل': 'Download',
  'التحميلات': 'Downloads',
  'إعلان': 'Ad',
  'مساحة إعلانية': 'Ad space',
  'شارك الصفحة': 'Share this page',
  'واتساب': 'WhatsApp',
  'فيسبوك': 'Facebook',
  'تيليجرام': 'Telegram',
  'قناة تيليجرام': 'Telegram channel',
  'قناة واتساب': 'WhatsApp channel',
  'انسخ اللينك': 'Copy link',
  'إلغاء': 'Cancel',
  'شارك': 'Share',
  'تم نسخ اللينك': 'Link copied',
  'مش قادر أنسخ، حدّد اللينك وانسخه يدوي': 'Could not copy, select the link and copy it manually',
  'ثبّت التطبيق: من سفاري اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»': 'Install the app: in Safari tap Share, then “Add to Home Screen”',
  'الأقسام': 'Sections',
  'أحدث الملفات': 'Newest files',
  'الأكثر تحميلًا': 'Most downloaded',
  'بحث': 'Search',
  'حسابي': 'My account',
  'لوحة التحكم': 'Admin',
  'كل الحقوق محفوظة': 'All rights reserved',
  'تقدر تضيف الموقع على شاشة موبايلك من قائمة المتصفح: إضافة إلى الشاشة الرئيسية.': 'You can add the site to your phone home screen from the browser menu: Add to Home Screen.',
  'مكتبة': 'Mktabet',
  'سوفتات': 'Softat',
  'سوفت وملفات قنوات محدّثة لكل ماركة وموديل، تنزيل مباشر وشرح تركيب على شاشة واحدة.': 'Up-to-date firmware and channel files for every brand and model, direct download and a one-screen install guide.',
  'حمّل السوفت': 'Download firmware',
  'ريسيفر': 'Satellite receiver',
  'دوّر بالماركة أو الموديل…': 'Search by brand or model…',
  'ملف متاح': 'files available',
  'ماركة': 'brands',
  'شارك المكتبة': 'Share the library',
  'كل الملفات': 'All files',
  'فهرس الماركات': 'Brand index',
  'الكل': 'All',
  'الترتيب': 'Sort',
  'الملفات كلها متجرَّبة': 'Every file is tested',
  'الرئيسية': 'Home',
  'كل الماركات': 'All brands',
  'ملف': 'files',
  'مفيش ملفات للماركة دي': 'No files for this brand',
  'ارجع للأقسام واختار ماركة تانية': 'Go back to sections and pick another brand',
  'موديل': 'models',
  'لسه من غير ملفات': 'No files yet',
  'المكتبة بتكبر أول بأول. لو عندك السوفت أو ملف القنوات للموديل ده ابعته وهينزل هنا': 'The library grows every day. If you have the firmware or channel file for this model, send it and it goes up here',
  'رجوع لكل موديلات': 'Back to all models',
  'الموديلات جاهزة فوق، وأول ما ينزل سوفت أو ملف قنوات هيظهر هنا.': 'The models are listed above; as soon as firmware or a channel file arrives it shows here.',
  'مفيش ملفات بالفلاتر دي': 'No files match these filters',
  'جرّب تشيل فلتر أو تختار موديل تاني': 'Try removing a filter or picking another model',
  'امسح الفلاتر': 'Clear filters',
  'الماركة': 'Brand',
  'شارك الماركة': 'Share brand',
  'كل الموديلات': 'All models',
  'لودر': 'Loader',
  'أعلى 20 ملف في عدد التحميلات': 'Top 20 files by downloads',
  'ملفات القنوات': 'Channel files',
  'كل ملفات القنوات مرتبة بالأحدث': 'All channel files, newest first',
  'لودرات': 'Loaders',
  'برامج تفليش الرسيفر من الكمبيوتر (ويندوز)': 'Receiver flashing tools for Windows',
  'مش بتتحط على الرسيفر': 'not copied to the receiver',
  'برامج وأدوات': 'Tools and utilities',
  'أدوات ولودرات بتشتغل على الكمبيوتر مش على الرسيفر': 'Tools and loaders that run on the computer, not the receiver',
  'كل الملفات مرتبة بتاريخ الإصدار': 'All files sorted by release date',
  'ملفات قنوات': 'Channel files',
  'الأرشيف': 'Archive',
  'أوفلاين': 'Offline',
  'ملفات الأوفلاين': 'Offline files',
  'قسم الأوفلاين لسه بيتجهز': 'The offline section is being prepared',
  'مفيش ملفات هنا لحد الآن. أول ما تنزل هتظهر في القسم ده زي باقي الأقسام.': 'No files here yet. As soon as they are added they appear here like any other section.',
  'سوفتات وملفات الأوفلاين': 'Offline firmware and files',
  'الملف مش موجود': 'File not found',
  'يمكن اتحذف أو اللينك قديم': 'It may have been removed or the link is old',
  'شارك الملف': 'Share file',
  'أداة بتشتغل على الكمبيوتر (ويندوز)، مش بتتحط على الرسيفر.': 'A tool that runs on the computer (Windows); it is not copied to the receiver.',
  'الملف ده بيتعاد استضافته دلوقتي وهيرجع قريب.': 'This file is being re-hosted and will be back soon.',
  'اللينك القديم لسه شغال وهيرجّعك لنفس الصفحة.': 'The old link still works and brings you to the same page.',
  'التحميل مستضاف على ميديافاير': 'Download hosted on MediaFire',
  'التحميل مستضاف على أرشيف الإنترنت': 'Download hosted on the Internet Archive',
  'الإصدار': 'Version',
  'تاريخ الإصدار': 'Release date',
  'حجم الملف': 'File size',
  'اسم الملف': 'File name',
  'اللانشر': 'Loader',
  'تنزيل اللانشر': 'Download loader',
  'عدد التحميلات': 'Downloads',
  'ملاحظات الإصدار': 'Release notes',
  'لا توجد ملاحظات على الإصدار ده.': 'No notes for this release.',
  'التحميلات آخر 7 أيام': 'Downloads in the last 7 days',
  'طريقة التحميل والتركيب': 'How to download and install',
  'اضغط على زر التحميل تحت، وافتح الملف اللي اتحمّل على الكمبيوتر أو الموبايل.': 'Press the download button below and open the file on your computer or phone.',
  'لو الملف مضغوط (': 'If the file is compressed (',
  'أو': 'or',
  '، فك الضغط عنه على الفلاشة، وخلي الملف في الفلاشة الأساسي مش جوّا فولدر.': '), extract it onto the USB stick and keep the file at the root of the stick, not inside a folder.',
  'وصل الفلاشة بالرسيفر، وادخل على قائمة': 'Plug the USB stick into the receiver, open the',
  'أو التحديث، واختار الملف وابدأ.': 'or update menu, choose the file and start.',
  'سيب الجهاز يخلص لوحده وما تفصلش الكهرباء عنه، وبعدها اعمل بحث تلقائي لو الملف سوفت.': 'Let the receiver finish on its own and do not cut the power; afterwards run an automatic search if the file was firmware.',
  'ملفات مشابهة': 'Similar files',
  'الملف بيتعاد استضافته': 'File is being re-hosted',
  'محفوظ': 'Saved',
  'احفظ': 'Save',
  'حساب اختياري': 'Optional account',
  'حسابك في المكتبة': 'Your library account',
  'دخول': 'Sign in',
  'حساب جديد': 'Create account',
  'الاسم': 'Name',
  'الإيميل': 'Email',
  'كلمة السر': 'Password',
  'حروف على الأقل': 'characters at least',
  'حسابك': 'Your account',
  'ملف محفوظ': 'saved',
  'تحميل في السجل': 'downloads in history',
  'الملفات المحفوظة': 'Saved files',
  'مفيش ملفات محفوظة': 'No saved files',
  'افتح أي ملف واضغط «احفظ» وهتلاقيه هنا.': 'Open any file and press “Save” and it shows up here.',
  'آخر التحميلات': 'Recent downloads',
  'خروج': 'Sign out',
  'اعمل حساب': 'Create account',
  'تم إنشاء الحساب': 'Account created',
  'أهلاً بيك': 'Welcome',
  'مش قادر أكمل': 'Could not continue',
  'الاتصال مش تمام، جرّب تاني': 'Connection problem, try again',
  'خرجت من الحساب': 'Signed out',
  'دوّر على ملفك': 'Find your file',
  'اكتب اسم الماركة، أو رقم الموديل، أو نوع الملف. جرّب بالإنجليزي لو العربي مطلعش نتيجة.': 'Type the brand, the model number or the file type. Try English if Arabic returns nothing.',
  'ابدأ الكتابة': 'Start typing',
  'مثلًا: كيوماكس': 'For example: Qmax',
  'أو ملف قنوات': 'or channel file',
  'فلاتر': 'Filters',
  'نتيجة': 'results',
  'مفيش نتائج لـ': 'No results for',
  'جرّب اسم الماركة بالإنجليزي أو رقم الموديل': 'Try the brand name in English or the model number',
  'غير محدد': 'Not set',
  'ميجا': 'MB',
  'تحذف الملف ده نهائي؟': 'Delete this file permanently?',
  'تم الحذف': 'Deleted',
  'مش قادر أحذف': 'Could not delete',
  'جاري التحميل…': 'Downloading…',
  'بدأ التحميل': 'Download started',
  'التحميل فشل، جرّب تاني': 'Download failed, try again',
  'مش قادر أحمّل البيانات': 'Could not load the data',
  'جرّب تحديث الصفحة': 'Try refreshing the page',
  'اتحفظ في حسابك': 'Saved to your account',
  'اتشال من المحفوظات': 'Removed from saved',
  'مش قادر أحفظ': 'Could not save',
  'الاتصال مش تمام': 'Connection problem',
  'كلمة السر غير صحيحة': 'Wrong password',
  'أهلاً يا محمد': 'Welcome back'
};

/* dynamic strings: [regex, replacement] applied to whole text nodes */
var EN_RULES = [
  [/^(\d[\d,]*)\s*ملف$/, '$1 files'],
  [/^(\d[\d,]*)\s*نتيجة$/, '$1 results'],
  [/^(\d[\d,]*)\s*ماركة$/, '$1 brands'],
  [/^(\d[\d,]*)\s*موديل$/, '$1 models'],
  [/^ملف متاح$/, 'files available'],
  [/^·\s*إصدار\s+(.+)$/, '· version $1']
];

function trText(s) {
  if (SOFA_LANG !== 'en' || !s) return s;
  var t = s.trim();
  if (!t) return s;
  if (Object.prototype.hasOwnProperty.call(EN, t)) return s.replace(t, EN[t]);
  for (var i = 0; i < EN_RULES.length; i++) {
    if (EN_RULES[i][0].test(t)) return s.replace(t, t.replace(EN_RULES[i][0], EN_RULES[i][1]));
  }
  return s;
}

var ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'value'];

function applyI18n(root) {
  var el = root || document.body;
  if (!el) return;
  var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  var nodes = [];
  var n;
  while ((n = walker.nextNode())) nodes.push(n);
  for (var i = 0; i < nodes.length; i++) {
    var node = nodes[i];
    var parent = node.parentElement;
    if (!parent || parent.closest('#boot')) continue;
    var out = trText(node.nodeValue);
    if (out !== node.nodeValue) node.nodeValue = out;
  }
  var all = el.querySelectorAll('[placeholder],[aria-label],[title],[alt]');
  for (var j = 0; j < all.length; j++) {
    var e = all[j];
    for (var k = 0; k < ATTRS.length; k++) {
      var v = e.getAttribute(ATTRS[k]);
      if (!v) continue;
      var nv = trText(v);
      if (nv !== v) e.setAttribute(ATTRS[k], nv);
    }
  }
  document.documentElement.setAttribute('lang', SOFA_LANG === 'en' ? 'en' : 'ar');
  document.documentElement.setAttribute('dir', SOFA_LANG === 'en' ? 'ltr' : 'rtl');
  var btn = document.getElementById('langtoggle');
  if (btn) {
    btn.textContent = SOFA_LANG === 'en' ? 'ع' : 'EN';
    btn.setAttribute('aria-label', SOFA_LANG === 'en' ? 'التبديل إلى العربية' : 'Switch to English');
  }
}

function setLang(lang) {
  SOFA_LANG = lang === 'en' ? 'en' : 'ar';
  try { localStorage.setItem('sofa_lang', SOFA_LANG); } catch (_) {}
  var path = location.pathname.replace(/^\/en(?=\/|$)/, '') || '/';
  var next = SOFA_LANG === 'en' ? ('/en' + (path === '/' ? '/' : path)) : path;
  if (window.history && window.history.replaceState) window.history.replaceState(null, '', next + location.hash);
  applyI18n(document.body);
  if (typeof route === 'function') route();
  applyI18n(document.body);
  var t = document.title;
  if (SOFA_LANG === 'en') document.title = t.replace('مكتبة سوفتات', 'Mktabet Softat');
}

function wireLang() {
  var btn = document.getElementById('langtoggle');
  if (!btn || btn.dataset.wired) return;
  btn.dataset.wired = '1';
  btn.addEventListener('click', function () { setLang(SOFA_LANG === 'en' ? 'ar' : 'en'); });
}
