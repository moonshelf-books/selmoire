/* Сельмуар (Selmoire): хранит приложение и картинки в телефоне, чтобы все открывалось сразу.
   Личный кабинет (/api/) и проверка обновлений сюда не попадают — они всегда идут в интернет. */
const C = 'selm-1';
const DOC = new URL('./', self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== C) await caches.delete(k);
    await self.clients.claim();
  })());
});

const ok = r => r && r.ok && r.status === 200 && r.type === 'basic';

async function fresh(u) {
  const r = await fetch(u.href, { cache: 'no-store', credentials: 'same-origin' });
  if (ok(r)) { const c = await caches.open(C); await c.put(DOC, r.clone()); }
  return r;
}

async function page(e, u) {
  const c = await caches.open(C);
  // Нажали «Обновить» — берем новую версию из интернета
  if (u.searchParams.has('u')) {
    try { return await fresh(u); } catch (x) { return (await c.match(DOC)) || Response.error(); }
  }
  const hit = await c.match(DOC);
  const net = fresh(u).catch(() => null);
  if (hit) { e.waitUntil(net); return hit; }
  return (await net) || Response.error();
}

async function file(req, u) {
  const key = new URL(u.href); key.searchParams.delete('r');
  const c = await caches.open(C);
  const hit = await c.match(key.href);
  if (hit) return hit;
  const r = await fetch(req);
  if (ok(r)) await c.put(key.href, r.clone());
  return r;
}

// Приложение присылает список файлов, которые уже скачало до появления «склада», — сохраняем их
self.addEventListener('message', e => {
  const list = (e.data && e.data.cache) || [];
  e.waitUntil((async () => {
    const c = await caches.open(C);
    const scope = new URL(self.registration.scope).pathname;
    for (const h of list) {
      try {
        const u = new URL(h); if (u.origin !== self.location.origin || u.pathname.includes('/api/')) continue;
        u.searchParams.delete('r');
        const doc = u.pathname === scope || u.pathname === scope + 'index.html';
        const key = doc ? DOC : u.href;
        if (await c.match(key)) continue;
        const r = await fetch(doc ? new URL(scope, u).href : u.href, { credentials: 'same-origin' });
        if (ok(r)) await c.put(key, r);
      } catch (x) {}
    }
  })());
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  if (u.pathname.includes('/api/')) return;
  if (r.headers.has('range') || u.searchParams.has('vc')) return;
  const scope = new URL(self.registration.scope).pathname;
  if (u.pathname === scope || u.pathname === scope + 'index.html') { e.respondWith(page(e, u)); return; }
  if (/\.(js|css|wasm|woff2?|ttf|otf|png|jpe?g|webp|svg|webmanifest)$/i.test(u.pathname) && !/\/sw\.js$/.test(u.pathname)) {
    e.respondWith(file(r, u));
  }
});
