// Testy silnika River-SAR 2.1 (dist/assets/rsar-engine-2.1.js). Uruchomienie: node --test tests/*.test.mjs
// Wartości wzorcowe (tests/engine-2.1-wzorzec.json) liczy wzorcowa implementacja w Pythonie:
//   python3 model-pipeline/rsar21/eksportuj21.py
// Różnice wobec 2.0: pochylenie κ rozkładu szerokiego i dwie grupy czasu odnalezienia (szybka i późniejsza).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const local = process.env.RSAR_LOCAL === "1";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SILNIK = path.join(ROOT, "dist/assets/rsar-engine-2.1.js");
const engine = require(SILNIK);
const starszy = require(path.join(ROOT, "dist/assets/rsar-engine.js"));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));

const wzorzec = readJson("tests/engine-2.1-wzorzec.json");
const parametry = local && readJson("model-pipeline/rsar21/parametry21.json");
const toBarriers = (list) => list.map(([dKm, type]) => ({ dKm, type }));
const TIMES = [0.02, 0.25, 1, 2, 4, 10, 30, 120, 480];
const TEMPS = [0.3, 4, 12, 19.2, 26];
const FLOWS = [3, 65, 300, 683, 6000];
const QKEYS = ["q05", "q10", "q25", "med", "q75", "q90", "q95"];

// Dwie grupy czasu odnalezienia liczone wprost z parametrów, niezależnie od kodu silnika.
function garby(tw) {
  const T = engine.PARAMS.czas, twEff = Math.max(tw, engine.PARAMS.stale.tw_min_c);
  const share = 1 / (1 + Math.exp(-(T.u0 + T.u1 * (tw - 12))));
  return { twEff, grupy: [{ w: share, m: T.m1, s: T.s1 }, { w: 1 - share, m: T.m2 + T.c2 * (tw - 12), s: T.s2 }] };
}

test("2.1: silnik strony liczy to samo co wzorcowa implementacja w Pythonie", () => {
  assert.equal(wzorzec.wersja, engine.ENGINE_VERSION, "wzorzec zapisano inną wersją modelu; uruchom model-pipeline/rsar21/eksportuj21.py");
  assert.ok(wzorzec.przypadki.length >= 400);
  assert.ok(wzorzec.przypadki.filter((c) => c.t_doby === null && c.t_od > 0).length >= 150, "wzorzec ma obejmować tryb „sprawa otwarta”");
  for (const c of wzorzec.przypadki) {
    const d = engine.distribution({ tDays: c.t_doby, notFoundDays: c.t_od === null ? undefined : c.t_od, twC: c.tw_c, qM3s: c.q_m3s, timeSlackDays: c.zapas_czasu, barriers: toBarriers(c.przegrody) });
    const label = `t=${c.t_doby} bez odnalezienia=${c.t_od} Tw=${c.tw_c} Q=${c.q_m3s} przegród=${c.przegrody.length} zapas=${c.zapas_czasu}`;
    wzorzec.x_km.forEach((x, i) => assert.ok(Math.abs(d.cdf(x) - c.cdf[i]) < 1e-12, `${label}: dystrybuanta w ${x} km`));
    wzorzec.poziomy.forEach((q, i) => assert.ok(Math.abs(d.quantile(q) - c.kwantyle[i]) <= 1e-9 * c.kwantyle[i], `${label}: kwantyl ${q}`));
    assert.ok(Math.abs(d.wideShare - c.udzial_szerokiego) < 1e-9, `${label}: udział rozkładu szerokiego`);
  }
});

if (local) test("2.1: parametry w silniku są kopią pliku parametrów (jedno źródło liczb)", () => {
  for (const k of ["wersja", "data_strojenia", "stale", "parametry", "czas", "niepewnosc_95"]) {
    assert.deepEqual(engine.PARAMS[k], parametry[k], `blok PARAMETRY w silniku różni się od parametry21.json w polu ${k}; uruchom eksportuj21.py`);
  }
  assert.equal(engine.PARAMS.strojenie.n_spraw, parametry.strojenie.n_spraw);
  assert.deepEqual(engine.PARAMS.strojenie.zakres, parametry.strojenie.zakres);
  assert.equal(engine.ENGINE_VERSION, parametry.wersja);
  assert.equal(engine.ENGINE_VERSION, "rsar-2.1");
});

if (local) test("2.1: model dopasowano wyłącznie na sprawach uczących", () => {
  const ids = parametry.strojenie.ids;
  assert.equal(ids.length, 112);
  assert.equal(parametry.strojenie.n_spraw, 112);
  assert.deepEqual(ids, readJson("model-pipeline/rsar2/parametry.json").strojenie.ids, "2.1 ma być dopasowana na tych samych sprawach co 2.0");
  // żaden jej identyfikator nie może wystąpić na liście spraw użytych do dopasowania
  const kontrolne = ids.filter((id) => /^G\d+$/.test(id) && Number(id.slice(1)) >= 91);
  assert.deepEqual(kontrolne, []);
});

test("2.1: dystrybuanta rośnie od 0 do 1, a kwantyle są uporządkowane", () => {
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

test("2.1: rozkład szeroki zgadza się z całką liczoną wprost z definicji (pochylenie κ, rozmycie τ)", () => {
  // Długi czas i duża suma stopniodób: udział rozkładu miejscowego spada do 1 − w1. Rozkład szeroki liczę tu
  // niezależnie: gęstość ln x na odcinku [ln a, ln b] proporcjonalna do exp(κ·ln x), rozmyta normalnie o τ.
  const P = engine.PARAMS.parametry;
  const phi = (z) => engine.normCdf(z);
  for (const q of [65, 570, 6000]) {
    const la = Math.log(P.a_km), lb = Math.log(engine.upperLimitKm(q)), n = 4000, h = (lb - la) / n;
    const wide = (x) => {
      let num = 0, den = 0;
      for (let i = 0; i <= n; i++) {
        const u = la + i * h, w = Math.exp(P.kappa * (u - la)) * (i === 0 || i === n ? 0.5 : 1);
        num += w * phi((Math.log(x) - u) / P.tau);
        den += w;
      }
      return num / den;
    };
    const d = engine.distribution({ tDays: 5000, twC: 20, qM3s: q });
    const w1 = Math.max(P.w1, P.w0);
    for (const x of [0.1, 0.5, 2, 8, 30, 90, 300]) {
      const exact = (1 - w1) * phi((Math.log(x) - P.muL) / P.sL) + w1 * wide(x);
      assert.ok(Math.abs(d.cdf(x) - exact) < 2e-6, `Q=${q} x=${x}: ${d.cdf(x)} wobec ${exact}`);
    }
  }
  assert.ok(P.kappa > 0, "κ > 0 przesuwa „połowę” dalej niż środek geometryczny granic");
});

test("2.1: dłuższy czas nie skraca żadnej granicy pasma", () => {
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

test("2.1: udział rozkładu szerokiego przechodzi przez środek przy θ i rośnie z sumą stopniodób", () => {
  const P = engine.PARAMS.parametry;
  assert.ok(Math.abs(engine.wideShare(P.theta / 10, 10) - (P.w0 + P.w1) / 2) < 1e-9);
  assert.ok(Math.abs(engine.switchDays(10) - P.theta / 10) < 1e-12);
  assert.ok(engine.wideShare(0.05, 5) < P.w0 + 0.01 && engine.wideShare(60, 20) > P.w1 - 0.01);
  assert.equal(engine.wideShare(5, 0.2), engine.wideShare(5, 1));
});

test("2.1: przegrody zatrzymują część w swoim miejscu, a rachunek prawdopodobieństw się zamyka", () => {
  const barriers = [{ dKm: 0.6, type: "jaz" }, { dKm: 12, type: "zapora" }, { dKm: 40, type: "jaz", name: "próg" }];
  const C = engine.PARAMS.stale;
  for (const t of [null, 0.5, 10, 120]) {
    const f = engine.distribution({ tDays: t, twC: 14, qM3s: 300, barriers });
    assert.deepEqual(f.barriers.map((b) => b.r), [C.r_jaz, C.r_zapora, C.r_jaz]);
    for (const b of f.barriers) {
      const jump = f.cdf(b.dKm) - f.cdf(b.dKm * (1 - 1e-12));
      assert.ok(Math.abs(jump - b.pStop) < 1e-9, `t=${t}: skok dystrybuanty w ${b.dKm} km to ${jump}, a pStop ${b.pStop}`);
    }
    const last = f.barriers[f.barriers.length - 1];
    const stopped = f.barriers.reduce((a, b) => a + b.pStop, 0);
    const beyond = last.pReach * (1 - last.r);
    const before = f.cdf(0.6 * (1 - 1e-12)) + (f.cdf(12 * (1 - 1e-12)) - f.cdf(0.6)) + (f.cdf(40 * (1 - 1e-12)) - f.cdf(12));
    assert.ok(Math.abs(stopped + beyond + before - 1) < 1e-9, `t=${t}: suma ${stopped + beyond + before}`);
    assert.ok(Math.abs(f.cdf(0.3) - f.cdfFree(0.3)) < 1e-15);
  }
});

test("2.1: ograniczenie fizyczne, nic nie leży dalej, niż dopłynie woda", () => {
  const C = engine.PARAMS.stale;
  for (const h of [0.5, 2, 6, 24]) {
    const f = engine.forecast({ tDays: h / 24, twC: 20, qM3s: 3000 });
    const xMax = 86.4 * C.u_max_ms * (h / 24);
    assert.ok(Math.abs(f.xMaxKm - xMax) < 1e-12);
    assert.equal(f.cdf(xMax), 1);
    assert.ok(f.q.q95 <= xMax);
  }
});

test("2.1: czas nieznany, średni udział rozkładu szerokiego zgadza się ze wzorem zamkniętym dla dwóch grup", () => {
  const P = engine.PARAMS.parametry;
  for (const tw of [0.5, 1, 4, 8, 12, 16, 20, 24, 28]) {
    const { twEff, grupy } = garby(tw);
    const p = grupy.reduce((a, g) => a + g.w * engine.normCdf((g.m + Math.log(twEff) - Math.log(P.theta)) / Math.hypot(P.s, g.s)), 0);
    const exact = P.w0 + (Math.max(P.w1, P.w0) - P.w0) * p;
    const d = engine.distribution({ tDays: null, twC: tw, qM3s: 300 });
    assert.ok(Math.abs(d.wideShare - exact) < 1e-6, `Tw=${tw}: ${d.wideShare} wobec ${exact}`);
    assert.equal(d.timeKnown, false);
    assert.equal(d.xMaxKm, null);
  }
});

test("2.1: sprawa otwarta zgadza się z całką po obu grupach czasu liczoną niezależnie", () => {
  // Gęsta całka po ln t (trapezy, 20 001 punktów): gęstość mieszanki dwóch grup, ucięta przy czasie bez odnalezienia.
  const xs = [0.1, 0.33, 1, 5, 35, 200], n = 20000;
  let worst = 0;
  for (const [tFrom, tw, q, slack] of [[0.25, 12, 300, 0], [1, 19.2, 300, 1], [1, 4, 65, 1], [3, 12, 683, 0], [7, 0.3, 6000, 1], [30, 26, 3, 0], [400, 12, 300, 1]]) {
    const { grupy } = garby(tw);
    const lo = Math.log(tFrom), hi = Math.max(...grupy.map((g) => Math.max(g.m, lo) + 9 * g.s));
    // skala logarytmiczna gęstości względem największej wartości, żeby bardzo mały ogon się nie zerował
    const logPdf = (u) => {
      const v = grupy.map((g) => Math.log(g.w) - 0.5 * ((u - g.m) / g.s) ** 2 - Math.log(g.s));
      const m = Math.max(...v);
      return m + Math.log(v.reduce((a, b) => a + Math.exp(b - m), 0));
    };
    const top = Math.max(...Array.from({ length: 400 }, (_, i) => logPdf(lo + ((hi - lo) * i) / 399)));
    const num = xs.map(() => 0);
    let den = 0;
    for (let i = 0; i <= n; i++) {
      const u = lo + ((hi - lo) * i) / n, w = Math.exp(logPdf(u) - top) * (i === 0 || i === n ? 0.5 : 1);
      if (w < 1e-16) continue;
      const d = engine.distribution({ tDays: Math.exp(u), twC: tw, qM3s: q, timeSlackDays: slack });
      xs.forEach((x, k) => { num[k] += w * d.cdf(x); });
      den += w;
    }
    const d = engine.distribution({ tDays: null, notFoundDays: tFrom, twC: tw, qM3s: q, timeSlackDays: slack });
    xs.forEach((x, k) => {
      const v = num[k] / den;
      worst = Math.max(worst, Math.abs(d.cdf(x) - v));
      assert.ok(Math.abs(d.cdf(x) - v) < 3e-4, `bez odnalezienia ${tFrom} d, Tw=${tw}, Q=${q}, x=${x}: ${d.cdf(x)} wobec ${v}`);
    });
  }
  assert.ok(worst > 0);
});

test("2.1: im dłużej bez odnalezienia, tym dalej sięga rozkład; po bardzo długim czasie zostaje rozkład szeroki", () => {
  const W1 = Math.max(engine.PARAMS.parametry.w1, engine.PARAMS.parametry.w0);
  for (const tw of TEMPS) for (const q of [3, 300, 6000]) {
    const base = engine.forecast({ tDays: null, twC: tw, qM3s: q });
    assert.deepEqual(engine.forecast({ tDays: null, notFoundDays: 0, twC: tw, qM3s: q }).q, base.q);
    let prev = base;
    for (const t of [0.25, 0.5, 1, 2, 3, 5, 7, 14, 30, 60, 400]) {
      const f = engine.forecast({ tDays: null, notFoundDays: t, twC: tw, qM3s: q });
      assert.equal(f.timeKnown, false);
      assert.equal(f.input.notFoundDays, t);
      assert.ok(f.wideShare >= prev.wideShare - 1e-6, `Tw=${tw} Q=${q} t=${t}: udział rozkładu szerokiego maleje`);
      for (const k of QKEYS) assert.ok(f.q[k] >= prev.q[k] * (1 - 1e-4), `Tw=${tw} Q=${q} t=${t}: ${k} maleje (${prev.q[k]} -> ${f.q[k]})`);
      prev = f;
    }
    assert.ok(Math.abs(engine.distribution({ tDays: null, notFoundDays: 3000, twC: tw, qM3s: q }).wideShare - W1) < 1e-3);
  }
});

test("2.1 wobec 2.0: „połowa” po dobie bez odnalezienia jest dłuższa, a „9 na 10” prawie bez zmian", () => {
  for (const tw of [4, 12, 15, 20]) for (const q of [65, 300, 570, 2000]) {
    const opts = { tDays: null, notFoundDays: 1, twC: tw, qM3s: q, timeSlackDays: 1 };
    const nowy = engine.forecast(opts).q, stary = starszy.forecast(opts).q;
    assert.ok(nowy.med > stary.med, `Tw=${tw} Q=${q}: połowa ${nowy.med} wobec ${stary.med}`);
    assert.ok(nowy.q90 / stary.q90 < 1.35, `Tw=${tw} Q=${q}: 9 na 10 ${nowy.q90} wobec ${stary.q90}`);
  }
});

test("2.1: tryb wsteczny bez przegród to odbicie rozkładu w dół rzeki", () => {
  for (const t of [null, 2, 30]) {
    const fwd = engine.forecast({ tDays: t, twC: 12, qM3s: 500 }), bwd = engine.backward({ tDays: t, twC: 12, qM3s: 500 });
    for (const k of QKEYS) assert.ok(Math.abs(fwd.q[k] - bwd.q[k]) <= 1e-9 * fwd.q[k], `t=${t}: ${k}`);
    const capped = engine.backward({ tDays: t, twC: 12, qM3s: 500, maxUpKm: 6 });
    assert.ok(capped.q.q95 <= 6 && Math.abs(capped.cdf(6) - 1) < 1e-12);
  }
});

test("2.1: czas odnalezienia i czas bez odnalezienia wykluczają się, a błędne dane są odrzucane", () => {
  assert.throws(() => engine.forecast({ tDays: 3, notFoundDays: 2, twC: 12, qM3s: 100 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: null, notFoundDays: -1, twC: 12, qM3s: 100 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: 10, twC: 12, qM3s: 0 }), RangeError);
  assert.throws(() => engine.forecast({ tDays: 10, twC: NaN, qM3s: 100 }), RangeError);
});

test("2.1: oba silniki mają te same funkcje, więc strona może przejść z jednego na drugi bez zmian w wywołaniach", () => {
  assert.deepEqual(Object.keys(engine).sort(), Object.keys(starszy).sort());
  const a = engine.forecast({ tDays: 3, twC: 12, qM3s: 300 }), b = starszy.forecast({ tDays: 3, twC: 12, qM3s: 300 });
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
  assert.deepEqual(Object.keys(a.q).sort(), Object.keys(b.q).sort());
});

test("2.1: silnik ogólny nie zawiera stałych jednej sprawy ani jednej rzeki", () => {
  const src = fs.readFileSync(SILNIK, "utf8");
  for (const word of ["Dymi", "Gdański", "Gdanski", "Wisł", "Wisla", "WISLA", "Łomianki", "MagSafe", "515.6", "515,6", "document.", "window.L", "Math.random"]) {
    assert.ok(!src.includes(word), `silnik zawiera "${word}"`);
  }
});
