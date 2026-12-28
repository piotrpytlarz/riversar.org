import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { assets, files } from "../scripts/publication.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const dist = name => read("dist/" + name);
const keys = (value, names) => assert.deepEqual(Object.keys(value).sort(), names.split(" ").sort());
const data = {};
for (const name of ["history", "operations"]) {
  const script = dist("assets/data/" + name + ".js").trim().split("\n");
  assert.equal(script.shift(), "window.RSAR=window.RSAR||{};RSAR.data=RSAR.data||{};");
  for (const assignment of script) {
    const [, key, json] = assignment.match(/^RSAR\.data\.(\w+)=(.*);$/);
    assert.ok(!Object.hasOwn(data, key));
    data[key] = JSON.parse(json);
  }
}

test("dane operacyjne zawierają tylko mosty, osie i przegrody", () => {
  keys(data, "model rivers backtest nowyTest");
  keys(data.model, "operational_bridges multiriver_explorer");
  keys(data.rivers, "wisla");
  keys(data.rivers.wisla, "centerline");
  const bridges = data.model.operational_bridges;
  assert.equal(new Set(bridges.map(b => b.id)).size, 16);
  assert.equal(new Set(bridges.map(b => b.river)).size, 7);
  for (const b of bridges) {
    keys({ mouth_km: null, ...b }, "id name river km lat lon imgw_id imgw_temp_id arch w_m q_ref h_ref u_crit weir_dx weir_name osm_s0_km imgw_station imgw_temp_station km_downstream_sign mouth_km");
    assert.ok(Object.values(b).every(v => v == null || typeof v !== "object"));
    assert.ok(b.lat > 48 && b.lat < 56 && b.lon > 13 && b.lon < 25);
  }
  for (const r of Object.values(data.model.multiriver_explorer)) {
    keys(r,"centerline weirs");
    for (const w of r.weirs) keys(w,"s lat lon tp nm");
  }
  for (const r of [...Object.values(data.model.multiriver_explorer), data.rivers.wisla]) {
    assert.ok(r.centerline.length > 1);
    for (const p of r.centerline) assert.ok(p.length === 3 && p.every(Number.isFinite));
  }
});

const first = data.backtest.wynik, second = data.nowyTest.wynik;
const groups = [
  ["I", "2.0", first.sprawa_otwarta],
  ["II", "2.0", second.sprawa_otwarta["2.0"]],
  ["II", "2.1", second.sprawa_otwarta["2.1"]],
];
test("wyniki zbiorcze zachowują mianowniki i kryteria obu testów", () => {
  keys(data.backtest, "wynik proba");
  keys(data.nowyTest, "wynik proba");
  keys(first, "n n_rzek kryteria przedzialy_95 model roznice odniesienia sprawa_otwarta");
  keys(second, "n n_rzek pytanie_glowne czas_znany porownanie_2_1_z_2_0 sprawa_otwarta");
  assert.equal(first.n, 109);
  assert.equal(first.sprawa_otwarta[1].n, 77);
  assert.equal(first.sprawa_otwarta[1].model.do_q50_proc, 38.2);
  assert.equal(first.kryteria.czas_znany.K2_lepszy_niz_brak_modelu.spelnione, false);
  assert.equal(second.n, 148);
  assert.equal(second.pytanie_glowne.n, 106);
  assert.equal(second.pytanie_glowne.n_rzek, 70);
  assert.equal(second.pytanie_glowne.wersja_na_strone, "2.0");
  assert.equal(second.sprawa_otwarta["2.0"][1].n, second.pytanie_glowne.n);
  assert.equal(second.sprawa_otwarta["2.1"][1].n, second.pytanie_glowne.n);
});

for (const [phase, version, rows] of groups) {
  test("Agregaty CSV i JS • etap " + phase + ", model " + version, () => {
    const csv = dist("downloads/walidacja-historyczna.csv").trim().split("\n");
    assert.equal(csv.shift(), "etap,wersja,horyzont_doby,n,n_rzek,do_q50_proc,do_q75_proc,do_q90_proc");
    const subset = csv.map(l => l.split(",")).filter(([p,v]) => p === phase && v === version);
    assert.equal(csv.length, groups.reduce((s,[,,g]) => s + Object.keys(g).length, 0));
    assert.deepEqual(subset.map(a => a[2]).sort(), Object.keys(rows).sort());
    let last = Infinity;
    for (const [,,time,...values] of subset.sort((a,b) => Number(a[2])-Number(b[2]))) {
      const row = rows[time];
      assert.equal(Number(time), row.t_od_doby);
      assert.ok(row.n >= 10 && row.n <= last);
      last = row.n;
      const scores = [50,75,90].map(q => row.model["do_q" + q + "_proc"]);
      assert.deepEqual(values.map(Number), [row.n,row.n_rzek,...scores]);
      assert.ok(0 <= scores[0] && scores[0] <= scores[1] && scores[1] <= scores[2] && scores[2] <= 100);
    }
  });
}

test("żadnych identyfikatorów, lokalizacji i pojedynczych obserwacji w warstwie statystyk", () => {
  const visit = obj => {
    if (!obj || typeof obj !== "object") return;
    for (const [key, val] of Object.entries(obj)) {
      assert.doesNotMatch(key, /^(id|lat|lon|entry|rec|period|note|url|sprawy|cases|coordinates|data_wejscia|obs_dx|pit_decyle|spraw_na_dnie_punktacji_log)$/i);
      if (typeof val === "string") assert.doesNotMatch(val, /https?:|@|\b(?:PL|X|G|P|H|E)\d{2,3}\b/i);
      visit(val);
    }
  };
  visit(first);
  visit(second);
  visit(JSON.parse(dist("assets/data/validation.json")));
  for (const file of files) {
    if (file.startsWith("dist/downloads/wisla-pulapki-")) continue;
    assert.doesNotMatch(file, /\.(bin|zip|gz|gpx|geojson|xlsx?|pdf)$|^dist\/sprawa\//i);
  }
});

test("warstwa teledetekcji Wisły (Sentinel-2, 210 scen) zawiera wyłącznie geometrię koryta i hydrologię", () => {
  const script = dist("assets/data/wisla-sentinel2.js").trim().split("\n");
  assert.equal(script.shift(), "window.RSAR=window.RSAR||{};RSAR.data=RSAR.data||{};");
  const [, key, json] = script[0].match(/^RSAR\.data\.(\w+)=(.*);$/);
  assert.equal(key, "wislaSentinel2");
  const w = JSON.parse(json);
  keys(w, "korytarz liczba_scen_s2 liczba_przelotow_34udd zakres_dat wodowskaz_zero_m_npm fala_referencyjna_2023 powierzchnie_ha podsumowanie_pulapek os_wisly profil_500m pulapki");
  assert.equal(w.liczba_scen_s2, 210);
  assert.equal(w.pulapki.length, 93);
  assert.equal(w.pulapki.filter(p => p.nigdy_nierozmyta).length, 24);
  for (const p of w.pulapki) {
    assert.match(p.id_pulapki, /^PW-\d{3}$/);
    assert.ok(p.szer_geogr > 52.2 && p.szer_geogr < 52.5 && p.dlug_geogr > 20.5 && p.dlug_geogr < 21.1);
  }
});

test("wszystkie strony korzystają z lokalnych plików i tego samego skryptu motywu", () => {
  for (const name of ["index.html","mapy/index.html","wisla/index.html","404.html"]) {
    const html = dist(name);
    assert.doesNotMatch(html.replaceAll('href="/downloads/wisla-pulapki-sar.gpx"', ''), /\/sprawa\/|\.gpx["?]|src="https?:|\son\w+=/i);
    for (const [,src] of html.matchAll(/(?:src|href)="(\/[^"]*)"/g)) {
      const path = src.slice(1).split(/[?#]/)[0];
      assert.ok(assets.includes(!path || path.endsWith("/") ? path + "index.html" : path), src);
    }
    const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), m => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [,code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      const hash = createHash("sha256").update(code).digest("base64");
      assert.ok(read("src/index.ts").includes("sha256-" + hash));
    }
  }
  assert.match(dist("mapy/index.html"), /id="atlasComparison"/);
  assert.match(dist("mapy/index.html"), /id="atlasBase"/);
  assert.doesNotMatch(dist("assets/atlas.js"), /L\.marker|\.bin|<circle/);
});

function worker() {
  const handlers = {}, removed = [], stored = [];
  const cache = { addAll: async items => stored.push(...items) };
  const ctx = {
    Request: class { constructor(url) { this.url = url; } }, URL,
    self: {location:{origin:"https://example.test"}, clients: {claim:async()=>{}}, skipWaiting:async()=>{},
      addEventListener:(key,handler)=>{handlers[key]=handler;} },
    caches: {open:async()=>cache, keys:async()=>["river-sar-app-v24","river-sar-app-v27","river-sar-app-v28","river-sar-tiles-v1","river-sar-app-v29","other"],
      delete:async k=>removed.push(k)}
  };
  vm.runInNewContext(dist("sw.js"),ctx);
  return {handlers,removed,stored};
}
test("instalacja offline obejmuje wszystkie strony i wyłącznie ich zasoby", async () => {
  const {handlers,stored} = worker();
  await new Promise((ok,fail) => handlers.install({waitUntil:p=>p.then(ok,fail)}));
  const saved = new Set(stored.map(s=>s.url));
  for (const html of ["index.html","mapy/index.html","wisla/index.html"]) {
    for (const [,url] of dist(html).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
      if (!url.endsWith(".txt")) assert.ok(saved.has(url),url);
    }
  }
  for (const path of ["/","/mapy/","/wisla/","/downloads/walidacja-historyczna.csv","/downloads/wisla-pulapki-sar.gpx"]) assert.ok(saved.has(path));
  for (const path of saved) assert.doesNotMatch(path,/\/api\/|\/sprawa\/|\/data\/(?!operations\.js|history\.js|validation\.json|wisla-sentinel2\.js)/);
});
test("aktualizacja usuwa pamięć wycofanych materiałów i nie odczytuje jej jako zapasowej", async () => {
  const {handlers,removed} = worker();
  await new Promise((ok,fail) => handlers.activate({waitUntil:p=>p.then(ok,fail)}));
  assert.deepEqual(removed.sort(),["river-sar-app-v24","river-sar-app-v27","river-sar-app-v28","river-sar-tiles-v1"]);
  for (const p of ["/sprawa/dawna/","/downloads/archive.csv","/assets/data/model.js?v=27","/api/imgw-hydro","/mapy/?x=1"]) {
    handlers.fetch({request:{method:"GET",url:"https://example.test"+p},respondWith:()=>assert.fail("Niedozwolony fallback")});
  }
});
test("wersje robocze i domena techniczna są wyłączone w konfiguracji", () => {
  const config = read("wrangler.jsonc");
  for (const flag of ["preview_urls","workers_dev"]) assert.ok(config.includes('"' + flag + '": false'));
});
