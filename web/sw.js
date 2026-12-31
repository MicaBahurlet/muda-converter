const CACHE_PREFIX = "muda-web-";
const CACHE = `${CACHE_PREFIX}v6`;
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./fonts/ui/montserrat-latin.woff2",
  "./js/app.js",
  "./js/worker.js",
  "./js/converter.js",
  "./js/capabilities.js",
  "./js/formats.js",
  "./js/i18n.js",
  "./js/names.js",
  "./js/limits.js",
  "./js/errors.js",
  "./js/engines/text.js",
  "./js/engines/html.js",
  "./js/engines/rtf.js",
  "./js/engines/xml.js",
  "./js/engines/docx.js",
  "./js/engines/documents.js",
  "./js/engines/fonts.js",
  "./js/engines/heic.js",
  "./js/engines/images.js",
  "./js/engines/pdf.js",
  "./js/vendor/pdf-lib.js",
  "./js/vendor/fontkit.js",
  "./js/vendor/fflate.js",
  "./js/vendor/pako.js",
  "./js/vendor/utif.js",
  "./js/vendor/elheif/index.js",
  "./js/vendor/elheif/elheif-wasm.js",
  "./js/vendor/pdfjs/pdf.mjs",
  "./js/vendor/pdfjs/pdf.worker.mjs",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./fonts/DejaVuSans.ttf",
  "./fonts/DejaVuSans-Bold.ttf",
  "./fonts/DejaVuSans-Oblique.ttf",
  "./fonts/DejaVuSans-BoldOblique.ttf",
  "./fonts/NotoSansSymbols2-Regular.ttf",
  "./fonts/fallback/NotoEmoji.ttf",
  "./LICENSE",
  "./THIRD_PARTY.md",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && url.pathname.startsWith(new URL("./", self.registration.scope).pathname)) {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (request.mode === "navigate") return caches.match("./index.html");
      throw error;
    }
  })());
});
