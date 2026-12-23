// Service worker du verrou. Sans autorisation, il ne sert que la page noire.
// Après ouverture, il sert l'appli déchiffrée, rangée dans le cache « ouvert:… » de cet appareil (donc aussi hors ligne).
const APP = "depenses", ANCIENS = "depenses-";
const OUVERT = 'ouvert:' + APP, PORTE = 'porte:' + APP, STATIQUE = 'statique:' + APP;
const BASE = new URL('./', self.location).href;
const FICHIERS = ['garde.js', 'commun.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(PORTE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Efface les anciennes versions de l'appli, gardées en clair avant la mise en place du verrou.
  e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith(ANCIENS)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function deLAppli(req) {
  const u = new URL(req.url); u.search = ''; u.hash = '';
  if (u.href === BASE) u.pathname += 'index.html';
  const c = await caches.open(OUVERT);
  return (await c.match(BASE + '__version')) ? c.match(u.href) : undefined;
}
async function repondre(req) {
  const chemin = req.url.split(/[?#]/)[0].slice(BASE.length);
  if (FICHIERS.includes(chemin)) {               // le verrou lui-même : réseau d'abord, copie si hors ligne
    try {
      const r = await fetch(req, { cache: 'no-cache' });
      if (r.ok) (await caches.open(PORTE)).put(req, r.clone());
      return r;
    } catch { return (await caches.open(PORTE)).match(req); }
  }
  return (await deLAppli(req)) || fetch(req);
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) { if (req.url.startsWith(BASE)) e.respondWith(repondre(req)); return; }
  // Bibliothèques en version figée et polices : cache d'abord.
  if ((url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) || (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/'))
    || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(STATIQUE).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; })));
  }
});
