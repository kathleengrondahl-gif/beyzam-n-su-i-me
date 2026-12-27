/* PURE Ultra — Service Worker for iOS 16.4+ Safari PWA & Android Chrome Web Push */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Receive background Web Push notifications (fires even when phone screen is locked!)
self.addEventListener('push', (event) => {
  let data = {
    title: 'PURE · Su İçme Zamanı 💧',
    body: 'Bir bardak saf su ile enerjini ve odağını tazele.',
    tag: 'pure-hydration-reminder',
    url: '/#sec-tracker',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) data.body = text;
    }
  }

  const options = {
    body: data.body,
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/icon-192.png',
    tag: data.tag || 'pure-hydration-reminder',
    renotify: true,
    vibrate: [110, 55, 110],
    silent: false,
    data: {
      url: data.url || '/#sec-tracker',
    },
    actions: [
      { action: 'drink-250', title: '💧 +250 ml İçtim' },
      { action: 'open', title: 'Paneli Aç' },
    ],
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Support local notifications dispatched from the active page (required on Android Chrome)
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'SHOW_LOCAL_NOTIFICATION') return;
  const payload = event.data.payload || {};
  event.waitUntil(
    self.registration.showNotification(payload.title || 'PURE · Su İçme Zamanı 💧', {
      body: payload.body || 'Bir bardak saf su ile tazelen.',
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-192.png',
      tag: 'pure-hydration-reminder',
      renotify: true,
      vibrate: [110, 55, 110],
      data: { url: '/#sec-tracker' },
      actions: [
        { action: 'drink-250', title: '💧 +250 ml İçtim' },
        { action: 'open', title: 'Paneli Aç' },
      ],
    })
  );
});

// Handle tapping the notification or the "+250 ml İçtim" lockscreen button
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const isQuickAdd = event.action === 'drink-250';
  const targetUrl = isQuickAdd ? '/?quickAdd=250#sec-tracker' : (event.notification.data?.url || '/#sec-tracker');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          if (isQuickAdd) {
            client.postMessage({ type: 'QUICK_ADD', ml: 250 });
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
