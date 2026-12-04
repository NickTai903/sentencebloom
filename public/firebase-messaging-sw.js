/* SentenceBloom Firebase Cloud Messaging Background Worker */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = { title: 'SentenceBloom 複習提醒', body: '今天有待複習的英文錯題，花 5 分鐘維持語感吧！' };
  try {
    const parsed = event.data.json();
    if (parsed.notification) {
      payload = {
        title: parsed.notification.title || payload.title,
        body: parsed.notification.body || payload.body,
      };
    }
  } catch {
    payload.body = event.data.text() || payload.body;
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: { url: '/review-center' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
