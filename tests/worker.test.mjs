// Testy Workera (src/index.ts) na atrapach: bez sieci, bez wranglera i bez instalowania pakietów.
// Node wczytuje plik .ts bezpośrednio (usuwa adnotacje typów); wymaga to Node 22.18 lub nowszego.
// W starszym Node testy są pomijane z wyraźnym komunikatem, a przed wdrożeniem (RSAR_PREDEPLOY=1) kończą się błędem.
// Uruchomienie: node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NO_TS = !process.features.typescript && "ta wersja Node nie wczytuje plików .ts: testy Workera NIE zostały wykonane";
// Przed wdrożeniem (predeploy ustawia RSAR_PREDEPLOY=1) brak warunków do testu jest błędem, a nie pominięciem.
if (NO_TS && process.env.RSAR_PREDEPLOY) throw new Error(NO_TS);

const HOUR = 3600e3;
// IMGW podaje czas w postaci „2026-12-24 10:00:00”
const stamp = (hoursAgo) => new Date(Date.now() - hoursAgo * HOUR).toISOString().slice(0, 19).replace("T", " ");
const imgwRow = (over = {}) => {
  // Jeden znacznik czasu na cały wiersz: cztery osobne wywołania stamp(1) mogły trafić na przełom sekundy.
  const t = stamp(1);
  return {
    id_stacji: "152210170", stacja: "Warszawa-Bulwary", rzeka: "Wisła", wojewodztwo: "mazowieckie", lon: "21.0208", lat: "52.2472",
    kilometr_biegu_rzeki: "513", stan_alarmowy: "650", stan_ostrzegawczy: "600",
    stan_wody: "157", stan_wody_data_pomiaru: t,
    temperatura_wody: "4.2", temperatura_wody_data_pomiaru: t,
    przeplyw: "300", przeplyw_data: t,
    zjawisko_lodowe: "0", zjawisko_lodowe_data_pomiaru: t,
    ...over,
  };
};

/** Uruchamia Worker z atrapami pamięci podręcznej, sieci i zasobów statycznych. */
async function harness() {
  const { default: worker } = await import(pathToFileURL(path.join(ROOT, "src/index.ts")).href);
  const store = new Map();
  const saved = { caches: globalThis.caches, fetch: globalThis.fetch, warn: console.warn };
  globalThis.caches = {
    default: {
      async match(req) { const r = store.get(req.url); return r ? r.clone() : undefined; },
      async put(req, res) { store.set(req.url, res); },
    },
  };
  console.warn = () => {}; // Worker zapisuje błąd IMGW w dzienniku; w wyniku testów to szum
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  let upstreamCalls = 0;
  const api = {
    store,
    get upstreamCalls() { return upstreamCalls; },
    /** Żądanie do Workera; upstream udaje IMGW, assets udaje zasoby statyczne. */
    async call(pathname, { upstream, assets } = {}) {
      globalThis.fetch = async (...args) => { upstreamCalls++; return upstream(...args); };
      const env = { ASSETS: { fetch: assets || (async () => new Response("<!DOCTYPE html><title>404</title>", { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } })) } };
      const res = await worker.fetch(new Request("https://example.test" + pathname), env, ctx);
      await Promise.all(pending.splice(0));
      return res;
    },
    async imgw(list, status = 200) {
      store.clear();
      const res = await api.call("/api/imgw-hydro", { upstream: async () => new Response(typeof list === "string" ? list : JSON.stringify(list), { status }) });
      return { res, body: await res.json() };
    },
    restore() { globalThis.caches = saved.caches; globalThis.fetch = saved.fetch; console.warn = saved.warn; },
  };
  return api;
}

test("Worker /api/imgw-hydro: pola zgodne z umową ze stroną, świeży odczyt przechodzi", { skip: NO_TS }, async () => {
  const h = await harness();
  try {
    const { res, body } = await h.imgw([imgwRow({ zjawisko_lodowe: "3" })]);
    assert.equal(res.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.count, 1);
    const st = body.stations[0];
    // umowa: id, stacja, rzeka, stan_cm, stan_data, temp_c, temp_data, przeplyw_m3s, przeplyw_data, lod, lod_data
    for (const f of ["id", "stacja", "rzeka", "stan_cm", "stan_data", "temp_c", "temp_data", "przeplyw_m3s", "przeplyw_data", "lod", "lod_data"]) {
      assert.ok(f in st, `brak pola „${f}” w odpowiedzi`);
    }
    assert.deepEqual([st.id, st.stacja, st.rzeka, st.stan_cm, st.temp_c, st.przeplyw_m3s, st.lod], ["152210170", "Warszawa-Bulwary", "Wisła", 157, 4.2, 300, "3"]);
    assert.equal(st.stan_data, st.temp_data);
    assert.match(st.przeplyw_data, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    assert.match(res.headers.get("Cache-Control"), /max-age=600/);
    assert.equal(h.store.size, 1, "poprawna odpowiedź powinna trafić do pamięci podręcznej");
    // strona nie może czytać pola, którego Worker nie zwraca
    const page = fs.readFileSync(path.join(ROOT, "dist/assets/model-page.js"), "utf8");
    const a = page.indexOf("function applyHydro"), b = page.indexOf("function readInputs");
    assert.ok(a > 0 && b > a, "nie znaleziono applyHydro() w model-page.js");
    const used = new Set([...page.slice(a, b).matchAll(/\bstT?\.([a-z_0-9]+)/g)].map((m) => m[1]));
    assert.ok(used.size >= 6, "nie znaleziono pól czytanych przez applyHydro()");
    for (const f of used) assert.ok(f in st, `strona czyta pole „${f}”, którego Worker nie zwraca`);
    // drugie żądanie: z pamięci, bez pytania IMGW
    const calls = h.upstreamCalls;
    const again = await h.call("/api/imgw-hydro", { upstream: async () => { throw new Error("nie powinno być żądania"); } });
    assert.equal(again.headers.get("X-Cache-Status"), "HIT");
    assert.equal(h.upstreamCalls, calls);
    assert.equal((await again.json()).stations[0].stan_cm, 157);
  } finally { h.restore(); }
});

test("Worker /api/imgw-hydro: odczyt starszy niż 48 godzin wraca jako null z datą", { skip: NO_TS }, async () => {
  const h = await harness();
  try {
    const old = stamp(24 * 30 * 13); // ponad rok
    const { body } = await h.imgw([
      imgwRow(), // stacja z bieżącymi odczytami, żeby odpowiedź nie była „degraded”
      imgwRow({ id_stacji: "150190340", stacja: "Kraków - Bielany", przeplyw: "235", przeplyw_data: old }),
      imgwRow({ id_stacji: "150210170", stacja: "Sandomierz", temperatura_wody: "17.8", temperatura_wody_data_pomiaru: old }),
      imgwRow({ id_stacji: "153180090", stacja: "Toruń", zjawisko_lodowe: "3", zjawisko_lodowe_data_pomiaru: stamp(24 * 200) }),
      imgwRow({ id_stacji: "152200030", stacja: "Wyszogród", stan_wody: "120", stan_wody_data_pomiaru: stamp(49) }),
      imgwRow({ id_stacji: "999", stacja: "Bez daty", stan_wody: "100", stan_wody_data_pomiaru: null }),
      imgwRow({ id_stacji: "998", stacja: "Z przyszłości", stan_wody: "100", stan_wody_data_pomiaru: stamp(-48) }),
      imgwRow({ id_stacji: "997", stacja: "Lód sprzed tygodnia", zjawisko_lodowe: "2", zjawisko_lodowe_data_pomiaru: stamp(24 * 7) }),
      imgwRow({ id_stacji: "996", stacja: "Granica", stan_wody: "90", stan_wody_data_pomiaru: stamp(47) }),
    ]);
    const by = Object.fromEntries(body.stations.map((s) => [s.id, s]));
    assert.equal(by["150190340"].przeplyw_m3s, null, "przepływ sprzed roku nie jest bieżącym pomiarem");
    assert.equal(by["150190340"].przeplyw_data, old, "data starego odczytu zostaje");
    assert.equal(by["150190340"].stan_cm, 157, "świeży stan z tej samej stacji przechodzi");
    assert.equal(by["150210170"].temp_c, null);
    assert.equal(by["150210170"].temp_data, old);
    assert.equal(by["153180090"].lod, null, "zjawisko lodowe sprzed 200 dni");
    assert.ok(by["153180090"].lod_data);
    assert.equal(by["152200030"].stan_cm, null, "stan sprzed 49 godzin");
    assert.equal(by["152200030"].temp_c, 4.2, "stacja ze starym stanem, ale świeżą temperaturą zostaje na liście");
    assert.equal(by["999"].stan_cm, null, "odczyt bez daty");
    assert.equal(by["998"].stan_cm, null, "odczyt z datą z przyszłości");
    assert.equal(by["997"].lod, "2", "zjawisko lodowe sprzed tygodnia jest aktualne (próg 30 dób)");
    assert.equal(by["996"].stan_cm, 90, "odczyt sprzed 47 godzin przechodzi");
  } finally { h.restore(); }
});

test("Worker /api/imgw-hydro: awaria IMGW, pusta lista i zły kształt dają „degraded” bez zapamiętania i bez szczegółów błędu", { skip: NO_TS }, async () => {
  const h = await harness();
  try {
    const cases = {
      "HTTP 500": () => h.imgw("x", 500),
      "pusta lista": () => h.imgw([]),
      "obiekt zamiast listy": () => h.imgw({ error: "x" }),
      "nie JSON": () => h.imgw("<html>"),
      "same stare odczyty": () => h.imgw([imgwRow({ stan_wody_data_pomiaru: stamp(500), temperatura_wody_data_pomiaru: stamp(500), przeplyw_data: stamp(500) })]),
      "wyjątek sieci": async () => { h.store.clear(); const res = await h.call("/api/imgw-hydro", { upstream: async () => { throw new TypeError("fetch failed: secret-host"); } }); return { res, body: await res.json() }; },
    };
    for (const [name, run] of Object.entries(cases)) {
      const { res, body } = await run();
      assert.equal(res.status, 200, name);
      assert.equal(body.status, "degraded", name);
      assert.deepEqual(body.stations, [], name);
      assert.equal(res.headers.get("Cache-Control"), "no-store", name);
      assert.equal(h.store.size, 0, `${name}: odpowiedź awaryjna trafiła do pamięci podręcznej`);
      assert.equal(body.error, "IMGW-PIB nie odpowiada albo zwrócił niepełne dane", `${name}: komunikat błędu`);
      assert.ok(!/filter is not a function|secret-host|HTTP 500|Unexpected/.test(JSON.stringify(body)), `${name}: wewnętrzny komunikat błędu w odpowiedzi`);
    }
  } finally { h.restore(); }
});

test("Worker: nagłówki ochronne na każdej odpowiedzi, /api/health bez nazwiska i bez odwołanych twierdzeń", { skip: NO_TS }, async () => {
  const h = await harness();
  try {
    const page = async () => new Response("<!DOCTYPE html>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    const responses = {
      health: await h.call("/api/health"),
      strona: await h.call("/", { assets: page }),
      brak: await h.call("/nie-ma-takiej-strony/"),
      imgw: (await h.imgw([imgwRow()])).res,
    };
    for (const [name, res] of Object.entries(responses)) {
      assert.match(res.headers.get("X-Robots-Tag") || "", /noindex/, name);
      assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff", name);
      assert.equal(res.headers.get("Referrer-Policy"), "no-referrer", name);
      assert.match(res.headers.get("Strict-Transport-Security") || "", /max-age=\d{7,}/, name);
      const csp = res.headers.get("Content-Security-Policy") || "";
      assert.match(csp, /default-src 'self'/, name);
      assert.match(csp, /object-src 'none'/, name);
      assert.match(csp, /connect-src 'self';/);
    }
    const health = await (await h.call("/api/health")).json();
    assert.equal(health.status, "ok");
    assert.ok(!/leakage|7of7|firewall/i.test(JSON.stringify(health)), "/api/health: nazwisko albo odwołane twierdzenia");
  } finally { h.restore(); }
});

test("Worker: brak pliku to 404, a nie strona HTML pod nazwą pliku", { skip: NO_TS }, async () => {
  const h = await harness();
  try {
    const notFound = async () => new Response("<!DOCTYPE html><title>Nie ma takiej strony</title>", { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
    const spa = async () => new Response("<!DOCTYPE html><title>strona główna</title>", { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
    const csv = async () => new Response("etap,wersja", { status: 200, headers: { "Content-Type": "application/octet-stream" } });
    // tryb „404-page”: zasoby same zwracają 404; nagłówki pobierania nie mogą się pojawić
    let res = await h.call("/downloads/walidacja-historyczna.csv", { assets: notFound });
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("Content-Disposition"), null);
    assert.match(res.headers.get("Content-Type"), /text\/html/);
    // gdyby wrócił tryb, w którym nieznany adres dostaje stronę główną ze statusem 200
    for (const p of ["/downloads/walidacja-historyczna.csv", "/assets/sim-data.js"]) {
      res = await h.call(p, { assets: spa });
      assert.equal(res.status, 404, p);
      assert.match(res.headers.get("Content-Type"), /text\/plain/, p);
      assert.equal(res.headers.get("Content-Disposition"), null, p);
    }
    // zwykła strona i istniejący plik przechodzą bez zmian
    res = await h.call("/mapy/", { assets: spa });
    assert.equal(res.status, 200);
    res = await h.call("/downloads/walidacja-historyczna.csv", { assets: csv });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "text/csv; charset=utf-8");
    assert.equal(res.headers.get("Content-Disposition"), 'attachment; filename="walidacja-historyczna.csv"');
    // nieznany adres /api/* nie trafia do zasobów statycznych
    let assetsCalled = false;
    res = await h.call("/api/nie-ma", { assets: async () => { assetsCalled = true; return spa(); } });
    assert.equal(res.status, 404);
    assert.match(res.headers.get("Content-Type"), /application\/json/);
    assert.equal(assetsCalled, false);
    // service worker: bez pamięci podręcznej przeglądarki
    res = await h.call("/sw.js", { assets: async () => new Response("//", { status: 200, headers: { "Content-Type": "text/javascript" } }) });
    assert.match(res.headers.get("Cache-Control"), /no-cache/);
  } finally { h.restore(); }
});

test("Worker: wycofane trasy mają status 410 bez odczytu z ASSETS, a atlas ma jeden adres", { skip:NO_TS }, async () => {
  const h = await harness();
  try {
    for (const path of ["/sprawa/archiwum/", "/assets/data/backtest.js?v=27", "/assets/data/model.js", "/assets/case-demo.js", "/downloads/archiwum.csv"]) {
      const res = await h.call(path, {assets:async()=>assert.fail("Użyto wycofanego zasobu")});
      assert.equal(res.status,410);
      assert.equal(res.headers.get("Cache-Control"),"no-store");
    }
    for (const path of ["/mapy","/mapy.html"]) {
      const res = await h.call(path);
      assert.equal(res.status,308);
      assert.equal(res.headers.get("Location"),"/mapy/");
    }
    for (const path of ["/wisla","/wisla.html"]) {
      const res = await h.call(path);
      assert.equal(res.status,308);
      assert.equal(res.headers.get("Location"),"/wisla/");
    }
  } finally { h.restore(); }
});
