// Seeds data/db.json with realistic placeholder catalog entries for the Egyptian market.
// Real files will replace these stubs later. Run: node seed.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const DATA = path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

// Brands, their Arabic/English names and their model lists live in data/taxonomy.json.
// Add a brand or a model there, no code change needed.
const brands = JSON.parse(fs.readFileSync(path.join(DATA, 'taxonomy.json'), 'utf8'));

const SW = 'software';
const CH = 'channels';

// brand, model, type, version, daysAgo, sizeKB, downloads, notes, featured
const rows = [
  ['echolink', 'Zenith', SW, '2.05', 1, 8420, 12480, 'بيحل مشكلة تقطيع الصوت على قنوات beIN، وسرّع التنقل بين القنوات. اتمرر بالفلاشة من قائمة التحديث.', true],
  ['echolink', 'Zenith', CH, 'ديسمبر 2026', 1, 412, 9310, 'ملف مرتب: قرآن، منوعات، أطفال، رياضة، أفلام، مسلسلات، أخبار. نايل سات + هوت بيرد بمفضلات جاهزة.', true],
  ['echolink', 'Z130', SW, '1.88', 3, 7168, 6120, 'تحديث بيصلح إعادة التشغيل المفاجئ بعد تركيب طبق متحرك، وبيضيف دعم ريموت جديد.', false],
  ['echolink', 'Femto Plus', SW, '3.12', 6, 6240, 4870, 'سوفت مستقر بيقلل حرارة الجهاز، وبيحسن جودة الصورة على HDMI.', false],
  ['echolink', 'Femto Plus', CH, 'ديسمبر 2026', 6, 388, 5240, 'ملف قنوات كامل بالعربي والإنجليزي، مع ترتيب القنوات الدينية أولًا.', false],
  ['echolink', 'Grand Pro', SW, '1.42', 11, 7936, 3120, 'بيصلح مشكلة عدم قراءة فلاشة USB أكبر من 32 جيجا.', false],
  ['echolink', '880 HD', CH, 'نوفمبر 2026', 19, 296, 2210, 'ملف نايل سات فقط، خفيف ومناسب للأجهزة القديمة.', false],

  ['qmax', '999 جوكر V3', SW, '2.11', 2, 5120, 14260, 'أهم تحديث للسوفتات من 211 لأعلى: بيصلح البحث الأعمى وبيثبت الترجمة على القنوات الأجنبية.', true],
  ['qmax', '999 جوكر V3', CH, 'ديسمبر 2026', 2, 468, 11890, 'ملف عربي وإنجليزي مرتب بأقسام: قرآن، مديح، أطفال، تعليم، وثائقي، محلي، دراما، أفلام، رياضة، أخبار.', true],
  ['qmax', 'H4', SW, '1.96', 5, 6144, 7430, 'بيحل مشكلة الوقوف على شاشة الترحيب بعد التحديث السابق.', false],
  ['qmax', 'H4', CH, 'ديسمبر 2026', 5, 452, 6210, 'ملف نايل سات + هوت بيرد، وفيه قائمة مفضلة للقنوات الرياضية.', false],
  ['qmax', 'H6 Mini', SW, '4.03', 8, 11264, 5890, 'سوفت بيضيف دعم تطبيق IPTV جديد، وبيصلح تقطيع الصوت في القنوات الأجنبية.', false],
  ['qmax', 'H1 Mini', CH, 'نوفمبر 2026', 16, 342, 3480, 'ملف مرتب للأجهزة الصغيرة، بدون قنوات مكررة.', false],
  ['qmax', 'Salik H2 Plus', SW, '2.07', 22, 5760, 2760, 'بيصلح مشكلة الريموت بعد التحويل، وبيحسن سرعة فتح القوائم.', false],

  ['starsat', 'SR-2000 ACE HD', SW, '2.79', 4, 9216, 9870, 'تحديث رسمي بيصلح مشاكل الشبكة وبيضيف سيرفر جديد.', false],
  ['starsat', 'SR-2000 ACE HD', CH, 'ديسمبر 2026', 4, 476, 8120, 'ملف كامل نايل سات + هوت بيرد + أسترا، مرتب ترتيب احترافي.', false],
  ['starsat', 'SR-1515 HD Extreme', SW, '1.65', 9, 7680, 6240, 'بيصلح مشكلة الصوت في قنوات MBC بعد التحديث الأخير.', false],
  ['starsat', 'SR-2090 HD Vega', SW, '3.21', 14, 8320, 4310, 'سوفت بيحسن استقبال الإشارة الضعيفة، وبيقلل وقت البحث.', false],
  ['starsat', 'SR-6969 HD', CH, 'نوفمبر 2026', 21, 404, 2890, 'ملف مرتب بالعربي مع مفضلة للأفلام والمسلسلات.', false],

  ['tiger', 'T8 High Class', SW, '3.44', 3, 13312, 10240, 'سوفت بيفتح قنوات جديدة على النايل سات، وبيصلح مشكلة التجمد مع الواي فاي.', true],
  ['tiger', 'T800', SW, '2.18', 7, 10240, 7180, 'بيحل مشكلة الكراش المتكرر بعد تحويل الجهاز.', false],
  ['tiger', 'T800', CH, 'ديسمبر 2026', 7, 512, 6540, 'ملف قنوات مرتب عربي وإنجليزي، نايل سات + هوت بيرد + أسترا.', false],
  ['tiger', 'T6 Class', SW, '1.31', 12, 8704, 3980, 'تحديث بيضيف دعم يوتيوب، وبيصلح الترجمة.', false],
  ['tiger', 'T245 Ultra', CH, 'نوفمبر 2026', 24, 368, 2410, 'ملف خفيف مرتب للأجهزة الحديثة.', false],

  ['starnet', 'Q999', SW, '2.51', 5, 6912, 5640, 'بيصلح مشكلة عدم حفظ الإعدادات بعد فصل الكهرباء.', false],
  ['starnet', 'Q999', CH, 'ديسمبر 2026', 5, 428, 4820, 'ملف نايل سات مرتب بأقسام، وفيه مفضلة للقنوات الدينية.', false],
  ['starnet', 'Volvo Force 5G', SW, '2517', 10, 12288, 4310, 'أحدث إصدار للسوفت، بيحسن سرعة الاتصال وبيصلح مشاكل السيرفر.', false],
  ['starnet', 'X1 Turbo', CH, 'نوفمبر 2026', 27, 316, 1920, 'ملف مرتب للأجهزة الصغيرة.', false],

  ['spider', 'Z500', SW, '1.77', 13, 7168, 3210, 'بيحل مشكلة إعادة التشغيل عند تغيير القمر.', false],
  ['spider', 'Z500', CH, 'ديسمبر 2026', 13, 392, 3040, 'ملف مرتب نايل سات + هوت بيرد مع مفضلات.', false],
  ['spider', 'X Plus', SW, '2.09', 29, 6144, 1680, 'سوفت بيحسن جودة الصورة على SD.', false],

  ['mediastar', 'MS-9800', SW, '1.55', 15, 8832, 2540, 'بيصلح مشكلة الصوت في قنوات beIN، وبيضيف سيرفر مجاني 6 شهور.', false],
  ['mediastar', 'Forever 50', CH, 'ديسمبر 2026', 15, 436, 2130, 'ملف عربي مرتب مع قنوات راديو.', false],

  ['redline', 'INT 128', SW, '2.66', 17, 10240, 2870, 'سوفت لأجهزة 1 جيجا رام، بيحسن الأداء وبيقلل التهنيج.', false],
  ['redline', 'INT 128', CH, 'ديسمبر 2026', 17, 448, 2310, 'ملف مرتب نايل سات + هوت بيرد، مناسب لأجهزة 1 جيجا.', false],
  ['redline', 'X 4K', SW, '1.14', 31, 15360, 1420, 'تحديث بيصلح مشكلة 4K على شاشات Samsung.', false],

  ['supergold', 'SG-555', CH, 'ديسمبر 2026', 18, 352, 1740, 'ملف قنوات مرتب بالعربي، نايل سات فقط.', false],
  ['supergold', 'SG-610 HD Mini', SW, '1.09', 34, 5120, 1180, 'بيصلح مشكلة الريموت وبيحسن الاستجابة.', false],

  ['vision', 'Pocket', SW, '2.31', 20, 5632, 1320, 'سوفت بيصلح مشكلة البحث عن القنوات.', false],
  ['vision', 'Fun Pro', CH, 'نوفمبر 2026', 33, 288, 940, 'ملف خفيف مرتب للأجهزة الصغيرة.', false],

  ['sunplus', '1506T', SW, '2.14', 2, 6656, 1420, 'سوفت رام 4 بواي فاي داخلي: بيصلح تقطيع الصوت وبيضيف سيرفر جديد.', false, { ram: '4', wifi: 'internal' }],
  ['sunplus', '1506T', SW, '2.16', 2, 6784, 1180, 'نسخة رام 4 بواي فاي خارجي (أدابتور USB)، نفس الإصلاحات مع دعم TP-Link.', false, { ram: '4', wifi: 'external' }],
  ['sunplus', '1506T', SW, '3.02', 4, 9216, 960, 'سوفت رام 8 بواي فاي داخلي: بيحسن سرعة التنقل وبيصلح إعادة التشغيل.', false, { ram: '8', wifi: 'internal' }],
  ['sunplus', '1506T', SW, '3.04', 4, 9344, 840, 'نسخة رام 8 بواي فاي خارجي، للأجهزة اللي اتشال منها موديول الواي فاي.', false, { ram: '8', wifi: 'external' }],
  ['sunplus', '1512', SW, '1.58', 7, 7168, 720, 'سوفت رام 4 بواي فاي داخلي لموديل 1512، بيصلح البحث الأعمى.', false, { ram: '4', wifi: 'internal' }],
  ['sunplus', '1512', SW, '1.61', 7, 7296, 610, 'سوفت رام 8 بواي فاي خارجي لموديل 1512، مع تحسين استقبال الإشارة.', false, { ram: '8', wifi: 'external' }],
  ['sunplus', '1512', CH, 'ديسمبر 2026', 9, 428, 540, 'ملف قنوات مرتب لموديل 1512 رام 4 بواي فاي داخلي، نايل سات + هوت بيرد.', false, { ram: '4', wifi: 'internal' }],
  ['sunplus', '2507', CH, 'ديسمبر 2026', 11, 412, 460, 'ملف قنوات لموديل 2507 رام 8 بواي فاي خارجي، مرتب بالعربي بمفضلات جاهزة.', false, { ram: '8', wifi: 'external' }]
];

// Placeholder files are pointed at real model names from the taxonomy.
const MODEL_MAP = {
  echolink: { 'Zenith': 'CLASICO 7', 'Z130': 'ATOMO 7', 'Femto Plus': 'FEMTO PRO 6', 'Grand Pro': 'PRIME', '880 HD': 'NIRVANA 3' },
  qmax: { '999 جوكر V3': 'MST-999 H9 MINI XR', 'H4': 'H8', 'H6 Mini': 'H10 NEW', 'H1 Mini': 'MST-999 H1 MINI', 'Salik H2 Plus': 'MST-999 H2 PLUS' },
  starsat: { 'SR-2000 ACE HD': 'SR-T30 PRO', 'SR-1515 HD Extreme': 'SR-8080HD', 'SR-2090 HD Vega': 'SR-4050HD EXTREME', 'SR-6969 HD': 'SR-600HD' },
  tiger: { 'T8 High Class': 'T8 HIGH CLASS V3', 'T800': 'T800 HYPER', 'T6 Class': 'T66 FOREVER', 'T245 Ultra': 'T22 FOREVER' },
  starnet: { 'Q999': 'FORCE 5G', 'Volvo Force 5G': 'LINUX 4K', 'X1 Turbo': 'EDGE PRO' },
  spider: { 'Z500': 'V990', 'X Plus': 'V800 ULTIMATE' },
  mediastar: { 'MS-9800': 'MS-3500 UNEVA', 'Forever 50': 'MS-15000 FOREVER' },
  redline: { 'INT 128': 'TS 8000 HD PLUS', 'X 4K': 'Y20 COMBO TGH140' },
  supergold: { 'SG-610 HD Mini': 'SG-610 HD MINI' },
  vision: { 'Pocket': 'POCKET', 'Fun Pro': 'FUN PRO' }
};

const today = new Date('2026-12-27T10:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);
const files = rows.map((r, i) => {
  const [brand, rawModel, type, version, daysAgo, sizeKB, downloads, notes, featured, attrs] = r;
  const model = (MODEL_MAP[brand] && MODEL_MAP[brand][rawModel]) || rawModel;
  const d = new Date(today.getTime() - daysAgo * 86400000);
  const typeAr = type === 'channels' ? 'ملف قنوات' : 'سوفت';
  const brandObj = brands.find((b) => b.id === brand);
  const id = `${brand}-${model.replace(/[^\w\u0600-\u06FF]+/g, '-').toLowerCase()}-${type}-${String(i + 1).padStart(2, '0')}`;
  const stored = `${id}.bin`;
  const stub = `مكتبة سوفتات — ملف تجريبي (Placeholder)\n\n` +
    `الجهاز: ${brandObj.ar} ${model}\nالنوع: ${typeAr}\nالإصدار: ${version}\nالتاريخ: ${iso(d)}\n\n` +
    `هذا ملف وهمي حجمه صغير جدًا، موجود بس عشان تجرب زر التحميل وعدّاد التحميلات.\n` +
    `الملف الحقيقي هيتحط مكانه لما ترفعه من لوحة التحكم.\n`;
  fs.writeFileSync(path.join(UPLOADS, stored), stub, 'utf8');
  // downloads by day for the little chart on the file page
  const daily = {};
  const base = Math.max(3, Math.round(downloads / 60));
  for (let k = 0; k < 7; k++) {
    const day = new Date(today.getTime() - k * 86400000).toISOString().slice(0, 10);
    daily[day] = Math.max(1, Math.round(base * (0.55 + ((i * 7 + k * 13) % 100) / 100)));
  }
  return {
    id,
    brand,
    model,
    type,
    title: `${typeAr} ${brandObj.ar} ${model}${type === 'software' && version ? ' · إصدار ' + version : ''}`,
    version,
    date: iso(d),
    size: sizeKB * 1024,
    notes,
    downloads,
    daily,
    featured: !!featured,
    stored,
    original: stored,
    ...(attrs ? { attrs } : {})
  };
});

const db = {
  site: { name: 'مكتبة سوفتات', nameEn: 'Software Library' },
  brands,
  files
};

fs.writeFileSync(path.join(DATA, 'db.json'), JSON.stringify(db, null, 2));
console.log('seeded', brands.length, 'brands and', files.length, 'files');
