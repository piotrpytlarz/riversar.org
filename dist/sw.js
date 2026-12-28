// River-SAR • wydanie zbiorcze. Zasoby nowego pakietu są zapisywane jako całość.
const ASSET_VER = "29";
const APP_CACHE = "river-sar-app-v" + ASSET_VER;
const v = file => "/assets/" + file + "?v=" + ASSET_VER;
const PUBLIC_ROUTES = [
  "/", "/mapy/", "/wisla/", "/manifest.webmanifest",
  "/downloads/walidacja-historyczna.csv",
  "/downloads/wisla-pulapki-2023-2026.csv",
  "/downloads/wisla-pulapki-2023-2026.geojson",
  "/downloads/wisla-pulapki-sar.gpx",
  v("base.css"), v("rsar-core.js"), v("rsar-engine.js"), v("model-page.js"),
  v("data/operations.js"), v("data/history.js"), v("data/validation.json"), v("data/wisla-sentinel2.js"),
  v("validation.js"), v("validation-map.css"), v("validation-map.js"), v("validation-geography.js"),
  v("atlas.js"), v("atlas.css"),
  v("wisla.js"), v("wisla.css"),
  v("maps/wisla-pulapki-20230529-0603.png"),
  v("maps/wisla-batymetria-prog-cm.png"),
  v("maps/wisla-czestosc-zalania-210.png"),
  "/assets/vendor/source-sans-3-latin-wght-normal.woff2",
  "/assets/vendor/source-sans-3-latin-ext-wght-normal.woff2"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await cache.addAll(PUBLIC_ROUTES.map(path => new Request(path, {cache: "reload"})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    // Starsze wydania zapisywały dokumenty i wyniki jednostkowe.
    // Nie zostawiamy żadnej kopii zapasowej poprzedniej wersji.
    await Promise.all((await caches.keys()).filter(key =>
      key !== APP_CACHE && /^river-sar-(app|tiles)-/.test(key)
    ).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const route = url.pathname + url.search;
  // Żądania spoza listy, także do IMGW i wycofanych materiałów, nigdy nie trafiają do pamięci.
  if (!PUBLIC_ROUTES.includes(route)) return;
  event.respondWith((async () => {
    const cache = await caches.open(APP_CACHE);
    const saved = await cache.match(route, {ignoreVary: true});
    if (saved && url.search === "?v=" + ASSET_VER) return saved;
    try {
      const response = await fetch(request);
      if (response.status < 500 || !saved) return response;
    } catch { /* Bez dostępu do sieci korzystamy wyłącznie z bieżącego wydania. */ }
    return saved || new Response("Brak sieci i zapisanej kopii.", {status: 503});
  })());
});
