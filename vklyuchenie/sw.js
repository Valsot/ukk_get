// Service worker тренажёра «Включение вагона».
// Всё нужное кладётся в кэш при установке — дальше приложение работает без сети.
// Когда меняешь index.html или звуки, подними VERSION — старый кэш удалится сам.
const VERSION = 'vkl-v7';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'img/sekop.jpg',
  'img/t_sekop.jpg',
  'img/pult.jpg',
  'img/t_pult.jpg',
  'img/ctl.jpg',
  'img/t_ctl.jpg',
  'img/left.jpg',
  'img/t_left.jpg',
  'img/right.jpg',
  'img/t_right.jpg',
  'img/doors.jpg',
  'img/t_doors.jpg',
  'img/cab1741.jpg',
  'img/t_cab1741.jpg',
  'img/cab1742.jpg',
  'img/t_cab1742.jpg',
  'img/vv.jpg',
  'img/t_vv.jpg',
  'img/nv.jpg',
  'img/t_nv.jpg',
  'img/park.jpg',
  'img/t_park.jpg',
  'img/sekopmod.jpg',
  'img/t_sekopmod.jpg',
  'img/sekopsw.jpg',
  'img/t_sekopsw.jpg',
  'snd/comp_start.mp3',
  'snd/comp_loop.mp3',
  'snd/comp_stop.mp3',
  'snd/air.mp3',
  'snd/door_open.mp3',
  'snd/door_close.mp3',
  'snd/kon_on.mp3',
  'snd/kon_off.mp3',
  'snd/zatorm.mp3',
  'snd/ottorm.mp3'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('vkl-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;           // чужие домены не трогаем

  // Только вход в приложение обновляет HTML: открытая отдельно фотография — ресурс.
  const appPage = url.pathname === new URL('./', location.href).pathname || url.pathname === new URL('index.html', location.href).pathname;
  if (req.mode === 'navigate' && appPage) {
    e.respondWith(
      fetch(req)
        .then(async (r) => {
          if (r.ok && /^text\/html(?:;|$)/i.test(r.headers.get('Content-Type') || '')) {
            const c = r.clone();
            await caches.open(VERSION).then((x) => x.put('index.html', c)).catch(() => {});
          }
          return r;
        })
        .catch(() => caches.match('index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Остальное (звуки, иконки, манифест): из кэша, если нет — из сети с докладкой в кэш.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then(async (r) => {
      if (r.ok && r.status === 200) { const c = r.clone(); await caches.open(VERSION).then((x) => x.put(req, c)).catch(() => {}); }
      return r;
    }))
  );
});
