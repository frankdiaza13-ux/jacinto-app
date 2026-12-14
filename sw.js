/* Jacinto: guarda la app para abrir sin señal. Nunca guarda Google Sheets ni GitHub (otro origen). */
var VERSION = '2.6.0', CACHE = 'jacinto-v15';
var CASCARA = ['./', './index.html', './app.css?v=' + VERSION, './nucleo.js?v=' + VERSION, './app.js?v=' + VERSION, './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './logo.svg',
  './logo-naranjo.svg', './logo-azul.svg'];

self.addEventListener('install', function (e) {
  // v2.6: todo se baja de la red (saltando la copia del navegador) para que la versión nueva entre completa
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(CASCARA.map(function (u) {
      return fetch(new Request(u, { cache: 'reload' })).then(function (r) {
        if (!r.ok) throw new Error('No se pudo guardar ' + u);
        return c.put(u, r);
      });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () {
    // v2.6: le avisa a la app abierta qué versión llegó; si no es la que está corriendo, la app ofrece recargar
    return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
      cs.forEach(function (c) { c.postMessage({ tipo: 'version', v: VERSION }); });
    });
  }));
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
