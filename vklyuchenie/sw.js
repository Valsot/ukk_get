// Service worker тренажёра «Включение вагона».
// Всё нужное кладётся в кэш при установке — дальше приложение работает без сети.
// Когда меняешь index.html или звуки, подними VERSION — старый кэш удалится сам.
const VERSION = 'vkl-v1';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'snd/comp_start.mp3',
  'snd/comp_loop.mp3',
  'snd/comp_stop.mp3',
  'snd/air.mp3',
  'snd/door_open.mp3',
  'snd/door_close.mp3',
  'snd/kon_on.mp3',
  'snd/kon_off.mp3'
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

  // Страница: сначала сеть (чтобы правки доезжали), без сети — из кэша.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((x) => x.put('index.html', c)); } return r; })
        .catch(() => caches.match('index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Остальное (звуки, иконки, манифест): из кэша, если нет — из сети с докладкой в кэш.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok && r.status === 200) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)); }
      return r;
    }))
  );
});
