/*
 * 레버가치 오피스 서비스 워커: 오프라인 실행과 빠른 로딩.
 * - 경로는 모두 registration.scope 기준 상대경로라 /leverage-hq/ 서브패스에서도 동작한다.
 * - v3.1.x(2026-12-13): 앱이 한 파일(index.html)로 바뀌어 캐시 목록을 그에 맞췄다.
 * - 화면(index.html)은 네트워크 먼저, 나머지는 캐시 먼저. 새 배포가 바로 보이도록.
 */
const VERSION = 'lhq-v3.1.1';
const ASSETS = [
  './',
  './index.html',
  './briefing.mp3',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

const abs = (p) => new URL(p, self.registration.scope).toString();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      // 한 파일이 없어도 설치는 끝나게 한다(전체가 깨지지 않도록).
      .then((cache) => Promise.all(ASSETS.map((p) => cache.add(abs(p)).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter((k) => k.startsWith('lhq-') && k !== VERSION);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // 예전 버전 캐시가 있던 브라우저는 이미 옛 화면을 받아 버렸다.
    // 새 버전으로 한 번만 다시 열어, 새로고침을 기다리지 않고 바로 새 화면을 보게 한다.
    if (old.length) {
      const list = await self.clients.matchAll({ type: 'window' });
      list.forEach((c) => { try { c.navigate(c.url).catch(() => null); } catch (e) { /* 무시 */ } });
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  const isPage = req.mode === 'navigate';

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);

    // 화면은 네트워크 먼저 → 새 배포가 바로 뜨고, 끊겼을 때만 캐시로.
    if (isPage) {
      try {
        const res = await fetch(req);
        if (res && res.ok && res.type === 'basic') cache.put(abs('./index.html'), res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(abs('./index.html'), { ignoreSearch: true });
        return hit || Response.error();
      }
    }

    // 나머지(음성·아이콘)는 캐시 먼저 → 뒤에서 새 파일로 갱신.
    const hit = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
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
