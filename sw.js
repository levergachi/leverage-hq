/*
 * 레버가치 HQ 서비스 워커: 오프라인 실행과 빠른 로딩.
 * - 경로는 모두 registration.scope 기준 상대경로라 /leverage-hq/ 서브패스에서도 동작한다.
 * - 캐시 우선으로 즉시 보여 주고, 뒤에서 네트워크로 새 파일을 받아 다음 실행에 반영한다.
 * - data.js 등을 고친 뒤 바로 반영하려면 아래 VERSION 숫자를 올린다.
 */
const VERSION = 'lhq-v3.0.0';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './css/hq.css',
  './js/data.js',
  './js/storage.js',
  './js/ui.js',
  './js/hq-config.js',
  './js/store.js',
  './js/auto.js',
  './js/command.js',
  './js/secretary.js',
  './js/voice.js',
  './js/office.js',
  './js/parts.js',
  './js/live.js',
  './js/loop.js',
  './js/growth.js',
  './js/brief.js',
  './js/hq.js',
  './js/app.js',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

const abs = (p) => new URL(p, self.registration.scope).toString();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(ASSETS.map(abs)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lhq-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const isPage = req.mode === 'navigate';
    const hit = await cache.match(req, { ignoreSearch: true }) || (isPage ? await cache.match(abs('./index.html')) : undefined);
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(isPage ? abs('./index.html') : req, res.clone());
        return res;
      })
      .catch(() => hit);
    if (hit) {
      event.waitUntil(network.then(() => undefined, () => undefined));
      return hit;
    }
    return network;
  })());
});

// 결정 알림을 누르면 앱을 열고 그 결정 카드로 이동
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = abs((event.notification.data && event.notification.data.url) || './#live');
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        c.postMessage({ goto: new URL(target).hash });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
