/*
 * River-SAR 2.0: silnik ogólny. Rozkład odległości, w jakiej odnajduje się ciało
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
 *   szeroki:   ln x równomiernie między ln a i ln b(Q), brzegi rozmyte (τ);
 *              b(Q) = b0 · (Q / 300 m³/s)^β            z wielkością rzeki rośnie tylko górna granica
 *   F0(x)  = (1 − w) · F_L(x) + w · F_S(x)
 *   ograniczenie fizyczne: x ≤ 86,4 · u_max · (t + zapas), rozkład obcięty i unormowany
 *   przegrody: każda zatrzymuje z prawdopodobieństwem r; zatrzymana część zostaje w jej miejscu
 *   czas nieznany: średnia po rozkładzie czasu do odnalezienia, ln t ~ N(a0 + a1·(Tw − 12), σT)
 *   sprawa otwarta (minęło t dób, ciała nie odnaleziono): ta sama średnia, ale tylko po czasach
 *              dłuższych niż t. To jest pytanie kalkulatora „gdzie szukać”. Rozkład przy znanym
 *              czasie odpowiada na inne pytanie: „ciało odnaleziono po t dobach; jak daleko”.
 *
 * Skąd liczby: wszystkie parametry dopasowano wyłącznie na sprawach uczących
 * (model-pipeline/rsar2/dopasuj.py). Blok PARAMETRY niżej zapisuje skrypt
 * model-pipeline/rsar2/eksportuj.py z pliku parametry.json; nie zmienia się go ręcznie.
 * Wzorcowa implementacja w Pythonie: model-pipeline/rsar2/model.py; zgodność obu pilnuje
 * tests/engine.test.mjs. Test na sprawach kontrolnych wykonuje ten plik, nie wzorzec
 * (model-pipeline/rsar2/PROTOKOL.md).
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

  const ENGINE_VERSION = "rsar-2.0";

  /* PARAMETRY-START */
  const FROZEN = {
    "wersja": "rsar-2.0",
    "data_strojenia": "2026-12-24",
    "stale": {
      "q0_m3s": 300.0,
      "x_min_km": 0.05,
      "b_min_odstep_ln": 0.5,
      "tw_min_c": 1.0,
      "t_min_doby": 0.0001,
      "u_max_ms": 2.0,
      "r_zapora": 0.85,
      "r_jaz": 0.15,
      "calka_czasu_n": 241,
      "calka_czasu_z_max": 6.0,
      "calka_czasu_z_zapas": 2.0,
      "zapas_czasu_dane_doby": 1.0,
      "t_min_dane_doby": 0.02
    },
    "parametry": {
      "muL": -1.801636,
      "sL": 0.628373,
      "w0": 0.162049,
      "w1": 0.992318,
      "theta": 17.705167,
      "s": 0.222908,
      "a_km": 0.323616,
      "b0_km": 55.297127,
      "beta": 0.500939,
      "tau": 0.530955
    },
    "czas": {
      "a0": 1.701992,
      "a1": -0.195294,
      "sT": 1.606606
    },
    "niepewnosc_95": {
      "parametry": {
        "muL": [
          -2.2394,
          -1.3062
        ],
        "sL": [
          0.2851,
          0.9055
        ],
        "w0": [
          0.0161,
          0.3413
        ],
        "w1": [
          0.9665,
          0.9953
        ],
        "theta": [
          13.107,
          25.2397
        ],
        "s": [
          0.1,
          0.3826
        ],
        "a_km": [
          0.1891,
          2.5905
        ],
        "b0_km": [
          11.1712,
          90.1245
        ],
        "beta": [
          0.2493,
          1.3298
        ],
        "tau": [
          0.15,
          1.2661
        ]
      },
      "czas": {
        "a0": [
          1.3557,
          2.0215
        ],
        "a1": [
          -0.2545,
          -0.1211
        ],
        "sT": [
          1.2601,
          1.7964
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

  function cdfWide(x, lnB) {
    if (!(x > 0)) return 0;
    const l = Math.log(x);
    return (P.tau * (intPhi((l - LN_A) / P.tau) - intPhi((l - lnB) / P.tau))) / (lnB - LN_A);
  }

  // Najdalej, dokąd woda o prędkości u_max dopłynie w czasie t (+ zapas na niedokładność zapisu czasu).
  function xMaxKm(tDays, slackDays) {
    return 86.4 * C.u_max_ms * (Math.max(tDays, C.t_min_doby) + (slackDays || 0));
  }

  // Punkty i wagi całki po rozkładzie czasu (czas nieznany): wzór trapezów na z od −z_max do z_max.
  // Wagi są proporcjonalne do gęstości normalnej; na końcach przedziału gęstość jest rzędu 1e-8.
  const TIME_Z = [], TIME_W = [];
  (function () {
    const n = C.calka_czasu_n, zMax = C.calka_czasu_z_max;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const z = -zMax + (2 * zMax * i) / (n - 1);
      const w = Math.exp(-0.5 * z * z);
      TIME_Z.push(z);
      TIME_W.push(w);
      sum += w;
    }
    for (let i = 0; i < n; i++) TIME_W[i] /= sum;
  })();

  // Sprawa otwarta: po tFrom dobach ciała nie odnaleziono, więc czas do odnalezienia jest dłuższy niż tFrom.
  // Całka po rozkładzie czasu obciętym od dołu: wzór trapezów na tylu samo punktach, od z odpowiadającego
  // tFrom do z_max (a gdy tFrom leży blisko z_max albo dalej, o z_zapas powyżej dolnej granicy).
  // Skrajne punkty mają połowę wagi. Dla tFrom = 0 zostają punkty rachunku „czas nieznany”.
  function timeNodes(mu, tFrom) {
    const zMax = C.calka_czasu_z_max;
    const zLo = tFrom > 0 ? (Math.log(Math.max(tFrom, C.t_min_doby)) - mu) / PT.sT : -Infinity;
    if (!(zLo > -zMax)) return { z: TIME_Z, w: TIME_W };
    const n = C.calka_czasu_n, zHi = Math.max(zMax, zLo + C.calka_czasu_z_zapas);
    const z = [], w = [];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const zi = zLo + ((zHi - zLo) * i) / (n - 1);
      let wi = Math.exp(-0.5 * (zi * zi - zLo * zLo));
      if (i === 0 || i === n - 1) wi *= 0.5;
      z.push(zi);
      w.push(wi);
      sum += wi;
    }
    for (let i = 0; i < n; i++) w[i] /= sum;
    return { z, w };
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
    const mu = PT.a0 + PT.a1 * (twC - 12);
    const tn = known ? null : timeNodes(mu, notFound || 0);
    const nodes = known ? [node(1, tDays)] : tn.z.map((z, j) => node(tn.w[j], Math.exp(mu + PT.sT * z)));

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
