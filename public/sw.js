const CACHE = 'sofa-v110';
const SHELL = ['/', '/index.html', '/css/styles.css?v=108', '/js/app.js?v=108', '/manifest.webmanifest',
  '/fonts/cairo-arabic.woff2', '/fonts/cairo-latin.woff2', '/fonts/amiri-arabic-bold.woff2', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-180.png', '/icons/icon-32.png', '/icons/icon-maskable-512.png', '/icons/splash-1170x2532.png', '/icons/splash-2048x2048.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/download/')) return;
  // صفحات: من الشبكة دايماً (الميتا بتتولد على السيرفر لكل صفحة)، والكاش للطوارئ بس
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/index.html')));
    return;
  }
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('/index.html')))
  );
});

// build v98

// build v99

// build v100

// build v101

// build v102

// build v103

// build v104

// build v105

// build v106

// build v108

// build v109

// build v110
