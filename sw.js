/* sw.js — 离线壳缓存。更新版本号即可让客户端拉新版本，不动用户数据 */
const VERSION = 'yumi-v1.6.5';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/app.css',
  './js/app.js',
  './js/core/util.js',
  './js/core/ui.js',
  './js/core/store.js',
  './js/core/sync.js',
  './js/core/env.js',
  './js/core/speech.js',
  './js/core/intent.js',
  './js/core/charts.js',
  './js/core/lunar.js',
  './js/core/holidays.js',
  './js/core/share.js',
  './js/core/theme.js',
  './js/views/today.js',
  './js/views/goals.js',
  './js/views/habits.js',
  './js/views/review.js',
  './js/views/me.js',
  './js/views/timer.js',
  './js/views/anniversary.js',
  './js/views/body.js',
  './js/views/share.js',
  './js/views/settings.js',
  './js/views/forms.js',
  './js/views/voice.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', e => {
  // 不自动接管：新版本先等在 waiting，由页面提示用户「立即更新」后再切换，
  // 避免用户正在填表时页面被换掉。
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)));
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 云端 API 直连，不缓存

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});