// Testy silnika ogólnego River-SAR 2.0 (dist/assets/rsar-engine.js). Uruchomienie: node --test tests/*.test.mjs
// Wartości wzorcowe (tests/engine-wzorzec.json) liczy wzorcowa implementacja w Pythonie:
//   python3 model-pipeline/rsar2/eksportuj.py
// Na końcu pliku: umowy kalkulatora (dist/assets/model-page.js) z warstwą wspólną i z Workerem.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const local = process.env.RSAR_LOCAL === "1";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const engine = require(path.join(ROOT, "dist/assets/rsar-engine.js"));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));

function loadData(file) {
  const src = fs.readFileSync(path.join(ROOT, "dist/assets/data", file), "utf8");
  const win = {};
  new Function("window", src.replace("window.RSAR=window.RSAR||{};", "var RSAR=window.RSAR=window.RSAR||{};"))(win);
  return win.RSAR.data;
}

const wzorzec = readJson("tests/engine-wzorzec.json");
const parametry = local && readJson("model-pipeline/rsar2/parametry.json");
const toBarriers = (list) => list.map(([dKm, type]) => ({ dKm, type }));
const TIMES = [0.02, 0.25, 1, 2, 4, 10, 30, 120, 480];
const TEMPS = [0.3, 4, 12, 19.2, 26];
const FLOWS = [3, 65, 300, 683, 6000];
const QKEYS = ["q05", "q10", "q25", "med", "q75", "q90", "q95"];

test("silnik strony liczy to samo co wzorcowa implementacja w Pythonie", () => {
  assert.equal(wzorzec.wersja, engine.ENGINE_VERSION, "wzorzec zapisano inną wersją modelu; uruchom model-pipeline/rsar2/eksportuj.py");
  assert.ok(wzorzec.przypadki.length >= 400);
  assert.ok(wzorzec.przypadki.filter((c) => c.t_doby === null && c.t_od > 0).length >= 150, "wzorzec ma obejmować tryb „sprawa otwarta”");
  for (const [u, v] of wzorzec.norm_cdf) {
    assert.ok(Math.abs(engine.normCdf(u) - v) <= 1e-14 + 1e-7 * v, `dystrybuanta normalna w ${u}`);
  }
  for (const c of wzorzec.przypadki) {
    const d = engine.distribution({ tDays: c.t_doby, notFoundDays: c.t_od === null ? undefined : c.t_od, twC: c.tw_c, qM3s: c.q_m3s, timeSlackDays: c.zapas_czasu, barriers: toBarriers(c.przegrody) });
    const label = `t=${c.t_doby} bez odnalezienia=${c.t_od} Tw=${c.tw_c} Q=${c.q_m3s} przegród=${c.przegrody.length} zapas=${c.zapas_czasu}`;
    wzorzec.x_km.forEach((x, i) => assert.ok(Math.abs(d.cdf(x) - c.cdf[i]) < 1e-12, `${label}: dystrybuanta w ${x} km`));
    wzorzec.poziomy.forEach((q, i) => assert.ok(Math.abs(d.quantile(q) - c.kwantyle[i]) <= 1e-9 * c.kwantyle[i], `${label}: kwantyl ${q}`));
    assert.ok(Math.abs(d.wideShare - c.udzial_szerokiego) < 1e-6, `${label}: udział rozkładu szerokiego`);
  }
});

if (local) test("parametry w silniku są kopią pliku parametrów (jedno źródło liczb)", () => {
  for (const k of ["wersja", "data_strojenia", "stale", "parametry", "czas", "niepewnosc_95"]) {
    assert.deepEqual(engine.PARAMS[k], parametry[k], `blok PARAMETRY w silniku różni się od parametry.json w polu ${k}; uruchom eksportuj.py`);
  }
  assert.equal(engine.PARAMS.strojenie.n_spraw, parametry.strojenie.n_spraw);
  assert.deepEqual(engine.PARAMS.strojenie.zakres, parametry.strojenie.zakres);
  assert.equal(engine.ENGINE_VERSION, parametry.wersja);
});

test("dystrybuanta rośnie od 0 do 1, a kwantyle są uporządkowane", () => {
  for (const t of [null, ...TIMES]) for (const tw of TEMPS) for (const q of FLOWS) {
    const f = engine.forecast({ tDays: t, twC: tw, qM3s: q, barriers: [{ dKm: 2.5, type: "jaz" }, { dKm: 30, type: "zapora" }] });
    let prev = 0;
    for (let lx = Math.log(0.001); lx <= Math.log(5000); lx += 0.05) {
      const v = f.cdf(Math.exp(lx));
      assert.ok(v >= prev - 1e-12 && v >= 0 && v <= 1 + 1e-12, `t=${t} Tw=${tw} Q=${q}: dystrybuanta w ${Math.exp(lx)}`);
      prev = v;
    }
    assert.ok(prev > 0.999, `t=${t} Tw=${tw} Q=${q}: dystrybuanta nie dochodzi do 1`);
    QKEYS.reduce((a, k) => { assert.ok(f.q[k] >= a && f.q[k] > 0, `t=${t} Tw=${tw} Q=${q}: ${k}`); return f.q[k]; }, 0);
  }
});

test("dłuższy czas nie skraca żadnej granicy pasma", () => {
  const hours = [1, 3, 6, 12, 24, 48, 72, 120, 240, 336, 720, 2160, 8760];
  for (const tw of TEMPS) for (const q of FLOWS) for (const barriers of [[], [{ dKm: 3.5, type: "jaz" }], [{ dKm: 45, type: "zapora" }]]) {
    let prev = null;
    for (const h of hours) {
      const f = engine.forecast({ tDays: h / 24, twC: tw, qM3s: q, barriers });
      if (prev) for (const k of QKEYS) assert.ok(f.q[k] >= prev[k] * (1 - 1e-9), `Tw=${tw} Q=${q}: ${k} maleje między horyzontami (${prev[k]} -> ${f.q[k]} po ${h} h)`);
      prev = f.q;
    }
  }
});

test("wynik zmienia się w sposób ciągły: drobna zmiana przepływu, temperatury albo czasu daje drobną zmianę pasma", () => {
  // Model nie ma progów skokowych. Najszybciej zmienia się przy przełączniku (suma stopniodób bliska θ),
  // dlatego siatka czasu jest tu zagęszczona wokół niego.
  const P = engine.PARAMS.parametry;
  for (const tw of TEMPS) {
    const tSwitch = engine.switchDays(tw);
    for (const t of [...TIMES, 0.7 * tSwitch, 0.9 * tSwitch, tSwitch, 1.1 * tSwitch, 1.4 * tSwitch]) for (const q of FLOWS) {
      const base = engine.forecast({ tDays: t, twC: tw, qM3s: q }).q;
      const near = [
        engine.forecast({ tDays: t, twC: tw, qM3s: q * 1.0005 }).q,
        engine.forecast({ tDays: t, twC: tw + 0.005, qM3s: q }).q,
        engine.forecast({ tDays: t * 1.0005, twC: tw, qM3s: q }).q
      ];
      for (const n of near) for (const k of QKEYS) {
        assert.ok(Math.abs(n[k] - base[k]) <= 0.02 * base[k] + 1e-9, `t=${t} Tw=${tw} Q=${q}: ${k} skacze z ${base[k]} na ${n[k]}`);
      }
    }
  }
  assert.ok(P.s > 0.05, "przełącznik węższy niż 0,05 w skali logarytmicznej byłby w praktyce skokiem");
});

test("większa rzeka: dalsza górna granica, a część miejscowa bez zmian", () => {
  let prevTop = 0;
  for (const q of FLOWS) {
    const top = engine.upperLimitKm(q);
    assert.ok(top > prevTop, "górna granica rozkładu szerokiego nie rośnie z przepływem");
    prevTop = top;
  }
  const small = engine.forecast({ tDays: 30, twC: 15, qM3s: 65 }), big = engine.forecast({ tDays: 30, twC: 15, qM3s: 6000 });
  assert.ok(big.q.q95 > small.q.q95 && big.q.med > small.q.med);
  // po godzinie przy zimnej wodzie liczy się prawie tylko część miejscowa, taka sama na każdej rzece
  const a = engine.forecast({ tDays: 1 / 24, twC: 4, qM3s: 65 }), b = engine.forecast({ tDays: 1 / 24, twC: 4, qM3s: 6000 });
  assert.ok(Math.abs(a.q.med - b.q.med) < 0.02, `mediana po godzinie: ${a.q.med} i ${b.q.med}`);
});

test("udział rozkładu szerokiego rośnie z sumą stopniodób i przechodzi przez środek przy θ", () => {
  const P = engine.PARAMS.parametry;
  assert.ok(Math.abs(engine.wideShare(P.theta / 10, 10) - (P.w0 + P.w1) / 2) < 1e-9, "w połowie przełącznika udział ma być średnią w0 i w1");
  assert.ok(Math.abs(engine.switchDays(10) - P.theta / 10) < 1e-12);
  assert.ok(engine.wideShare(0.05, 5) < P.w0 + 0.01 && engine.wideShare(60, 20) > P.w1 - 0.01);
  // woda zimniejsza niż 1 °C liczy się jak 1 °C
  assert.equal(engine.wideShare(5, 0.2), engine.wideShare(5, 1));
});

test("przegrody: zatrzymana część zostaje w miejscu przegrody, a rachunek prawdopodobieństw się zamyka", () => {
  const barriers = [{ dKm: 0.6, type: "jaz" }, { dKm: 12, type: "zapora" }, { dKm: 40, type: "jaz", name: "próg" }];
  const C = engine.PARAMS.stale;
  for (const t of [null, 0.5, 10, 120]) {
    const f = engine.distribution({ tDays: t, twC: 14, qM3s: 300, barriers });
    assert.deepEqual(f.barriers.map((b) => b.r), [C.r_jaz, C.r_zapora, C.r_jaz]);
    for (const b of f.barriers) {
      const jump = f.cdf(b.dKm) - f.cdf(b.dKm * (1 - 1e-12));
      assert.ok(Math.abs(jump - b.pStop) < 1e-9, `t=${t}: skok dystrybuanty w ${b.dKm} km to ${jump}, a pStop ${b.pStop}`);
      assert.ok(b.pStop <= b.pReach + 1e-15 && b.pReach <= 1);
    }
    // część zatrzymana na przegrodach + część, która żadnej nie spotkała albo wszystkie minęła = 1
    const last = f.barriers[f.barriers.length - 1];
    const stopped = f.barriers.reduce((a, b) => a + b.pStop, 0);
    const beyond = last.pReach * (1 - last.r);
    const before = f.cdf(0.6 * (1 - 1e-12)) + (f.cdf(12 * (1 - 1e-12)) - f.cdf(0.6)) + (f.cdf(40 * (1 - 1e-12)) - f.cdf(12));
    assert.ok(Math.abs(stopped + beyond + before - 1) < 1e-9, `t=${t}: suma ${stopped + beyond + before}`);
    // przegroda nie zmienia niczego powyżej siebie
    assert.ok(Math.abs(f.cdf(0.3) - f.cdfFree(0.3)) < 1e-15);
  }
  const full = engine.forecast({ tDays: 30, twC: 18, qM3s: 600, barriers: [{ dKm: 7, type: "zapora", r: 1 }] });
  assert.equal(full.cdf(7), 1);
  assert.ok(full.q.q95 <= 7 * (1 + 1e-9), `przegroda zatrzymująca wszystko: q95 = ${full.q.q95}`);
});

test("ograniczenie fizyczne: nic nie leży dalej, niż dopłynie woda", () => {
  const C = engine.PARAMS.stale;
  for (const h of [0.5, 2, 6, 24]) {
    const f = engine.forecast({ tDays: h / 24, twC: 20, qM3s: 3000 });
    const xMax = 86.4 * C.u_max_ms * (h / 24);
    assert.ok(Math.abs(f.xMaxKm - xMax) < 1e-12);
    assert.equal(f.cdf(xMax), 1);
    assert.ok(f.q.q95 <= xMax);
    const slack = engine.forecast({ tDays: h / 24, twC: 20, qM3s: 3000, timeSlackDays: 1 });
    assert.ok(Math.abs(slack.xMaxKm - 86.4 * C.u_max_ms * (h / 24 + 1)) < 1e-9, "zapas czasu przesuwa ograniczenie");
    assert.ok(slack.q.q95 >= f.q.q95);
  }
});

test("czas nieznany: średni udział rozkładu szerokiego zgadza się ze wzorem zamkniętym", () => {
  const P = engine.PARAMS.parametry, T = engine.PARAMS.czas, C = engine.PARAMS.stale;
  for (const tw of [0.5, 1, 4, 8, 12, 16, 20, 24, 28]) {
    const mu = T.a0 + T.a1 * (tw - 12) + Math.log(Math.max(tw, C.tw_min_c));
    const exact = P.w0 + (Math.max(P.w1, P.w0) - P.w0) * engine.normCdf((mu - Math.log(P.theta)) / Math.sqrt(P.s * P.s + T.sT * T.sT));
    const d = engine.distribution({ tDays: null, twC: tw, qM3s: 300 });
    assert.ok(Math.abs(d.wideShare - exact) < 1e-6, `Tw=${tw}: ${d.wideShare} wobec ${exact}`);
    assert.equal(d.timeKnown, false);
    assert.equal(d.xMaxKm, null);
  }
});

// ---- Sprawa otwarta: minęło t dób, ciała nie odnaleziono (pytanie kalkulatora „gdzie szukać”) ----

test("sprawa otwarta: średnia po czasach dłuższych niż podany zgadza się z całką liczoną niezależnie", () => {
  // Całka niezależna od silnika: gęsty wzór trapezów po z (20 001 punktów), w każdym punkcie rozkład przy znanym czasie.
  const T = engine.PARAMS.czas;
  const exact = (xs, tw, q, tFrom, slack) => {
    const mu = T.a0 + T.a1 * (tw - 12), zLo = (Math.log(tFrom) - mu) / T.sT, n = 20000, zHi = Math.max(6, zLo + 2) + 6;
    const num = xs.map(() => 0);
    let den = 0;
    for (let i = 0; i <= n; i++) {
      const z = zLo + ((zHi - zLo) * i) / n;
      const w = Math.exp(-0.5 * (z * z - zLo * zLo)) * (i === 0 || i === n ? 0.5 : 1);
      const d = engine.distribution({ tDays: Math.exp(mu + T.sT * z), twC: tw, qM3s: q, timeSlackDays: slack });
      xs.forEach((x, k) => { num[k] += w * d.cdf(x); });
      den += w;
    }
    return num.map((v) => v / den);
  };
  const xs = [0.1, 0.33, 1, 5, 35, 200];
  let worst = 0;
  // warunki obejmują przypadek najtrudniejszy dla wzoru trapezów: dolna granica całki w samym przełączniku (1 doba przy 19,2 °C)
  for (const [tFrom, tw, q, slack] of [[0.25, 12, 300, 0], [1, 19.2, 300, 1], [1, 4, 65, 1], [3, 12, 683, 0], [7, 0.3, 6000, 1], [30, 26, 3, 0], [400, 12, 300, 1]]) {
    const d = engine.distribution({ tDays: null, notFoundDays: tFrom, twC: tw, qM3s: q, timeSlackDays: slack });
    exact(xs, tw, q, tFrom, slack).forEach((v, k) => {
      worst = Math.max(worst, Math.abs(d.cdf(xs[k]) - v));
      assert.ok(Math.abs(d.cdf(xs[k]) - v) < 2e-4, `bez odnalezienia ${tFrom} d, Tw=${tw}, Q=${q}, x=${xs[k]}: ${d.cdf(xs[k])} wobec ${v}`);
    });
  }
  assert.ok(worst > 0);
});

test("sprawa otwarta: przy czasie zero to rachunek „czas nieznany”, a im dłużej bez odnalezienia, tym dalej sięga rozkład", () => {
  const W1 = Math.max(engine.PARAMS.parametry.w1, engine.PARAMS.parametry.w0);
  for (const tw of TEMPS) {
    for (const q of [3, 300, 6000]) {
      const base = engine.forecast({ tDays: null, twC: tw, qM3s: q });
      assert.deepEqual(engine.forecast({ tDays: null, notFoundDays: 0, twC: tw, qM3s: q }).q, base.q);
      const tiny = engine.forecast({ tDays: null, notFoundDays: 1e-6, twC: tw, qM3s: q });
      for (const x of [0.1, 1, 10, 100]) assert.ok(Math.abs(tiny.cdf(x) - base.cdf(x)) < 2e-5, `Tw=${tw} Q=${q} x=${x}: czas bliski zeru`);
      let prev = base;
      for (const t of [0.25, 0.5, 1, 2, 3, 5, 7, 14, 30, 60, 400]) {
        const f = engine.forecast({ tDays: null, notFoundDays: t, twC: tw, qM3s: q });
        assert.equal(f.timeKnown, false);
        assert.equal(f.input.notFoundDays, t);
        assert.equal(f.degreeDays, null);
        assert.ok(f.wideShare >= prev.wideShare - 1e-6, `Tw=${tw} Q=${q} t=${t}: udział rozkładu szerokiego maleje`);
        for (const k of QKEYS) assert.ok(f.q[k] >= prev.q[k] * (1 - 1e-4), `Tw=${tw} Q=${q} t=${t}: ${k} maleje (${prev.q[k]} -> ${f.q[k]})`);
        prev = f;
      }
      // po bardzo długim czasie zostaje sam rozkład szeroki
      assert.ok(Math.abs(engine.distribution({ tDays: null, notFoundDays: 3000, twC: tw, qM3s: q }).wideShare - W1) < 1e-3);
    }
  }
});

test("„gdzie szukać” to inne pytanie niż „odnaleziono po t dobach”: przed przełącznikiem sprawa otwarta sięga dalej", () => {
  // 6 godzin w wodzie o 15 °C: ciała odnalezione tak szybko leżały przy miejscu wejścia,
  // ale ciało, którego po 6 godzinach nie odnaleziono, odnajdzie się zwykle później i dalej.
  const found = engine.forecast({ tDays: 0.25, twC: 15, qM3s: 300 });
  const open = engine.forecast({ tDays: null, notFoundDays: 0.25, twC: 15, qM3s: 300 });
  assert.ok(found.wideShare < 0.2 && open.wideShare > 0.6, `${found.wideShare} i ${open.wideShare}`);
  assert.ok(open.q.med > found.q.med && open.q.q90 > found.q.q90);
  // po przełączniku oba pytania dają niemal to samo
  const foundLate = engine.forecast({ tDays: 30, twC: 15, qM3s: 300 }), openLate = engine.forecast({ tDays: null, notFoundDays: 30, twC: 15, qM3s: 300 });
  for (const k of QKEYS) assert.ok(Math.abs(openLate.q[k] / foundLate.q[k] - 1) < 0.02, `${k}: ${openLate.q[k]} wobec ${foundLate.q[k]}`);
});

test("sprawa otwarta: czas odnalezienia i czas bez odnalezienia wykluczają się", () => {
  assert.throws(() => engine.forecast({ tDays: 3, notFoundDays: 2, twC: 12, qM3s: 100 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: null, notFoundDays: -1, twC: 12, qM3s: 100 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: null, notFoundDays: NaN, twC: 12, qM3s: 100 }), RangeError);
  assert.equal(engine.forecast({ tDays: 3, twC: 12, qM3s: 100 }).input.notFoundDays, null);
});

test("tryb wsteczny: bez przegród odbicie rozkładu w dół rzeki, z przegrodą mniej wejść powyżej niej", () => {
  for (const t of [null, 2, 30]) {
    const fwd = engine.forecast({ tDays: t, twC: 12, qM3s: 500 });
    const bwd = engine.backward({ tDays: t, twC: 12, qM3s: 500 });
    for (const k of QKEYS) assert.ok(Math.abs(fwd.q[k] - bwd.q[k]) <= 1e-9 * fwd.q[k], `t=${t}: ${k}`);
    const withDam = engine.backward({ tDays: t, twC: 12, qM3s: 500, barriersUp: [{ dKm: 4, type: "zapora" }] });
    assert.ok(withDam.barriers[0].pBeyond < 1 - bwd.cdf(4), "zapora powyżej znaleziska ma zmniejszać udział wejść powyżej niej");
    assert.ok(withDam.q.q95 <= bwd.q.q95);
    // początek rzeki: wejście nie może leżeć powyżej
    const capped = engine.backward({ tDays: t, twC: 12, qM3s: 500, maxUpKm: 6 });
    assert.ok(capped.q.q95 <= 6 && Math.abs(capped.cdf(6) - 1) < 1e-12);
    assert.ok(Math.abs(capped.beyondTop - (1 - fwd.cdf(6))) < 1e-12);
  }
});

test("kształt rozkładu do rysowania: odległości uporządkowane, zgodne z kwantylami", () => {
  const f = engine.forecast({ tDays: 10, twC: 19.2, qM3s: 683, barriers: [{ dKm: 158.9, type: "zapora" }] });
  const s = engine.sampleGrid(f, 400);
  assert.equal(s.length, 400);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] >= s[i - 1]);
  assert.ok(Math.abs(s[199] - f.quantile(199.5 / 400)) < 1e-12);
});

test("te same dane dają ten sam wynik, a błędne dane są odrzucane", () => {
  const a = engine.forecast({ tDays: 10, twC: 12, qM3s: 600 }).q, b = engine.forecast({ tDays: 10, twC: 12, qM3s: 600 }).q;
  assert.deepEqual(a, b);
  assert.throws(() => engine.forecast({ tDays: 10, twC: 12, qM3s: 0 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: 10, twC: NaN, qM3s: 100 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: -1, twC: 12, qM3s: 100 }), RangeError);
});

test("silnik ogólny nie zawiera stałych jednej sprawy ani jednej rzeki", () => {
  const src = fs.readFileSync(path.join(ROOT, "dist/assets/rsar-engine.js"), "utf8");
  for (const word of ["Gdański", "Gdanski", "Wisł", "Wisla", "WISLA", "Łomianki", "MagSafe", "515.6", "515,6", "document.", "window.L", "Math.random"]) {
    assert.ok(!src.includes(word), `silnik zawiera "${word}"`);
  }
});

test("pliki danych: warstwa modelu nie zawiera kluczy sprawy", () => {
  const model = loadData("operations.js").model;
  for (const k of ["cells", "zones_summary", "scenarios", "buried_lenses", "survey_blocks_4m", "imgw_2023_series"]) {
    assert.ok(!(k in model), `model.js zawiera klucz sprawy: ${k}`);
  }
  assert.equal(model.operational_bridges.length, 16);
  for (const river of Object.values(model.multiriver_explorer)) assert.deepEqual(Object.keys(river).sort(), ["centerline", "weirs"]);
});

// ---- Umowy kalkulatora z innymi plikami (w pierwszej rundzie poprawek rozeszły się dwie) ----

test("kalkulator podaje wykresowi napisy końca osi zawsze razem z odległością do końca", () => {
  const page = fs.readFileSync(path.join(ROOT, "dist/assets/model-page.js"), "utf8");
  const core = fs.readFileSync(path.join(ROOT, "dist/assets/rsar-core.js"), "utf8");
  const calls = page.split("ui.drawCorridor(host, {").slice(1).map((c) => c.slice(0, c.indexOf("});")));
  assert.equal(calls.length, 2, "oczekiwane dwa wywołania ui.drawCorridor: w dół rzeki i w górę rzeki");
  for (const c of calls) {
    for (const opt of ["riverEndDx:", "riverEndLabel:", "riverEndBeyond:"]) assert.ok(c.includes(opt), `wywołanie ui.drawCorridor bez opcji ${opt}`);
  }
  // „km 0” wolno napisać tylko na rzece kilometrowanej od góry; na pozostałych granicą jest początek osi w danych
  assert.match(page, /riverEndLabel: room === null \? undefined : \(topIsKm0 \? "km 0" : "początek osi w danych"\)/);
  assert.match(page, /const topIsKm0 = kmSignOf\(site\) === 1;/);
  for (const opt of ["opts.riverEndLabel", "opts.riverEndBeyond"]) assert.ok(core.includes(opt), `rsar-core.js nie czyta ${opt}`);
});

test("świeżość odczytu IMGW: strona stosuje próg Workera z zapasem na strefę czasową", () => {
  const page = fs.readFileSync(path.join(ROOT, "dist/assets/model-page.js"), "utf8");
  const worker = fs.readFileSync(path.join(ROOT, "src/index.ts"), "utf8");
  const p = /const MAX_AGE_H = (\d+), ZONE_MARGIN_H = (\d+);/.exec(page);
  const w = /const MAX_AGE_H = (\d+);/.exec(worker);
  assert.ok(p && w, "nie znaleziono progów świeżości w model-page.js albo src/index.ts");
  assert.equal(p[1], w[1], "model-page.js i Worker mają różne progi świeżości odczytu");
  assert.ok(Number(p[2]) >= 2 && Number(p[2]) <= 6, "zapas na strefę czasową: co najmniej 2 godziny (czas polski wobec UTC), nie więcej niż kilka");
  assert.match(page, /\(MAX_AGE_H \+ ZONE_MARGIN_H\) \* 36e5/);
});
