/*
 * River-SAR 2.1: silnik ogólny. Rozkład odległości, w jakiej odnajduje się ciało
 * poniżej miejsca wejścia do rzeki.
 *
 * WARSTWA OGÓLNA. Ten plik nie zna żadnej sprawy ani żadnej konkretnej rzeki i nie dotyka DOM.
 * Dostaje czas, temperaturę wody, przepływ i listę przegród, oddaje rozkład odległości.
 * Rachunek jest jawny (bez losowania): te same dane dają zawsze ten sam wynik.
 *
 * Budowa:
 *   ADD    = t · max(Tw, 1 °C)                         suma stopniodób
 *   w      = w0 + (w1 − w0) · Φ((ln ADD − ln θ) / s)   udział rozkładu szerokiego
 *   miejscowy: ln x ~ N(μL, σL)                        odnalezienie przy miejscu wejścia
 *   szeroki:   ln x między ln a i ln b(Q), z gęstością proporcjonalną do exp(κ · ln x),
 *              brzegi rozmyte (τ); κ = 0 to rozkład równomierny z wersji 2.0;
 *              b(Q) = b0 · (Q / 300 m³/s)^β            z wielkością rzeki rośnie tylko górna granica
 *   F0(x)  = (1 − w) · F_L(x) + w · F_S(x)
 *   ograniczenie fizyczne: x ≤ 86,4 · u_max · (t + zapas), rozkład obcięty i unormowany
 *   przegrody: każda zatrzymuje z prawdopodobieństwem r; zatrzymana część zostaje w jej miejscu
 *   czas nieznany: średnia po rozkładzie czasu do odnalezienia, który ma dwa garby:
 *              szybkie odnalezienia   ln t ~ N(m1, s1), udział π = 1 / (1 + exp(−(u0 + u1·(Tw − 12))))
 *              późniejsze             ln t ~ N(m2 + c2·(Tw − 12), s2), udział 1 − π
 *   sprawa otwarta (minęło t dób, ciała nie odnaleziono): ta sama średnia, ale tylko po czasach
 *              dłuższych niż t. To jest pytanie kalkulatora „gdzie szukać”. Rozkład przy znanym
 *              czasie odpowiada na inne pytanie: „ciało odnaleziono po t dobach; jak daleko”.
 *
 * Skąd liczby: wszystkie parametry dopasowano wyłącznie na sprawach uczących
 * (model-pipeline/rsar21/dopasuj21.py). Blok PARAMETRY niżej zapisuje skrypt
 * model-pipeline/rsar21/eksportuj21.py z pliku parametry21.json; nie zmienia się go ręcznie.
 * Wzorcowa implementacja w Pythonie: model-pipeline/rsar21/model21.py; zgodność obu pilnuje
 * tests/engine-2.1.test.mjs. Test na nowych sprawach wykonuje ten plik, nie wzorzec
 * (model-pipeline/rsar21/PROTOKOL.md). Wersja 2.0 zostaje w rsar-engine.js jako zapis swojego testu;
 * strona jej nie wczytuje.
 *
 * Czego model nie wie: zbiór obejmuje tylko ciała odnalezione, czas w wodzie od godzin do
 * kilkunastu miesięcy, rzeki strefy umiarkowanej. Sposób wejścia (z brzegu, z mostu) nie jest
 * daną wejściową, bo na sprawach uczących nie zmieniał wyniku.
 *
 * Działa w przeglądarce (RSAR.engine) i w Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RSAR = root.RSAR || {};
  root.RSAR.engine = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const ENGINE_VERSION = "rsar-2.1";

  /* PARAMETRY-START */
  const FROZEN = {
    "wersja": "rsar-2.1",
    "data_strojenia": "2026-12-25",
    "stale": {
      "q0_m3s": 300.0,
      "x_min_km": 0.05,
      "b_min_odstep_ln": 0.5,
      "kappa_zero": 0.0001,
      "tw_min_c": 1.0,
      "t_min_doby": 0.0001,
      "u_max_ms": 2.0,
      "r_zapora": 0.85,
      "r_jaz": 0.15,
      "calka_czasu_n": 241,
      "calka_czasu_z_max": 6.0,
      "calka_czasu_z_zapas": 2.0,
      "zapas_czasu_dane_doby": 1.0,
      "t_min_dane_doby": 0.02,
      "dokladnosc_zapisu": 1.2
    },
    "parametry": {
      "muL": -1.773823,
      "sL": 0.644507,
      "w0": 0.14784,
      "w1": 0.991757,
      "theta": 17.695042,
      "s": 0.218499,
      "a_km": 0.278238,
      "b0_km": 48.538551,
      "beta": 0.530972,
      "tau": 0.547025,
      "kappa": 0.125565
    },
    "czas": {
      "u0": -0.751923,
      "u1": 0.091067,
      "m1": -0.398456,
      "s1": 1.538751,
      "m2": 2.485897,
      "c2": -0.207355,
      "s2": 0.711463
    },
    "niepewnosc_95": {
      "parametry": {
        "muL": [
          -2.2026,
          -1.3028
        ],
        "sL": [
          0.2576,
          0.8975
        ],
        "w0": [
          0.0137,
          0.3438
        ],
        "w1": [
          0.9726,
          0.9956
        ],
        "theta": [
          12.722,
          24.5304
        ],
        "s": [
          0.1,
          0.4133
        ],
        "a_km": [
          0.164,
          1.0297
        ],
        "b0_km": [
          15.109,
          114.2175
        ],
        "beta": [
          0.2307,
          1.3352
        ],
        "tau": [
          0.15,
          0.9999
        ],
        "kappa": [
          -0.1387,
          0.5127
        ]
      },
      "czas": {
        "u0": [
          -2.5431,
          -0.1143
        ],
        "u1": [
          0.0002,
          0.1973
        ],
        "m1": [
          -2.544,
          0.2709
        ],
        "s1": [
          0.2019,
          1.7524
        ],
        "m2": [
          1.9857,
          2.6445
        ],
        "c2": [
          -0.2466,
          -0.1519
        ],
        "s2": [
          0.418,
          1.2545
        ]
      },
      "metoda": "500 losowań całych rzek ze zwracaniem"
    },
    "strojenie": {
      "zbior": "sprawy uczące (kohorty orig_25 i holdout_new), bez G009",
      "n_spraw": 112,
      "n_rzek": 33,
      "suma_wag": 110.0,
      "zakres": {
        "t_doby": [
          0.05,
          480.0
        ],
        "tw_c": [
          2.38,
          23.84
        ],
        "q_m3s": [
          9.52,
          7650.0
        ]
      }
    }
  };
  /* PARAMETRY-KONIEC */

  const P = FROZEN.parametry, PT = FROZEN.czas, C = FROZEN.stale;
  const LN_A = Math.log(P.a_km), LN_B0 = Math.log(P.b0_km), LN_THETA = Math.log(P.theta);
  const W1 = Math.max(P.w1, P.w0);
  const INV_SQRT_2PI = 0.3989422804014327;
  const LEVELS = { q05: 0.05, q10: 0.10, q25: 0.25, med: 0.50, q75: 0.75, q90: 0.90, q95: 0.95 };

  function normPdf(u) {
    return INV_SQRT_2PI * Math.exp(-0.5 * u * u);
  }

  // Dystrybuanta rozkładu normalnego: przybliżenie wymierne Harta w postaci podanej przez Westa (2005),
  // dokładność rzędu 1e-15. Test porównuje ją z biblioteką SciPy.
  function normCdf(x) {
    const a = Math.abs(x);
    let c;
    if (a > 37) c = 0;
    else {
      const e = Math.exp(-0.5 * a * a);
      if (a < 7.07106781186547) {
        let n = 3.52624965998911e-2 * a + 0.700383064443688;
        n = n * a + 6.37396220353165;
        n = n * a + 33.912866078383;
        n = n * a + 112.079291497871;
        n = n * a + 221.213596169931;
        n = n * a + 220.206867912376;
        let d = 8.83883476483184e-2 * a + 1.75566716318264;
        d = d * a + 16.064177579207;
        d = d * a + 86.7807322029461;
        d = d * a + 296.564248779674;
        d = d * a + 637.333633378831;
        d = d * a + 793.826512519948;
        d = d * a + 440.413735824752;
        c = (e * n) / d;
      } else {
        let b = a + 0.65;
        b = a + 4 / b;
        b = a + 3 / b;
        b = a + 2 / b;
        b = a + 1 / b;
        c = e / b / 2.506628274631;
      }
    }
    return x > 0 ? 1 - c : c;
  }

  // całka z Φ: u·Φ(u) + φ(u)
  const intPhi = (u) => u * normCdf(u) + normPdf(u);

  function degreeDays(tDays, twC) {
    return Math.max(tDays, C.t_min_doby) * Math.max(twC, C.tw_min_c);
  }

  // Udział rozkładu szerokiego po czasie tDays w wodzie o temperaturze twC.
  function wideShare(tDays, twC) {
    return P.w0 + (W1 - P.w0) * normCdf((Math.log(degreeDays(tDays, twC)) - LN_THETA) / P.s);
  }

  // Po ilu dobach suma stopniodób dochodzi do środka przełącznika (θ).
  function switchDays(twC) {
    return P.theta / Math.max(twC, C.tw_min_c);
  }

  function lnUpper(qM3s) {
    return Math.max(LN_B0 + P.beta * Math.log(Math.max(qM3s, 0.5) / C.q0_m3s), LN_A + C.b_min_odstep_ln);
  }

  // Górna granica rozkładu szerokiego [km] przy przepływie qM3s.
  function upperLimitKm(qM3s) {
    return Math.exp(lnUpper(qM3s));
  }

  function cdfLocal(x) {
    return x > 0 ? normCdf((Math.log(x) - P.muL) / P.sL) : 0;
  }

  // Rozkład szeroki: U z gęstością proporcjonalną do exp(κu) na odcinku [ln a, ln b], ln x = U + τZ.
  // Wzór zamknięty (całkowanie przez części); różnice dystrybuant liczone po stronie, po której są małe.
  function cdfWide(x, lnB) {
    if (!(x > 0)) return 0;
    const l = Math.log(x), a = (l - LN_A) / P.tau, b = (l - lnB) / P.tau;
    if (Math.abs(P.kappa) < C.kappa_zero) return (P.tau * (intPhi(a) - intPhi(b))) / (lnB - LN_A);
    const kt = P.kappa * P.tau;
    const tilted = b + kt > 0 ? normCdf(-(b + kt)) - normCdf(-(a + kt)) : normCdf(a + kt) - normCdf(b + kt);
    const plain = b > 0 ? normCdf(-b) - normCdf(-a) : normCdf(a) - normCdf(b);
    return normCdf(b) + (Math.exp(P.kappa * (l - LN_A) + 0.5 * kt * kt) * tilted - plain) / Math.expm1(P.kappa * (lnB - LN_A));
  }

  // Najdalej, dokąd woda o prędkości u_max dopłynie w czasie t (+ zapas na niedokładność zapisu czasu).
  function xMaxKm(tDays, slackDays) {
    return 86.4 * C.u_max_ms * (Math.max(tDays, C.t_min_doby) + (slackDays || 0));
  }

  // Logarytm prawdopodobieństwa, że zmienna normalna przekroczy z; dla dużych z z rozwinięcia asymptotycznego.
  function lnUpperTail(z) {
    return z < 30 ? Math.log(normCdf(-z)) : -0.5 * z * z - Math.log(z / INV_SQRT_2PI);
  }

  // Rozkład czasu do odnalezienia w wodzie o temperaturze twC: dwa garby, ln t ~ N(mu, s) z udziałem share.
  function timeParts(twC) {
    const quick = 1 / (1 + Math.exp(-(PT.u0 + PT.u1 * (twC - 12))));
    return [
      { share: quick, mu: PT.m1, s: PT.s1 },
      { share: 1 - quick, mu: PT.m2 + PT.c2 * (twC - 12), s: PT.s2 }
    ];
  }

  // Punkty całki po czasie do odnalezienia: czasy t i wagi (suma 1). Dla tFrom > 0 (po tFrom dobach ciała nie
  // odnaleziono) oba garby są obcięte od dołu w tFrom, a ich udziały przeliczone przez prawdopodobieństwo,
  // że czas jest dłuższy. Każdy garb: wzór trapezów od dolnej granicy do z_max (albo o z_zapas dalej),
  // skrajne punkty z połową wagi.
  function timeNodes(twC, tFrom) {
    const zMax = C.calka_czasu_z_max, n = C.calka_czasu_n;
    const parts = timeParts(twC).map((g) => {
      const z = tFrom > 0 ? (Math.log(Math.max(tFrom, C.t_min_doby)) - g.mu) / g.s : -Infinity;
      return { mu: g.mu, s: g.s, z, ln: Math.log(Math.max(g.share, 1e-300)) + (tFrom > 0 ? lnUpperTail(z) : 0) };
    });
    const top = Math.max(parts[0].ln, parts[1].ln);
    const shares = parts.map((g) => Math.exp(g.ln - top));
    const total = shares[0] + shares[1];
    const out = [];
    parts.forEach((g, k) => {
      const zLo = Math.max(g.z, -zMax), zHi = Math.max(zMax, zLo + C.calka_czasu_z_zapas);
      const pts = [];
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const z = zLo + ((zHi - zLo) * i) / (n - 1);
        let w = Math.exp(-0.5 * (z * z - zLo * zLo));
        if (i === 0 || i === n - 1) w *= 0.5;
        pts.push({ t: Math.exp(g.mu + g.s * z), w });
        sum += w;
      }
      pts.forEach((p) => out.push({ t: p.t, w: (p.w / sum) * (shares[k] / total) }));
    });
    return out;
  }

  // Przegrody: { dKm, type: "zapora" | "jaz", r?, name? }. Bez podanego r skuteczność bierze się z typu.
  function normBarriers(list) {
    return (list || [])
      .map((b) => {
        const type = b.type === "zapora" || b.type === "dam" ? "zapora" : "jaz";
        const r = Number.isFinite(b.r) ? Math.min(1, Math.max(0, b.r)) : (type === "zapora" ? C.r_zapora : C.r_jaz);
        return { dKm: Number(b.dKm), type, r, name: b.name || null };
      })
      .filter((b) => b.dKm > 0)
      .sort((a, z) => a.dKm - z.dKm);
  }

  // Najmniejsze x, dla którego F(x) ≥ q. Dzielenie przedziału na pół w skali logarytmicznej;
  // działa także wtedy, gdy dystrybuanta ma skoki (przegrody).
  function quantileOf(cdf, q) {
    const lo = 1e-4, hi = 20000;
    if (cdf(lo) >= q) return lo;
    let a = Math.log(lo), b = Math.log(hi);
    for (let i = 0; i < 80; i++) {
      const m = 0.5 * (a + b);
      if (cdf(Math.exp(m)) >= q) b = m; else a = m;
    }
    return Math.exp(b);
  }

  function checkConditions(input) {
    const twC = Number(input.twC), qM3s = Number(input.qM3s);
    const known = input.tDays !== null && input.tDays !== undefined;
    const tDays = known ? Number(input.tDays) : null;
    if (!Number.isFinite(twC)) throw new RangeError("Temperatura wody musi być liczbą.");
    if (!Number.isFinite(qM3s) || qM3s <= 0) throw new RangeError("Przepływ musi być liczbą większą od zera.");
    if (known && !(tDays >= 0)) throw new RangeError("Czas musi być liczbą nieujemną albo null (czas nieznany).");
    const open = input.notFoundDays !== null && input.notFoundDays !== undefined;
    const notFound = open ? Number(input.notFoundDays) : null;
    if (open && known) throw new RangeError("Podaj albo czas, po którym ciało odnaleziono (tDays), albo czas, przez który go nie odnaleziono (notFoundDays).");
    if (open && !(notFound >= 0)) throw new RangeError("Czas bez odnalezienia musi być liczbą nieujemną.");
    const slack = Number.isFinite(input.timeSlackDays) ? Math.max(0, input.timeSlackDays) : 0;
    return { twC, qM3s, known, tDays, notFound, slack };
  }

  /*
   * Rozkład odległości w dół rzeki.
   * input: { tDays, notFoundDays, twC, qM3s, barriers: [{ dKm, type }], timeSlackDays }
   *   tDays: liczba dób, po których ciało odnaleziono (pytanie wstecz: „odnaleziono po t dobach; jak daleko”),
   *          albo null;
   *   notFoundDays (tylko gdy tDays = null): liczba dób, które minęły bez odnalezienia (pytanie
   *          „gdzie szukać”); bez tego pola albo z zerem rozkład dotyczy dnia wejścia (czas nieznany).
   * Zwraca: cdf(x), cdfFree(x) (bez przegród), quantile(q), udział rozkładu szerokiego, przegrody z prawdopodobieństwami.
   */
  function distribution(input) {
    const { twC, qM3s, known, tDays, notFound, slack } = checkConditions(input);
    const lnB = lnUpper(qM3s);
    const barriers = normBarriers(input.barriers);
    const node = (weight, t) => {
      const share = wideShare(t, twC);
      const xMax = xMaxKm(t, slack);
      const f0Max = (1 - share) * cdfLocal(xMax) + share * cdfWide(xMax, lnB);
      return { weight, t, share, xMax, f0Max: Math.max(f0Max, 1e-300) };
    };
    const nodes = known ? [node(1, tDays)] : timeNodes(twC, notFound || 0).map((p) => node(p.w, p.t));

    function cdfFree(x) {
      if (!(x > 0)) return 0;
      const fl = cdfLocal(x), fs = cdfWide(x, lnB);
      let f = 0;
      for (let j = 0; j < nodes.length; j++) {
        const nd = nodes[j];
        f += nd.weight * (x >= nd.xMax ? 1 : ((1 - nd.share) * fl + nd.share * fs) / nd.f0Max);
      }
      return f;
    }
    function cdf(x) {
      if (!(x > 0)) return 0;
      let s = 1 - cdfFree(x);
      for (let k = 0; k < barriers.length && x >= barriers[k].dKm; k++) s *= 1 - barriers[k].r;
      return 1 - s;
    }

    // pReach: ciało dociera do przegrody; pStop: zostaje przy niej
    let pass = 1;
    const atoms = barriers.map((b) => {
      const pReach = (1 - cdfFree(b.dKm)) * pass;
      pass *= 1 - b.r;
      return { dKm: b.dKm, type: b.type, r: b.r, name: b.name, pReach, pStop: pReach * b.r };
    });

    let share = 0;
    for (let j = 0; j < nodes.length; j++) share += nodes[j].weight * nodes[j].share;

    return {
      engineVersion: ENGINE_VERSION,
      input: { tDays, notFoundDays: known ? null : (notFound || 0), twC, qM3s, timeSlackDays: slack },
      timeKnown: known,
      degreeDays: known ? degreeDays(tDays, twC) : null,
      wideShare: share,
      upperLimitKm: Math.exp(lnB),
      xMaxKm: known ? nodes[0].xMax : null,
      barriers: atoms,
      cdfFree,
      cdf,
      quantile: (q) => quantileOf(cdf, q)
    };
  }

  // Rozkład z gotowymi kwantylami pasm: q05, q10, q25, med, q75, q90, q95 [km w dół rzeki].
  function forecast(input) {
    const d = distribution(input);
    const q = {};
    Object.keys(LEVELS).forEach((k) => { q[k] = d.quantile(LEVELS[k]); });
    d.q = q;
    return d;
  }

  /*
   * Tryb wsteczny: znane jest miejsce znaleziska, szukane miejsce wejścia powyżej.
   * Założenie: przed uwzględnieniem modelu każde miejsce powyżej jest jednakowo możliwe.
   * Wtedy rozkład odległości w górę rzeki jest odbiciem rozkładu w dół rzeki, a odcinki
   * powyżej przegrody liczą się słabiej: ciało musiałoby ją minąć (z prawdopodobieństwem 1 − r).
   * input: { tDays, twC, qM3s, barriersUp: [{ dKm (w górę od znaleziska), type }], maxUpKm, timeSlackDays }
   */
  function backward(input) {
    const d = distribution({ tDays: input.tDays, twC: input.twC, qM3s: input.qM3s, timeSlackDays: input.timeSlackDays, barriers: [] });
    const ups = normBarriers(input.barriersUp);
    const maxUp = Number.isFinite(input.maxUpKm) && input.maxUpKm > 0 ? input.maxUpKm : Infinity;
    function mass(u) {
      const top = Math.min(u, maxUp);
      if (!(top > 0)) return 0;
      let g = 0, from = 0, pass = 1;
      for (let k = 0; k < ups.length && ups[k].dKm < top; k++) {
        g += pass * (d.cdfFree(ups[k].dKm) - d.cdfFree(from));
        from = ups[k].dKm;
        pass *= 1 - ups[k].r;
      }
      return g + pass * (d.cdfFree(top) - d.cdfFree(from));
    }
    const total = mass(maxUp === Infinity ? 1e9 : maxUp);
    const cdf = (u) => (total > 0 ? mass(u) / total : 0);
    const q = {};
    Object.keys(LEVELS).forEach((k) => { q[k] = quantileOf(cdf, LEVELS[k]); });
    const barriers = ups.filter((b) => b.dKm < maxUp).map((b) => (
      // pBeyond: prawdopodobieństwo, że miejsce wejścia leży powyżej tej przegrody
      { dKm: b.dKm, type: b.type, r: b.r, name: b.name, pBeyond: 1 - cdf(b.dKm) }
    ));
    return {
      engineVersion: ENGINE_VERSION,
      input: d.input,
      timeKnown: d.timeKnown,
      degreeDays: d.degreeDays,
      wideShare: d.wideShare,
      upperLimitKm: d.upperLimitKm,
      xMaxKm: d.xMaxKm,
      // część rozkładu w dół rzeki (bez przegród), która sięga dalej niż początek rzeki
      beyondTop: maxUp === Infinity ? 0 : 1 - d.cdfFree(maxUp),
      barriers,
      cdf,
      quantile: (p) => quantileOf(cdf, p),
      q
    };
  }

  // n odległości równo rozłożonych w prawdopodobieństwie (do rysowania kształtu rozkładu).
  function sampleGrid(dist, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(dist.quantile((i + 0.5) / n));
    return out;
  }

  return {
    ENGINE_VERSION, PARAMS: FROZEN, LEVELS,
    normCdf, degreeDays, wideShare, switchDays, upperLimitKm, xMaxKm,
    distribution, forecast, backward, sampleGrid, quantileOf
  };
});
