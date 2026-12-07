/* Jacinto: guarda la app para abrir sin señal. Nunca guarda Google Sheets ni GitHub (otro origen). */
var CACHE = 'jacinto-v13';
var CASCARA = ['./', './index.html', './app.css', './nucleo.js', './app.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './logo.svg',
  './logo-naranjo.svg', './logo-azul.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CASCARA); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function guardar(req, resp) {
  if (resp && resp.ok && resp.type === 'basic') {
    var copia = resp.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copia); });
  }
  return resp;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // Sheets/GitHub: siempre red

  var esHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') !== -1;
  if (esHTML) {   // HTML: red primero (solo la página de la app se guarda como index.html)
    var esApp = url.pathname.slice(-1) === '/' || url.pathname.slice(-11) === '/index.html';
    e.respondWith(fetch(req).then(function (r) {
      if (r.ok && esApp) { var copia = r.clone(); caches.open(CACHE).then(function (c) { c.put('./index.html', copia); }); }
      return r;
    }).catch(function () {
      return caches.match('./index.html').then(function (r) { return r || caches.match('./'); });
    }));
    return;
  }
  if (/\.json$/.test(url.pathname)) {   // demo.json: red primero
    e.respondWith(fetch(req).then(function (r) { return guardar(req, r); }).catch(function () {
      return caches.match(req).then(function (r) { return r || Response.error(); });
    }));
    return;
  }
  // CSS/JS/íconos: copia al tiro y se actualiza por detrás
  e.respondWith(caches.match(req).then(function (hit) {
    var red = fetch(req).then(function (r) { return guardar(req, r); }).catch(function () { return hit || Response.error(); });
    return hit || red;
  }));
});
