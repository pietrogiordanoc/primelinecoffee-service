// Coffee Service PWA: keep the installable shell, never cache private responses.
// A new navigation always requests the current deployment instead of old chunks.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('plforms-')).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Coffee Service</title><body style="font:16px system-ui;padding:2rem;color:#003f7f"><h2>Connection unavailable</h2><p>Reconnect to the internet, then reload this page.</p><button onclick="location.reload()">Try again</button></body>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
