/* ============================================================
   同行 · Service Worker
   - 统一「网络优先 + 缓存兜底」：保证发布新版本后第一次打开就是新代码
   - 跨域请求（云服务 SDK、天气、微信授权）直连，不进缓存
   ============================================================ */
const VER = '20261208-1';
const VERSION = 'tongxing-v14';
const PRECACHE = [
  './index.html',
  './login.html',
  './manifest.json?v=' + VER,
  './css/style.css?v=' + VER,
  './js/data.js?v=' + VER,
  './js/app.js?v=' + VER,
  './js/auth.js?v=' + VER,
  './js/cloud.js?v=' + VER,
  './js/pwa.js?v=' + VER,
  './js/qrcode.min.js?v=' + VER,
  './icons/qr-link.png?v=' + VER,
  './js/friends.js?v=' + VER,
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => cache.addAll(PRECACHE).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 跨域一律直连
  if (url.origin !== self.location.origin) return;

  // 页面导航与静态资源：先走网络，拿到就顺手更新缓存；断网才用缓存
  event.respondWith(
    fetch(req, { cache: 'reload' })
      .then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'Offline' });
      }))
  );
});
