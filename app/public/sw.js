// Yolkly 서비스 워커: 알림만 맡는다 (화면 캐시는 하지 않음 — 늘 최신 앱)
// 푸시에는 내용이 없다. 깨어나면 로그인한 상태로 우리 서버에서 알림을 읽어 보여 준다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let list = [];
    try {
      const r = await fetch('/api/notices', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (r.ok) list = (await r.json()).notices || [];
    } catch { /* 연결 없음 */ }
    if (!list.length) return self.registration.showNotification('Yolkly', { body: '새 소식이 있어요', tag: 'yolkly', data: { link: '#now' } });
    const shown = list.slice(0, 3);
    for (const n of shown) await self.registration.showNotification(n.title, { body: `${n.body}${n.shop ? ` · ${n.shop}` : ''}`, tag: n.id, data: { link: n.link, id: n.id }, requireInteraction: Boolean(n.urgent) });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || '#now';
  const id = e.notification.data && e.notification.data.id;
  e.waitUntil((async () => {
    if (id) fetch('/api/notices/seen', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Gage': '1' }, body: JSON.stringify({ ids: [id] }) }).catch(() => {});
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if ('focus' in c) { c.navigate(`/${link}`); return c.focus(); }
    return self.clients.openWindow(`/${link}`);
  })());
});
