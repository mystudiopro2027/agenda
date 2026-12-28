/* =====================================================
   SERVICE WORKER - My Studio Pro
   Versão: v1 (sempre que mudar o app, aumente esse número)
   ===================================================== */

const CACHE_NAME = 'my-studio-pro-v30';

const ARQUIVOS_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icone-192.png',
  './icone-512.png'
];

const CDN_CACHE = [
  'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://cdn.jsdelivr.net/npm/chart.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js'
];

/* ---------- INSTALL ---------- */
self.addEventListener('install', (event) => {
  console.log('[SW] Instalando versão', CACHE_NAME);
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const obrigatorios = cache.addAll(ARQUIVOS_CACHE);
      const cdn = Promise.allSettled(
        CDN_CACHE.map(url => cache.add(url).catch(err => console.warn('[SW] Falha CDN:', url, err)))
      );
      return Promise.all([obrigatorios, cdn]);
    }).then(() => self.skipWaiting())
  );
});

/* ---------- ACTIVATE ---------- */
self.addEventListener('activate', (event) => {
  console.log('[SW] Ativando versão', CACHE_NAME);
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[SW] Removendo cache antigo:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

/* ---------- FETCH ---------- */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Ignora chamadas do Firebase e Webhooks externos
  if (request.url.includes('firestore.googleapis.com') ||
      request.url.includes('firebaseio.com') ||
      request.url.includes('identitytoolkit.googleapis.com') ||
      request.url.includes('securetoken.googleapis.com') ||
      request.url.includes('firebaseinstallations.googleapis.com') ||
      request.url.includes('fcmregistrations.googleapis.com') ||
      request.url.includes('script.google.com')) {
    return;
  }

  const url = new URL(request.url);

  // HTML / navegação: NETWORK-FIRST
  if (request.mode === 'navigate' ||
      url.pathname.endsWith('.html') ||
      url.pathname === '/' ||
      url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone).catch(() => {}));
          }
          return response;
        })
        .catch(() => caches.match(request).then(c => c || caches.match('./index.html')))
    );
    return;
  }

  // CDN: CACHE-FIRST
  if (url.origin !== self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type !== 'opaque') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone).catch(() => {}));
          }
          return response;
        });
      })
    );
    return;
  }

  // Outros arquivos locais: NETWORK-FIRST
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type !== 'opaque') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone).catch(() => {}));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

/* ---------- MENSAGENS DO APP ---------- */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/* ---------- NOTIFICAÇÕES PUSH NATIVAS (FCM) ---------- */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { notification: { title: 'My Studio Pro', body: event.data ? event.data.text() : 'Novo agendamento recebido!' } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'Novo agendamento!';
  const body = notif.body || data.body || 'Uma cliente solicitou um horário pelo seu link.';
  const url = data.url || './#tab-agenda';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icone-192.png',
      badge: './icone-192.png',
      tag: 'msp-agendamento-' + Date.now(),
      renotify: true,
      data: { url }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './#tab-agenda';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          try { client.navigate(targetUrl); } catch (e) {}
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
