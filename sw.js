const CACHE_NAME = 'pwa-cache-v3';
const urlsToCache = [
    '/',
    '/index.html',
    '/content/home.html',
    '/content/about.html',
    '/app.js',
    '/sw.js',
    '/styles.css',
    '/manifest.json',
    '/icons/favicon-128x128.png',
    '/icons/favicon-48x48.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(urlsToCache))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.map((key) => {
                if (key !== CACHE_NAME) return caches.delete(key);
            }))
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    const isApi = ['/subscribe', '/unsubscribe', '/snooze', '/socket.io'].some(p => url.pathname.startsWith(p));
    if (isApi) return;

    event.respondWith(
        caches.match(request).then((cached) => {
            if (cached) return cached;
            return fetch(request).then((response) => {
                if (!response || response.status !== 200 || response.type !== 'basic') {
                    return response;
                }
                const responseClone = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
                return response;
            }).catch(() => {
                if (request.destination === 'document') {
                    return caches.match('/index.html');
                }
            });
        })
    );
});

self.addEventListener('push', (event) => {
    let data = { title: 'Напоминание', body: '', reminderId: null };
    if (event.data) {
        try { data = event.data.json(); } catch {}
    }

    const options = {
        body: data.body,
        icon: '/icons/favicon-128x128.png',
        badge: '/icons/favicon-48x48.png',
        data: { reminderId: data.reminderId },
        requireInteraction: true
    };

    if (data.reminderId) {
        options.actions = [{ action: 'snooze', title: 'Отложить на 5 минут' }];
    }

    const notifyClients = self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((client) => client.postMessage({
            type: 'reminder',
            body: data.body
        }));
    });

    event.waitUntil(
        Promise.all([
            self.registration.showNotification(data.title, options),
            notifyClients
        ])
    );
});

self.addEventListener('notificationclick', (event) => {
    const reminderId = event.notification.data?.reminderId;
    event.notification.close();

    if (event.action === 'snooze' && reminderId) {
        event.waitUntil(
            fetch(`/snooze?reminderId=${reminderId}`, { method: 'POST' })
        );
        return;
    }

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            if (clientList.length > 0) return clientList[0].focus();
            return clients.openWindow('/');
        })
    );
});