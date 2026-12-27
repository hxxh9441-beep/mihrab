// عامل الخدمة (Service Worker) لمحراب — ثلاثة أهداف:
//  ١) التطبيق يفتح بلا إنترنت: ملفّات الواجهة (JS/CSS) والخطوط والأيقونات وبيانات المصحف تُحفظ محلّيًّا.
//  ٢) التحديثات تصل: index.html يُجلب من الشبكة أوّلاً (والمخزَّن احتياطٌ فقط عند انقطاعها)،
//     فأيّ نشرٍ جديدٍ يظهر من أوّل فتحٍ متّصل — لا يعلق المستخدم على نسخةٍ قديمةٍ للأبد.
//  ٣) لا يُخزَّن ردٌّ فاشلٌ أبداً (404/500/انقطاع) — وإلّا بقيت آيةٌ أو صفحةٌ معطوبةً دائماً.

const SHELL_CACHE = 'mihrab-shell-v8';   // index.html + assets/ + manifest + الخطوط + الأيقونات + بيانات المصحف
const PAGES_CACHE = 'mihrab-pages-v1';   // صفحات SVG — تُخزَّن عند أوّل عرضٍ لكلّ صفحة
const AUDIO_CACHE = 'mihrab-audio-v2';   // v1 القديم قد يحوي ردوداً فاشلةً مخزّنة — يُحذف بالتفعيل
const KNOWN_CACHES = [SHELL_CACHE, PAGES_CACHE, AUDIO_CACHE];

// المشروع قد يُستضاف على مسارٍ فرعيٍّ (مثل github.io/mihrab/) — كلّ المسارات نسبةً إلى نطاق العامل.
const SCOPE = new URL('./', self.location).pathname;
const INDEX_URL = SCOPE + 'index.html';
const CORE_ASSETS = [
  'manifest.json',
  'data/mushaf-pages.json',
  'fonts/noto-naskh-arabic-arabic.woff2',
  'fonts/noto-naskh-arabic-latin.woff2',
  'fonts/noto-sans-arabic-arabic.woff2',
  'fonts/noto-sans-arabic-latin.woff2',
  'fonts/amiri-quran-arabic.woff2',
  'fonts/amiri-quran-latin.woff2',
  'fonts/kfgqpc-uthmanic-hafs.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-64.png',
].map((p) => SCOPE + p);
const NAV_TIMEOUT_MS = 4000;

/** يستخرج ملفّات /assets/ المُشار إليها في index.html (أسماؤها تتغيّر مع كلّ بناء). */
function assetUrlsFromHtml(html) {
  const urls = new Set();
  const re = /(?:src|href)=["']([^"']*\/assets\/[^"']+)["']/g;
  let m;
  while ((m = re.exec(html))) urls.add(new URL(m[1], self.registration.scope).pathname);
  return [...urls];
}

/** التخزين اختياريّ: امتلاء المساحة لا يُفشل عرض ملفٍّ وصل فعلاً من الشبكة. */
async function tryPut(cache, key, res) {
  try {
    await cache.put(key, res);
  } catch {
    /* لا مساحة */
  }
}

/** يخزّن ملفّات النسخة ثمّ index.html (بهذا الترتيب: انقطاعٌ في المنتصف يُبقي النسخة السابقة تعمل)، ويحذف ملفّات /assets/ القديمة التي لم يعد يُشار إليها. */
async function cacheShell(html) {
  const cache = await caches.open(SHELL_CACHE);
  const assets = assetUrlsFromHtml(html);
  await Promise.all(
    assets.map(async (url) => {
      if (await cache.match(url)) return;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await cache.put(url, res);
    })
  );
  await cache.put(INDEX_URL, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  const keep = new Set(assets);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith(SCOPE + 'assets/') && !keep.has(path)) await cache.delete(req);
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        CORE_ASSETS.map(async (url) => {
          const res = await fetch(url, { cache: 'no-cache' });
          if (res.ok) await cache.put(url, res);
        })
      );
      const res = await fetch(INDEX_URL, { cache: 'no-cache' });
      if (res.ok) await cacheShell(await res.text());
    })().catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (!KNOWN_CACHES.includes(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

/** الشبكة أوّلاً (بمهلة) لصفحة التطبيق، والنسخة المخزّنة عند الانقطاع فقط. */
async function handleNavigation(request) {
  try {
    const res = await Promise.race([
      fetch(request, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NAV_TIMEOUT_MS)),
    ]);
    if (res.ok) {
      const html = await res.clone().text();
      cacheShell(html).catch(() => {});
      return res;
    }
    throw new Error(`HTTP ${res.status}`);
  } catch {
    const cached = await caches.match(INDEX_URL);
    if (cached) return cached;
    return fetch(request);
  }
}

/** المخزَّن أوّلاً، وإلّا الشبكة — ولا يُخزَّن إلّا ردٌّ ناجحٌ (200). */
async function cacheFirst(request, cacheName, fetchOptions) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  const res = await fetch(fetchOptions ? request.url : request, fetchOptions);
  if (res.ok && res.status === 200) await tryPut(cache, request.url, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    e.respondWith(handleNavigation(request));
    return;
  }

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith(SCOPE + 'assets/') || CORE_ASSETS.includes(url.pathname)) {
      e.respondWith(cacheFirst(request, SHELL_CACHE));
    } else if (url.pathname.startsWith(SCOPE + 'mushaf-svg/') || url.pathname.startsWith(SCOPE + 'data/tafsir/')) {
      e.respondWith(cacheFirst(request, PAGES_CACHE));
    }
    return;
  }

  // الصوت: نجلبه بوضع CORS صراحةً (everyayah يدعمه) حتى نرى حالة الردّ الحقيقيّة —
  // الردّ «المعتم» (opaque) لا تُعرف حالته فقد يكون خطأً يُخزَّن للأبد.
  // طلبات Range (عناصر <audio>) تُترك للمتصفّح: الردّ المخزَّن كاملاً (200) على طلب Range يُفشل التشغيل
  // في بعض المتصفّحات (Safari خصوصاً). المشغّل المتسلسل يجلب بـfetch عاديّ فيبقى مخزَّناً.
  if (request.headers.has('range')) return;
  if (url.hostname.endsWith('everyayah.com')) {
    e.respondWith(cacheFirst(request, AUDIO_CACHE, { mode: 'cors', credentials: 'omit' }));
  }
});
