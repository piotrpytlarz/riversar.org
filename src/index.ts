const DOWNLOAD_META: Record<string, { contentType: string; filename: string }> = {
  "/downloads/walidacja-historyczna.csv": {
    contentType: "text/csv; charset=utf-8",
    filename: "walidacja-historyczna.csv",
  },
  "/downloads/wisla-pulapki-2023-2026.csv": {
    contentType: "text/csv; charset=utf-8",
    filename: "wisla-pulapki-2023-2026.csv",
  },
  "/downloads/wisla-pulapki-2023-2026.geojson": {
    contentType: "application/geo+json; charset=utf-8",
    filename: "wisla-pulapki-2023-2026.geojson",
  },
  "/downloads/wisla-pulapki-sar.gpx": {
    contentType: "application/gpx+xml; charset=utf-8",
    filename: "wisla-pulapki-sar.gpx",
  },
};

// Wspólny skrypt motywu obu stron. Test sprawdza jego skrót.
const INLINE_SCRIPT_HASHES = [
  "'sha256-2GKUAs6ZW6crEzt1RlH7QzCae+fCuMoKJwis7chQypo='",
];

const CSP = [
  "default-src 'self'",
  `script-src 'self' ${INLINE_SCRIPT_HASHES.join(" ")}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

function applyPrivacyAndSecurityHeaders(headers: Headers): void {
  headers.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  headers.set("Strict-Transport-Security", "max-age=31536000");
  headers.set("Content-Security-Policy", CSP);
}

const HOUR_MS = 3_600_000;
// Odczyt starszy niż próg nie jest „bieżącym pomiarem”: strona dostaje wartość null i datę odczytu.
// Ten sam próg podaje tekst strony („nie starszy niż 48 godzin”) i stosuje go model-page.js
// (z zapasem 3 godzin na niepewność strefy czasowej); zgodność tekstu pilnuje tests/site-data.test.mjs.
const MAX_AGE_H = 48;
// Zjawiska lodowe IMGW zgłasza rzadziej niż stan wody, stąd dłuższy próg.
const MAX_ICE_AGE_H = 24 * 30;
// IMGW podaje czas bez strefy; nie potwierdzono, czy to czas polski, czy UTC. Liczymy go jak UTC:
// błąd nie przekracza 2 godzin, co przy progu 48 godzin nie ma znaczenia. Data wyraźnie z przyszłości to błąd danych.
const MAX_FUTURE_H = 3;

type ImgwRow = Record<string, string | null | undefined>;

function ageHours(stamp: string | null | undefined, now: number): number | null {
  if (!stamp) return null;
  const t = Date.parse(String(stamp).trim().replace(" ", "T") + "Z");
  return Number.isFinite(t) ? (now - t) / HOUR_MS : null;
}

function isFresh(stamp: string | null | undefined, now: number, maxHours: number): boolean {
  const age = ageHours(stamp, now);
  return age !== null && age <= maxHours && age >= -MAX_FUTURE_H;
}

function freshNumber(value: string | null | undefined, stamp: string | null | undefined, now: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (!isFresh(stamp, now, MAX_AGE_H)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hasValue(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && value !== "";
}

function jsonResponse(payload: unknown, status: number, cacheControl: string): Response {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": cacheControl });
  applyPrivacyAndSecurityHeaders(headers);
  return new Response(JSON.stringify(payload), { status, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);

      if (url.pathname === "/mapy" || url.pathname === "/mapy.html") {
        const headers = new Headers({ Location: "/mapy/" });
        applyPrivacyAndSecurityHeaders(headers);
        return new Response(null, { status: 308, headers });
      }
      if (url.pathname === "/wisla" || url.pathname === "/wisla.html") {
        const headers = new Headers({ Location: "/wisla/" });
        applyPrivacyAndSecurityHeaders(headers);
        return new Response(null, { status: 308, headers });
      }
      if (url.pathname.startsWith("/sprawa/") ||
          (url.pathname.startsWith("/downloads/") && !Object.hasOwn(DOWNLOAD_META, url.pathname)) ||
          /^\/assets\/(data\/)?(case-|model\.js|backtest\.js|nowy-test\.js|river-wisla\.js)/i.test(url.pathname)) {
        const headers = new Headers({ "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" });
        applyPrivacyAndSecurityHeaders(headers);
        return new Response("Materiał wycofany. Wyniki zbiorcze są dostępne pod /mapy/.", {status: 410, headers});
      }
      if (url.pathname === "/api/health") {
        return jsonResponse({ status: "ok", service: "river-sar", model_version: "2.0", updated: "2026-12-28" }, 200, "no-store");
      }

      if (url.pathname === "/api/imgw-hydro") {
        // Zmiana kształtu odpowiedzi wymaga nowego klucza, żeby stara odpowiedź z pamięci nie trafiła do strony.
        const cacheKey = new Request("https://river-sar.internal/cache/imgw-hydro-v15", {
          method: "GET",
        });
        const cache = caches.default;
        const cached = await cache.match(cacheKey);
        if (cached) {
          const hitHeaders = new Headers(cached.headers);
          applyPrivacyAndSecurityHeaders(hitHeaders);
          hitHeaders.set("X-Cache-Status", "HIT");
          return new Response(cached.body, { status: 200, headers: hitHeaders });
        }

        try {
          const upstream = await fetch("https://danepubliczne.imgw.pl/api/data/hydro/", {
            headers: {
              Accept: "application/json",
              "User-Agent": "River-SAR (kalkulator hydrologiczny)",
            },
            signal: AbortSignal.timeout(7000),
          });
          if (!upstream.ok) {
            throw new Error(`IMGW HTTP ${upstream.status}`);
          }
          const rawList = (await upstream.json()) as unknown;
          if (!Array.isArray(rawList)) {
            throw new Error("IMGW: odpowiedź nie jest listą stacji");
          }
          const now = Date.now();
          // Umowa ze stroną (dist/assets/model-page.js): pola id, stacja, rzeka, stan_cm, stan_data, temp_c,
          // temp_data, przeplyw_m3s, przeplyw_data, lod, lod_data. Wartość jest null, gdy odczytu nie ma albo
          // jest starszy niż próg; data zostaje, żeby strona mogła napisać, z kiedy był ostatni odczyt.
          // Stacja zostaje na liście także wtedy, gdy ma tylko temperaturę (część miejsc bierze temperaturę
          // z innej stacji niż stan wody), więc strona musi obsłużyć stan_cm równy null.
          const stations = (rawList as ImgwRow[])
            .filter((s) => s && s.id_stacji && (hasValue(s.stan_wody) || hasValue(s.temperatura_wody) || hasValue(s.przeplyw)))
            .map((s) => ({
              id: String(s.id_stacji),
              stacja: s.stacja || "",
              rzeka: s.rzeka || "",
              woj: s.wojewodztwo || "",
              lat: s.lat ? Number(s.lat) : null,
              lon: s.lon ? Number(s.lon) : null,
              km: s.kilometr_biegu_rzeki ? Number(s.kilometr_biegu_rzeki) : null,
              stan_cm: freshNumber(s.stan_wody, s.stan_wody_data_pomiaru, now),
              stan_data: s.stan_wody_data_pomiaru || null,
              temp_c: freshNumber(s.temperatura_wody, s.temperatura_wody_data_pomiaru, now),
              temp_data: s.temperatura_wody_data_pomiaru || null,
              przeplyw_m3s: freshNumber(s.przeplyw, s.przeplyw_data, now),
              przeplyw_data: s.przeplyw_data || null,
              // kod zjawiska lodowego IMGW; 0 = brak. Model nie obejmuje rzeki pod lodem.
              lod:
                s.zjawisko_lodowe && s.zjawisko_lodowe !== "0" && isFresh(s.zjawisko_lodowe_data_pomiaru, now, MAX_ICE_AGE_H)
                  ? String(s.zjawisko_lodowe)
                  : null,
              lod_data: s.zjawisko_lodowe_data_pomiaru || null,
              ostrzegawczy_cm: s.stan_ostrzegawczy ? Number(s.stan_ostrzegawczy) : null,
              alarmowy_cm: s.stan_alarmowy ? Number(s.stan_alarmowy) : null,
            }));
          // Lista bez ani jednego bieżącego odczytu to awaria źródła, nie „poprawna pusta odpowiedź”.
          if (!stations.some((s) => s.stan_cm !== null || s.temp_c !== null || s.przeplyw_m3s !== null)) {
            throw new Error("IMGW: brak bieżących odczytów");
          }

          const body = JSON.stringify({
            status: "ok",
            source: "IMGW-PIB danepubliczne.imgw.pl/api/data/hydro/",
            fetched_at: new Date(now).toISOString(),
            max_age_h: MAX_AGE_H,
            count: stations.length,
            stations,
          });
          const headers = new Headers({
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=600",
            "X-Cache-Status": "MISS",
          });
          applyPrivacyAndSecurityHeaders(headers);
          const toCache = new Response(body, { status: 200, headers });
          ctx.waitUntil(cache.put(cacheKey, toCache.clone()));
          return toCache;
        } catch (apiErr) {
          // Szczegóły błędu zostają w dzienniku Workera; przeglądarka dostaje stały komunikat.
          console.warn(JSON.stringify({ level: "warn", message: apiErr instanceof Error ? apiErr.message : "IMGW error" }));
          return jsonResponse(
            { status: "degraded", error: "IMGW-PIB nie odpowiada albo zwrócił niepełne dane", stations: [] },
            200,
            "no-store"
          );
        }
      }

      if (url.pathname.startsWith("/api/")) {
        return jsonResponse({ status: "not_found", error: "Nie ma takiego adresu" }, 404, "no-store");
      }

      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      applyPrivacyAndSecurityHeaders(headers);

      // Zasób danych nigdy nie może zwracać zastępczego HTML.
      const looksLikeFile = /\.[a-z0-9]{2,12}$/i.test(url.pathname) && !url.pathname.endsWith(".html");
      const gotHtml = (assetResponse.headers.get("Content-Type") || "").startsWith("text/html");
      if (assetResponse.ok && gotHtml && looksLikeFile) {
        headers.set("Content-Type", "text/plain; charset=utf-8");
        headers.set("Cache-Control", "no-store");
        headers.delete("ETag");
        return new Response("Nie ma takiego pliku. Aktualne pliki do pobrania są na stronie serwisu.", { status: 404, headers });
      }

      const dl = DOWNLOAD_META[url.pathname];
      if (dl && assetResponse.ok) {
        headers.set("Content-Type", dl.contentType);
        headers.set("Content-Disposition", `attachment; filename="${dl.filename}"`);
        headers.set("Cache-Control", "public, max-age=3600");
      } else if (url.pathname === "/sw.js" && assetResponse.ok) {
        headers.set("Content-Type", "application/javascript; charset=utf-8");
        headers.set("Cache-Control", "no-cache, must-revalidate");
        headers.set("Service-Worker-Allowed", "/");
      } else if (url.pathname === "/manifest.webmanifest" && assetResponse.ok) {
        headers.set("Content-Type", "application/manifest+json; charset=utf-8");
      }
      if (assetResponse.status === 404) {
        headers.set("Cache-Control", "no-store");
      }

      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "error",
          message: err instanceof Error ? err.message : "Unhandled Worker error",
        })
      );
      const headers = new Headers({ "Content-Type": "text/plain; charset=utf-8" });
      applyPrivacyAndSecurityHeaders(headers);
      return new Response("Wystąpił błąd serwera podczas ładowania strony.", {
        status: 500,
        headers,
      });
    }
  },
} satisfies ExportedHandler<Env>;
