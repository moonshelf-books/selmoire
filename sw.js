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
  // Копию в «склад» кладем параллельно: страница начинает показываться сразу, не дожидаясь, пока скачается весь файл
  let save = null;
  if (ok(r)) { const cl = r.clone(); save = caches.open(C).then(c => c.put(DOC, cl)).catch(() => {}); }
  return { r, save };
}

async function page(u) {
  const c = await caches.open(C);
  // Нажали «Обновить» — берем новую версию из интернета
  if (u.searchParams.has('u')) {
    try { const f = await fresh(u); return { resp: f.r, save: f.save }; }
    catch (x) { return { resp: (await c.match(DOC)) || Response.error(), save: null }; }
  }
  const hit = await c.match(DOC);
  const net = fresh(u).catch(() => null);
  if (hit) return { resp: hit, save: net.then(f => f && f.save) };
  const f = await net;
  return { resp: f ? f.r : Response.error(), save: f ? f.save : null };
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
  if (u.pathname === scope || u.pathname === scope + 'index.html') { const p = page(u); e.respondWith(p.then(x => x.resp)); e.waitUntil(p.then(x => x.save).catch(() => {})); return; }
  if (/\.(js|css|wasm|woff2?|ttf|otf|png|jpe?g|webp|svg|webmanifest)$/i.test(u.pathname) && !/\/sw\.js$/.test(u.pathname)) {
    e.respondWith(file(r, u));
  }
});
