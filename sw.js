importScripts('core.js');
const G = self.Ganbei;
const CACHE = 'ganbei-v90';
const ASSETS = ['./', 'index.html', 'theme.js', 'app.js', 'core.js', 'base.css', 'fonts.css', ...G.BARS.flatMap(b => [`bars/${b}.css`, `bars/${b}.js`]),
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'badge-96.png',
  'fonts/Inter.woff2', 'fonts/Josefin.woff2', 'fonts/mark-serif.woff2', 'fonts/Cormorant.woff2', 'fonts/Cormorant-italic.woff2', 'fonts/Michroma.woff2', 'fonts/mark-sans.woff2',
  'fonts/PoiretOne.woff2', 'fonts/Marcellus.woff2', 'fonts/BodoniModa.woff2', 'fonts/BodoniModa-italic.woff2'];
const OWN = new Set(ASSETS.map(a => new URL(a, location).href));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first, but a host that hangs instead of failing (a LAN dev server, away from home) yields to the cache after 2.5 s.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  url.search = '';
  if (e.request.method !== 'GET' || !OWN.has(url.href)) return;
  const key = url.href, cached = () => caches.match(key);
  let put;
  const net = fetch(e.request).then(r => { if (r.status === 200) put = caches.open(CACHE).then(c => c.put(key, r.clone())); return r; });
  e.waitUntil(net.then(() => put).catch(() => {}));
  const timeout = new Promise(res => setTimeout(res, 2500)).then(cached);
  e.respondWith(Promise.race([net, timeout]).then(r => r || net).catch(() => cached()));
});

self.addEventListener('notificationclick', e => {
  e.waitUntil((async () => {
    if (e.action === 'drink' || e.action === 'done') {
      const st = await G.load();
      const now = Date.now();
      G.rollover(st, now);
      const last = st.session && st.session.drinks[st.session.drinks.length - 1];
      if (e.action === 'drink' && !(last && now - last.start < 45000)) {
        const { type, portion } = e.notification.data || {};
        G.pour(st, type || st.prefs.lastType, now, portion ?? G.placed(st, now)?.portion ?? 1);
      }
      if (e.action === 'done') G.finishActive(st, now);
      await G.save(st);
      await G.notify(self.registration, st, now);
      return;
    }
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) return wins[0].focus();
    return self.clients.openWindow('./');
  })());
});
