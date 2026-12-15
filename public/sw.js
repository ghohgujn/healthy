// Сервер подставляет хеш файлов. Обновление активируется только после успешной загрузки всего комплекта.
const SHELL = 'hf-shell-__SHELL_HASH__';
const files = ['/', '/config.js', '/calc.js', '/app.js', '/social.js', '/share.js', '/onboarding.js', '/posts.js', '/reports.js',
  '/tokens.css', '/app.css', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-180.png',
  '/fonts/onest-cyrillic-wght-normal.woff2', '/fonts/onest-latin-wght-normal.woff2'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(SHELL);
  await cache.addAll(files.map(path => new Request(path, { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim();
  for (const key of await caches.keys()) if (key.startsWith('hf-shell-') && key !== SHELL) await caches.delete(key);
})()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const path = u.pathname === '/index.html' ? '/' : u.pathname;
  if (!files.includes(path)) return;
  e.respondWith(caches.match(path, { cacheName: SHELL }).catch(() => null).then(hit => hit || fetch(r)));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // открытой вкладке — для всплывашки внутри приложения
    for (const w of wins) w.postMessage({ type: 'push', data: d });
    // приложение открыто на экране — хватит всплывашки внутри. Исключение — Apple: iOS отзывает подписку за «молчаливые» пуши
    const apple = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent);
    if (!apple && wins.some(w => w.visibilityState === 'visible' && w.focused)) return;
    await self.registration.showNotification(d.title || 'Healthy Fit', {
      body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: d.tag || undefined, renotify: Boolean(d.tag),
      data: { url: d.url || '/' },
    });
    if (self.navigator && 'setAppBadge' in self.navigator) try { await self.navigator.setAppBadge(); } catch {}
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(x => new URL(x.url).origin === self.location.origin);
    if (w) { await w.focus(); w.postMessage({ type: 'open', url }); return; }
    await self.clients.openWindow(url);
  })());
});

// push-сервис сменил подписку (бывает на iOS и Android) — сразу оформляем новую и сообщаем серверу, иначе пуши молча пропадут
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    try {
      const { key } = await (await fetch('/api/push/key', { credentials: 'same-origin' })).json();
      const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - key.length % 4) % 4));
      const sub = e.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
      await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
    } catch {}
  })());
});
