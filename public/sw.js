// Healthy Fit — service worker: пуш-уведомления + быстрый и надёжный запуск.
// • Код и стили с версией в адресе (/app.js?v=…) неизменны: берём с телефона мгновенно, сеть не нужна.
// • Страница: сеть, но не дольше 3 с — иначе сохранённая копия (сервер перезапускается, мобильный интернет завис).
// • Прочая статика: сеть с ограничением 6 с, при сбое — копия.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.clients.claim();
  for (const k of await caches.keys()) if (k === 'hf-shell-v1' || k === 'hf-shell-v2') await caches.delete(k);   // старый кэш без версий
})()));

const SHELL = 'hf-shell-v3';   // v3: сброс копий, где под старым адресом мог лечь новый код
const STATIC = /\.(js|css|woff2|png|jpg|webp|svg|webmanifest)$/;
// AbortSignal.timeout нет в Safari до 16 — без запасного варианта на старых iPhone страница не открывалась бы вовсе
const withTimeout = (req, ms) => {
  if (AbortSignal.timeout) return fetch(req, { signal: AbortSignal.timeout(ms) });
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  return fetch(req, { signal: ac.signal }).finally(() => clearTimeout(t));
};
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/media/') || u.pathname === '/sw.js') return;
  const nav = r.mode === 'navigate';
  if (!nav && !STATIC.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    if (!nav && u.searchParams.has('v')) {
      const hit = await c.match(r.url);
      if (hit) return hit;
      const res = await fetch(r);
      // сервер ставит immutable, только если версия в адресе совпала с файлом, — иначе не кладём в кэш
      if (res.ok && /immutable/.test(res.headers.get('Cache-Control') || '')) {
        await c.put(r.url, res.clone()).catch(() => {});
        // убираем прошлые версии этого файла, чтобы кэш не рос
        for (const k of await c.keys()) { const ku = new URL(k.url); if (ku.pathname === u.pathname && ku.search !== u.search) c.delete(k); }
      }
      return res;
    }
    const key = nav ? '/' : u.pathname, cached = () => c.match(key);
    try {
      const res = await withTimeout(r, nav ? 3000 : 6000);
      if (res.status >= 500) { const hit = await cached(); if (hit) return hit; }
      if (res.ok && (!nav || u.pathname === '/')) c.put(key, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const hit = await cached();
      if (hit) return hit;
      throw err;
    }
  })());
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
      body: d.body || '', icon: d.icon || '/icon-192.png', badge: '/icon-192.png', tag: d.tag || undefined, renotify: Boolean(d.tag), timestamp: Date.now(),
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
