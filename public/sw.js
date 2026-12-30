/* sw.js — PWA: утсанд апп шиг суулгах, сүлжээ тасарсан үед энгийн хуудас харуулах.
 * Зөвхөн хувилбарын дугаартай статик файлуудыг (css, js, font, icon) кэшлэнэ. /api/ ба /data/-г ХЭЗЭЭ Ч кэшлэхгүй
 * (хувийн мэдээлэл, нэвтрэлт үргэлж серверээс). Хуудсыг эхлээд сүлжээнээс, тасарсан үед /offline.html. */
const V = 'ub-sw-v1';
const STATIC = /^\/(css|js|fonts|icons)\/|^\/(logo\.png|favicon\.(ico|svg)|manifest\.webmanifest)$/;
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(['/offline.html', '/css/tokens.css', '/css/404.css', '/logo.png'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const okToCache = (r) => r && r.ok && r.type === 'basic' && !r.redirected;
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (/^\/(api|data)\//.test(url.pathname)) return; // үргэлж сүлжээгээр
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  if (STATIC.test(url.pathname)) {
    e.respondWith(caches.open(V).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (okToCache(r)) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
