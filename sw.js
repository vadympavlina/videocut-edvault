// Відеоредактор Edvault · service worker: працює без мережі, оновлюється з повідомленням, приймає файли зі «Поділитися».
// Список файлів і версію пише scripts/sw-build.mjs (між мітками нижче), руками не редагуйте.
/* precache */
const VERSION = '6f06497f436a';
const PRECACHE = ["./","favicon.ico","favicon.svg","fonts/caveat-cyrillic-wght-normal.woff2","fonts/caveat-latin-wght-normal.woff2","fonts/comfortaa-cyrillic-wght-normal.woff2","fonts/comfortaa-latin-wght-normal.woff2","fonts/commissioner-cyrillic-wght-normal.woff2","fonts/commissioner-latin-wght-normal.woff2","fonts/fonts.css","fonts/ibm-plex-sans-cyrillic-400-normal.woff2","fonts/ibm-plex-sans-cyrillic-500-normal.woff2","fonts/ibm-plex-sans-cyrillic-600-normal.woff2","fonts/ibm-plex-sans-cyrillic-700-normal.woff2","fonts/ibm-plex-sans-latin-400-normal.woff2","fonts/ibm-plex-sans-latin-500-normal.woff2","fonts/ibm-plex-sans-latin-600-normal.woff2","fonts/ibm-plex-sans-latin-700-normal.woff2","fonts/inter-cyrillic-wght-normal.woff2","fonts/inter-latin-wght-normal.woff2","fonts/jetbrains-mono-cyrillic-wght-normal.woff2","fonts/jetbrains-mono-latin-wght-normal.woff2","fonts/literata-cyrillic-wght-italic.woff2","fonts/literata-cyrillic-wght-normal.woff2","fonts/literata-latin-wght-italic.woff2","fonts/literata-latin-wght-normal.woff2","fonts/montserrat-cyrillic-wght-normal.woff2","fonts/montserrat-latin-wght-normal.woff2","fonts/oswald-cyrillic-wght-normal.woff2","fonts/oswald-latin-wght-normal.woff2","fonts/roboto-slab-cyrillic-wght-normal.woff2","fonts/roboto-slab-latin-wght-normal.woff2","fonts/rubik-cyrillic-wght-normal.woff2","fonts/rubik-latin-wght-normal.woff2","icons/videocut-180.png","icons/videocut-192.png","icons/videocut-512.png","icons/videocut-maskable-192.png","icons/videocut-maskable-512.png","icons/videocut.ico","icons/videocut.svg","index.html","manifest.webmanifest","videocut-app/app.css","videocut-app/js/a11y.js","videocut-app/js/asr-worker.js","videocut-app/js/asr.js","videocut-app/js/audio.js","videocut-app/js/cc-panel.js","videocut-app/js/cc.js","videocut-app/js/chroma.js","videocut-app/js/color-ui.js","videocut-app/js/color.js","videocut-app/js/convert.js","videocut-app/js/ctxmenu.js","videocut-app/js/db.js","videocut-app/js/denoise.js","videocut-app/js/dock.js","videocut-app/js/duck.js","videocut-app/js/export-ui.js","videocut-app/js/export.js","videocut-app/js/history-ui.js","videocut-app/js/kf.js","videocut-app/js/layer.js","videocut-app/js/lut.js","videocut-app/js/main.js","videocut-app/js/media.js","videocut-app/js/menu.js","videocut-app/js/ops.js","videocut-app/js/panels.js","videocut-app/js/phone.js","videocut-app/js/player.js","videocut-app/js/preview.js","videocut-app/js/projfile.js","videocut-app/js/proxy.js","videocut-app/js/pwa.js","videocut-app/js/render.js","videocut-app/js/reverse.js","videocut-app/js/scopes.js","videocut-app/js/screenrec.js","videocut-app/js/silences.js","videocut-app/js/srt.js","videocut-app/js/stab.js","videocut-app/js/state.js","videocut-app/js/stretch.js","videocut-app/js/timeline.js","videocut-app/js/ui.js","videocut-app/js/viewctl.js","videocut-app/js/voice.js","videocut-app/theme.js","videocut-app/vendor/ffmpeg/classes.js","videocut-app/vendor/ffmpeg/const.js","videocut-app/vendor/ffmpeg/errors.js","videocut-app/vendor/ffmpeg/index.js","videocut-app/vendor/ffmpeg/types.js","videocut-app/vendor/ffmpeg/utils.js","videocut-app/vendor/ffmpeg/worker.js","videocut-app/vendor/mediabunny.min.mjs"];
/* /precache */
const CORE = 'vc-core-' + VERSION, RUNTIME = 'vc-runtime-v1', SHARE = 'vc-share';
const ROOT = self.registration.scope;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE);
    // по одному, щоб один недоступний файл не зірвав усе встановлення; обов'язкові — оболонка й модулі
    await Promise.all(PRECACHE.map(async u => { const r = await fetch(new Request(u, { cache: 'reload' })); if (!r.ok) throw new Error(u + ' ' + r.status); await c.put(u === './' ? ROOT : new URL(u, ROOT).href, r); }));
    // перше встановлення вмикаємо одразу, а оновлення чекає, поки користувач погодиться
    if (!self.registration.active) self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('vc-core-') && k !== CORE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); else if (e.data?.type === 'VERSION') e.source?.postMessage({ type: 'VERSION', version: VERSION }); });

// файли зі «Поділитися» (Android): складаємо в окремий кеш і відкриваємо застосунок, який їх забере
async function shareTarget(req) {
  try {
    const fd = await req.formData(), files = fd.getAll('media').filter(f => typeof f === 'object' && f.size >= 0 && 'name' in f);
    const c = await caches.open(SHARE);
    for (const k of await c.keys()) await c.delete(k);
    await Promise.all(files.map((f, i) => c.put(new URL('__share/' + i, ROOT).href, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'media' + i) } }))));
    return Response.redirect(new URL('./?share=' + files.length, ROOT).href, 303);
  } catch { return Response.redirect(ROOT, 303); }
}

async function fromCache(req, ignoreSearch) { return (await caches.open(CORE)).match(req, { ignoreSearch }); }

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) { e.respondWith(shareTarget(req)); return; }
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (url.origin === location.origin) {
    // перехід по сторінці: оболонка з кешу (миттєво й без мережі), оновлення чекає у фоні
    if (req.mode === 'navigate') { e.respondWith((async () => (await fromCache(ROOT, true)) || fetch(req))()); return; }
    e.respondWith((async () => {
      const hit = await fromCache(req, false);
      if (hit) return hit;
      // чого немає у списку (наприклад, нові шрифти): мережа з доповненням кешу, а без мережі — що є
      const rc = await caches.open(RUNTIME), old = await rc.match(req);
      const net = fetch(req).then(r => { if (r.ok) rc.put(req, r.clone()); return r; }).catch(() => old);
      return old || net;
    })());
    return;
  }
  // моделі розпізнавання мовлення й бібліотеки з CDN: один раз завантажили, далі працює без мережі
  if (/^(cdn\.jsdelivr\.net|huggingface\.co|[a-z0-9.-]+\.huggingface\.co|[a-z0-9.-]+\.hf\.co)$/.test(url.hostname)) {
    e.respondWith((async () => {
      const rc = await caches.open(RUNTIME), hit = await rc.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok && r.type !== 'opaque') rc.put(req, r.clone()).catch(() => {});
      return r;
    })());
  }
});
