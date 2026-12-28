/*
 * River-SAR: wspólne narzędzia obu części serwisu (formatowanie, motyw, nawigacja,
 * praca bez sieci, geometria, wykresy). WARSTWA OGÓLNA: nic tu nie dotyczy jednej sprawy.
 */
(function () {
  "use strict";
  const RSAR = (window.RSAR = window.RSAR || {});
  const ui = (RSAR.ui = {});

  // ---------- Formatowanie ----------
  ui.fmt = (n, d = 2) => (n === null || n === undefined || Number.isNaN(Number(n)) ? "brak danych" : Number(n).toFixed(d).replace(".", ","));
  ui.esc = (s) => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  ui.median = (arr) => {
    if (!arr.length) return NaN;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
  };
  /** Odczyt liczby z pola tekstowego: przyjmuje przecinek, zwraca null dla pustego lub błędnego wpisu. */
  ui.readNumber = (el) => {
    const raw = String(el.value || "").trim().replace(",", ".");
    if (raw === "") return null;
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  };

  // ---------- Ponowne rysowanie wykresów ----------
  // Wykresy biorą barwy i szerokość w chwili rysowania, więc po zmianie motywu albo
  // szerokości okna trzeba je narysować od nowa.
  const redrawers = new Set();
  let redrawPending = false;
  ui.onRedraw = (fn) => { redrawers.add(fn); };
  ui.redrawAll = () => {
    redrawPending = false;
    redrawers.forEach((fn) => { try { fn(); } catch (_e) { /* wykres bez danych */ } });
  };
  // Jedno rysowanie na zdarzenie, także gdy strona sama woła ui.redrawAll() w swojej obsłudze.
  const scheduleRedraw = () => {
    if (redrawPending) return;
    redrawPending = true;
    Promise.resolve().then(() => { if (redrawPending) ui.redrawAll(); });
  };

  // ---------- Motyw ----------
  // Zapisany motyw włącza się już przy wczytaniu tego pliku, a przycisk działa także wtedy,
  // gdy skrypt strony zatrzyma się wcześniej. Ten plik stoi jednak na końcu <body>, za
  // biblioteką mapy. Żeby strona nie mignęła w motywie systemu, ten sam odczyt z pamięci
  // musi stać także w <head> pliku HTML, przed arkuszem stylów.
  const THEME_KEY = "rsar-theme";
  const root = document.documentElement;
  const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const themeListeners = new Set();
  const currentTheme = () => root.getAttribute("data-theme") || (darkQuery && darkQuery.matches ? "dark" : "light");
  const labelThemeBtn = () => {
    const btn = document.getElementById("themeBtn");
    if (btn) btn.textContent = currentTheme() === "dark" ? "Motyw jasny" : "Motyw ciemny";
  };
  const themeChanged = () => {
    labelThemeBtn();
    scheduleRedraw();
    themeListeners.forEach((fn) => fn(currentTheme()));
  };
  let themeBtnWired = false;
  const wireThemeBtn = () => {
    const btn = document.getElementById("themeBtn");
    if (!btn || themeBtnWired) return;
    themeBtnWired = true;
    btn.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem(THEME_KEY, next); } catch (_e) { /* motyw obowiązuje do zamknięcia karty */ }
      themeChanged();
    });
    labelThemeBtn();
  };
  (function startTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (_e) { /* brak dostępu do pamięci: motyw systemowy */ }
    if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
    wireThemeBtn();
    if (!themeBtnWired) document.addEventListener("DOMContentLoaded", wireThemeBtn);
    // Gdy użytkownik nie wybrał motywu sam, strona idzie za systemem. Barwy strony zmienia
    // wtedy arkusz stylów, a napis na przycisku i wykresy trzeba odświeżyć stąd.
    const onSystem = () => { if (!root.getAttribute("data-theme")) themeChanged(); };
    if (darkQuery) {
      if (darkQuery.addEventListener) darkQuery.addEventListener("change", onSystem);
      else if (darkQuery.addListener) darkQuery.addListener(onSystem);
    }
  })();
  /** onChange(motyw) jest wołane po każdej zmianie motywu: przyciskiem albo przez system. */
  ui.initTheme = (onChange) => {
    wireThemeBtn();
    labelThemeBtn();
    if (onChange) themeListeners.add(onChange);
    return currentTheme;
  };

  // ---------- Nawigacja po sekcjach ----------
  ui.initSectionNav = () => {
    const links = [...document.querySelectorAll(".sec-nav a[href^='#']")];
    if (!links.length || !("IntersectionObserver" in window)) return;
    const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
    const activeIds = new Set();
    const syncActive = () => {
      // Pierwsza w kolejności dokumentu widoczna sekcja; przewijamy wyłącznie pasek poziomy .sec-nav,
      // nigdy okno (scrollIntoView przerywał płynne przewijanie strony do mapy i powodował skoki).
      let picked = null;
      for (const [id, a] of byId) {
        if (activeIds.has(id)) { picked = a; break; }
      }
      if (!picked) return;
      links.forEach((a) => { a.classList.remove("is-active"); a.removeAttribute("aria-current"); });
      picked.classList.add("is-active");
      picked.setAttribute("aria-current", "true");
      const wrap = picked.parentElement;
      if (wrap && wrap.scrollWidth > wrap.clientWidth + 2) {
        const target = picked.offsetLeft - (wrap.clientWidth - picked.offsetWidth) / 2;
        wrap.scrollLeft = Math.max(0, Math.min(wrap.scrollWidth - wrap.clientWidth, target));
      }
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) activeIds.add(en.target.id);
        else activeIds.delete(en.target.id);
      });
      syncActive();
    }, { rootMargin: "-15% 0px -65% 0px" });
    byId.forEach((_a, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  };

  // Zapisuje wyłącznie statyczny zbiór plików z manifestu Service Workera.
  ui.registerOffline = (statusEl) => {
    const status = statusEl || document.getElementById("pwaStatus");
    const show = text => { if (status) status.textContent = text; };
    if (!("serviceWorker" in navigator)) {
      show("Ta przeglądarka nie obsługuje zapisu do pracy bez sieci.");
      return;
    }
    const ready = () => show("Kalkulator i atlas są dostępne bez sieci. Bieżące dane IMGW wymagają połączenia.");
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) show("Nowa wersja jest gotowa. Odśwież stronę po zakończeniu pracy.");
      else ready();
    });
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => { if (navigator.serviceWorker.controller) ready(); })
      .catch(() => show("Zapis do pracy bez sieci jest niedostępny."));
  };

  // "1 sprawa", "22 sprawy", "25 spraw": forms = [jeden, dwa-cztery, pięć i więcej]
  ui.plural = (n, forms) => {
    const a = Math.abs(n) % 100, b = a % 10;
    const f = n === 1 ? forms[0] : (b >= 2 && b <= 4 && !(a >= 12 && a <= 14) ? forms[1] : forms[2]);
    return `${n} ${f}`;
  };

  // ---------- Geometria ----------
  const toRad = (d) => (d * Math.PI) / 180;
  ui.haversineMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371008.8;
    const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  };
  ui.bearingDeg = (lat1, lon1, lat2, lon2) => {
    const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };
  /** Kierunek słownie, gotowy do zdania „120 m na południowy zachód”. */
  const COMPASS = ["na północ", "na północny wschód", "na wschód", "na południowy wschód", "na południe", "na południowy zachód", "na zachód", "na północny zachód"];
  ui.compassDir = (deg) => COMPASS[((Math.round(deg / 45) % 8) + 8) % 8];
  ui.distToSegmentMeters = (pLat, pLon, aLat, aLon, bLat, bLon) => {
    const cosLat = Math.cos(toRad(pLat));
    const px = (pLon - aLon) * 111320 * cosLat, py = (pLat - aLat) * 111132;
    const bx = (bLon - aLon) * 111320 * cosLat, by = (bLat - aLat) * 111132;
    const l2 = bx * bx + by * by;
    const t = l2 > 0.01 ? Math.max(0, Math.min(1, (px * bx + py * by) / l2)) : 0;
    return Math.hypot(px - t * bx, py - t * by);
  };
  /** Punkt [lat, lon] na osi rzeki dla zadanego kilometra; oś = [[lat, lon, km], ...]. Poza osią: null. */
  ui.pointOnCenterline = (cl, s) => {
    if (!cl || !cl.length || s === null || s === undefined) return null;
    if (s < cl[0][2] || s > cl[cl.length - 1][2]) return null;
    for (let i = 0; i < cl.length - 1; i++) {
      if (cl[i][2] <= s && s <= cl[i + 1][2]) {
        const f = (s - cl[i][2]) / Math.max(1e-6, cl[i + 1][2] - cl[i][2]);
        return [cl[i][0] + f * (cl[i + 1][0] - cl[i][0]), cl[i][1] + f * (cl[i + 1][1] - cl[i][1])];
      }
    }
    return null;
  };

  // ---------- Wykresy ----------
  const NS = "http://www.w3.org/2000/svg";
  const svgEl = (name, attrs, parent) => {
    const el = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach((k) => el.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(el);
    return el;
  };
  // Zachowaj powiązanie koloru SVG z motywem także na wydruku.
  const cssVar = (name) => `var(${name})`;
  const niceStep = (span, maxTicks) => {
    const steps = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
    return steps.find((s) => span / s <= maxTicks) || 1000;
  };
  // Przy braku wartości zwraca pytajnik, żeby po doklejeniu jednostki nie powstał napis „brak danych km”.
  const kmLabel = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? "?" : v < 1 ? ui.fmt(v, 2) : v < 10 ? ui.fmt(v, 1) : ui.fmt(v, 0));

  /**
   * Skala napisów wykresów względem domyślnej wielkości tekstu przeglądarki (16 px = 1).
   * Kto ustawił w przeglądarce większy tekst, dostaje większe napisy także na wykresach.
   */
  ui.fontScale = () => {
    const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return Number.isFinite(px) && px > 0 ? Math.max(0.75, Math.min(2.5, px / 16)) : 1;
  };
  // Szerokość wykresu w jednostkach rysunku. Jednostka to piksel podzielony przez skalę
  // napisów: rozmiary czcionek i odstępy wpisane niżej liczbą rosną więc razem z tekstem strony.
  const chartWidth = (host) => Math.max(240, Math.round((host.clientWidth || 600) / ui.fontScale()));

  function prepare(host, W, height, label) {
    host.classList.add("viz");
    host.innerHTML = "";
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${height}`, role: "img", "aria-label": label }, host);
    const tip = document.createElement("div");
    tip.className = "viz-tip";
    tip.hidden = true;
    host.appendChild(tip);
    return { W, svg, tip };
  }
  // Dymek nad punktem (cx, top), w całości w granicach wykresu: nie wychodzi poza ekran telefonu.
  const placeTip = (tip, text, cx, top, boxW) => {
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = "0px";
    const w = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(boxW - w, cx - w / 2)) + "px";
    tip.style.top = top + "px";
  };
  // Napis dłuższy niż miejsce jest ściskany do dostępnej szerokości, żeby nie wszedł na sąsiedni element.
  const fitText = (el, maxW) => {
    if (!el.getComputedTextLength || maxW <= 0) return;
    let w = 0;
    try { w = el.getComputedTextLength(); } catch (_e) { return; }   // wykres w ukrytym bloku: nie ma czego mierzyć
    if (w > maxW) {
      el.setAttribute("textLength", maxW.toFixed(1));
      el.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  };
  // Szerokość napisu w jednostkach rysunku. Wykres w zwiniętym albo ukrytym bloku nie ma
  // wymiarów i pomiar zwraca zero: wtedy szacunek z liczby znaków.
  const textWidth = (el, size) => {
    let w = 0;
    try { w = el.getComputedTextLength ? el.getComputedTextLength() : 0; } catch (_e) { w = 0; }
    return w > 0 ? w : el.textContent.length * size * 0.55;
  };

  /**
   * Wstęga rzeki: rzeka wyprostowana w oś kilometrów. Nad wstęgą kształt rozkładu (słupki
   * z próbki odległości), na wstędze pasmo jasne i pasmo ciemne, kreska, punkt odniesienia
   * i przegrody.
   *
   * opts: { samples, q:{q05,q25,med,q75,q95}, originKm, direction (+1 w dół rzeki, -1 w górę),
   *         (pasmo jasne: q05–q95, ciemne: q25–q75, kreska: med; pasma liczone od punktu
   *          odniesienia podaje się jako q05 = q25 = 0),
   *         shareNoun (rzeczownik w dopełniaczu do udziałów w dymku i nad wykresem; domyślnie
   *                    „przebiegów”, dla rozkładu bez symulacji np. „odnalezień w modelu”),
   *         weirs:[{dx,name}] (przegrody; pojedynczą można podać jako weir),
   *         kmSign (+1: kilometraż rośnie w dół rzeki, -1: maleje; domyślnie +1),
   *         riverEndDx (odległość w km od punktu odniesienia do końca rzeki w kierunku rysunku:
   *                     w dół rzeki do ujścia albo końca osi w danych, w górę rzeki do km 0 albo
   *                     początku osi w danych; brak = bez granicy. Granicą jest też miejsce,
   *                     w którym kilometr spadłby poniżej zera, także bez tej opcji. Za granicą
   *                     oś i dymek podają napis zamiast kilometra),
   *         riverEndLabel (krótki napis przy kresce końca, np. „km 0”, „ujście”,
   *                     „początek osi w danych”, „koniec osi w danych”),
   *         riverEndBeyond (napis dla odcinka za kreską, np. „powyżej km 0”, „za ujściem”,
   *                     „poza osią w danych”),
   *         originLabel, weir:{dx,name}|null, landmarks:[{km,label}], ariaLabel }
   *
   * Oba napisy końca, gdy są podane, idą na rysunek dosłownie. Bez nich: w dół rzeki „ujście”
   * i „za ujściem”; w górę rzeki „km 0” i „powyżej km 0” tylko wtedy, gdy granica wypada na
   * kilometrze zero, a inaczej „początek osi w danych” i „poza osią w danych”.
   */
  ui.drawCorridor = (host, opts) => {
    const H = 186;
    const { W, svg, tip } = prepare(host, chartWidth(host), H, opts.ariaLabel || "Korytarz poszukiwań na osi rzeki");
    const padL = 16, padR = 16, pw = W - padL - padR;
    const q = opts.q;
    const dir = opts.direction === -1 ? -1 : 1;
    const kmSign = opts.kmSign === -1 ? -1 : 1;
    const weirs = (Array.isArray(opts.weirs) ? opts.weirs : (opts.weir ? [opts.weir] : [])).filter((w) => w && w.dx > 0);
    const noun = typeof opts.shareNoun === "string" && opts.shareNoun.trim() ? opts.shareNoun.trim() : "przebiegów";
    let maxDx = Math.max(0.5, q.q95 * 1.25);
    // przegroda niewiele dalej niż koniec jasnego pasma też mieści się na rysunku
    weirs.forEach((w) => { if (w.dx <= q.q95 * 1.9) maxDx = Math.max(maxDx, w.dx * 1.04); });
    const x = (dx) => (dir === 1 ? padL + (dx / maxDx) * pw : padL + pw - (dx / maxDx) * pw);
    const hasKm = opts.originKm !== null && opts.originKm !== undefined && Number.isFinite(Number(opts.originKm));
    const absKm = (dx) => Number(opts.originKm) + dir * kmSign * dx;
    // Koniec kilometrażu: podana odległość do ujścia albo miejsce, w którym kilometr spada do zera
    // (w dół rzeki kilometrowanej od ujścia to jest ujście; w górę rzeki to początek kilometrażu).
    const zeroDx = hasKm && dir * kmSign === -1 ? Math.max(0, Number(opts.originKm)) : Infinity;
    const givenEnd = Number.isFinite(opts.riverEndDx) && opts.riverEndDx >= 0 ? opts.riverEndDx : Infinity;
    const endDx = Math.min(zeroDx, givenEnd);
    const offRiver = (dx) => dx > endDx + 1e-6;
    // Napisy końca. W górę rzeki kilometrowanej od ujścia kilometry rosną, więc podana granica
    // to początek osi rzeki w danych, a nie km 0: „km 0” wolno napisać tylko tam, gdzie
    // kilometr naprawdę spada do zera.
    const endAtZero = Number.isFinite(zeroDx) && zeroDx <= givenEnd + 1e-6;
    const ownText = (v) => (typeof v === "string" && v.trim() ? v.trim() : "");
    const endLabel = ownText(opts.riverEndLabel) || (dir === 1 ? "ujście" : endAtZero ? "km 0" : "początek osi w danych");
    const offLabel = ownText(opts.riverEndBeyond) || (dir === 1 ? "za ujściem" : endAtZero ? "powyżej km 0" : "poza osią w danych");
    const kmText = (dx) => (offRiver(dx) ? offLabel : hasKm ? "km " + ui.fmt(absKm(dx), 1) : "");

    // kształt rozkładu
    const nBins = Math.max(18, Math.min(56, Math.floor(pw / 9)));
    const bins = new Array(nBins).fill(0);
    let beyond = 0;
    opts.samples.forEach((s) => {
      if (s > maxDx) { beyond++; return; }
      bins[Math.min(nBins - 1, Math.floor((s / maxDx) * nBins))]++;
    });
    const peak = Math.max(1, ...bins);
    const histTop = 10, histBase = 78, bw = pw / nBins;
    const gHist = svgEl("g", {}, svg);
    // Jasne wypełnienie ma za mały kontrast z tłem, dlatego każdy kształt danych dostaje
    // ciemniejszy obrys (--water-550).
    bins.forEach((cnt, i) => {
      if (!cnt) return;
      const h = Math.max(1.5, (cnt / peak) * (histBase - histTop));
      const x0 = dir === 1 ? padL + i * bw : padL + pw - (i + 1) * bw;
      svgEl("rect", { x: (x0 + 1).toFixed(1), y: (histBase - h).toFixed(1), width: Math.max(1, bw - 2).toFixed(1), height: h.toFixed(1), rx: 2, fill: cssVar("--water-250"), stroke: cssVar("--water-550"), "stroke-width": 1 }, gHist);
    });
    svgEl("line", { x1: padL, x2: padL + pw, y1: histBase, y2: histBase, stroke: cssVar("--axis"), "stroke-width": 1 }, svg);

    // wstęga
    const rTop = 108, rH = 22;
    svgEl("rect", { x: padL, y: rTop, width: pw, height: rH, fill: cssVar("--surface-2"), stroke: cssVar("--rule-strong"), "stroke-width": 1 }, svg);
    const band = (a, b, fill, stroke) => {
      const xa = x(a), xb = x(Math.min(b, maxDx));
      const attrs = { x: Math.min(xa, xb).toFixed(1), y: rTop, width: Math.max(2, Math.abs(xb - xa)).toFixed(1), height: rH, fill };
      if (stroke) { attrs.stroke = stroke; attrs["stroke-width"] = 1; }
      svgEl("rect", attrs, svg);
    };
    band(q.q05, q.q95, cssVar("--water-100"), cssVar("--water-550"));
    band(q.q25, q.q75, cssVar("--water"));
    // mediana: ciemna kreska z jasną obwódką, żeby odcinała się od pasma w obu motywach
    svgEl("line", { x1: x(q.med), x2: x(q.med), y1: rTop - 5, y2: rTop + rH + 5, stroke: cssVar("--surface"), "stroke-width": 4 }, svg);
    svgEl("line", { x1: x(q.med), x2: x(q.med), y1: rTop - 5, y2: rTop + rH + 5, stroke: cssVar("--ink"), "stroke-width": 2 }, svg);

    // koniec kilometrażu: część rysunku za nim jest przygaszona, bo model nie zna tego odcinka
    if (endDx < maxDx) {
      const xe = x(endDx), xFar = x(maxDx);
      svgEl("rect", { x: Math.min(xe, xFar).toFixed(1), y: histTop, width: Math.abs(xFar - xe).toFixed(1), height: rTop + rH - histTop, fill: cssVar("--surface"), opacity: 0.6 }, svg);
      svgEl("line", { x1: xe, x2: xe, y1: histTop, y2: rTop + rH + 6, stroke: cssVar("--ink"), "stroke-width": 1.5, "stroke-dasharray": "4 3" }, svg);
      // Podpis kreski stoi po stronie punktu odniesienia. Dłuższy napis, który się tam nie mieści,
      // przechodzi na drugą stronę kreski, jeśli tam jest więcej miejsca; w ostateczności jest ściskany.
      const endText = svgEl("text", { y: histTop + 18, "font-size": 12, class: "t-ink" }, svg);
      endText.textContent = endLabel;
      const need = textWidth(endText, 12);
      const roomLeft = xe - 5, roomRight = W - xe - 5;
      let left = dir === 1;
      if ((left ? roomLeft : roomRight) < need && (left ? roomRight > roomLeft : roomLeft > roomRight)) left = !left;
      endText.setAttribute("x", left ? xe - 5 : xe + 5);
      endText.setAttribute("text-anchor", left ? "end" : "start");
      fitText(endText, left ? roomLeft : roomRight);
    }

    // punkt odniesienia (wejście albo znalezisko)
    const xo = x(0);
    svgEl("path", { d: `M${xo - 6},${rTop - 12} L${xo + 6},${rTop - 12} L${xo},${rTop - 1} Z`, fill: cssVar("--ink") }, svg);
    svgEl("text", { x: xo + (dir === 1 ? 10 : -10), y: rTop - 6, "text-anchor": dir === 1 ? "start" : "end", "font-size": 12, class: "t-ink" }, svg).textContent = opts.originLabel || "wejście";

    // przegrody poprzeczne: kreska przy każdej, podpis tylko przy najbliższej (kolejne by się nakładały)
    weirs.filter((w) => w.dx <= maxDx).sort((a, b) => a.dx - b.dx).forEach((w, i) => {
      const xw = x(w.dx);
      svgEl("line", { x1: xw, x2: xw, y1: rTop - 14, y2: rTop + rH + 6, stroke: cssVar("--crit"), "stroke-width": 3 }, svg);
      if (i === 0) svgEl("text", { x: xw + (dir === 1 ? -6 : 6), y: rTop - 18, "text-anchor": dir === 1 ? "end" : "start", "font-size": 12, class: "t-ink" }, svg).textContent = "zapora / jaz";
    });
    // punkty orientacyjne
    (opts.landmarks || []).forEach((lm) => {
      const dx = dir * kmSign * (lm.km - opts.originKm);
      if (dx <= 0 || dx > maxDx) return;
      svgEl("line", { x1: x(dx), x2: x(dx), y1: rTop + rH, y2: rTop + rH + 7, stroke: cssVar("--ink-2"), "stroke-width": 1.5 }, svg);
    });

    // oś: odległość i kilometr rzeki
    const maxTicks = W < 420 ? 4 : W < 760 ? 6 : 9;
    const step = niceStep(maxDx, maxTicks);
    // Kilometr rzeki stoi tylko pod kreskami przed końcem rzeki. Odcinek za końcem dostaje jeden
    // wspólny napis (niżej), bo napis powtarzany pod każdą kreską nachodziłby sam na siebie.
    let kmEdge = null;   // krawędź ostatniego podpisu kilometra od strony końca rzeki
    for (let v = 0; v <= maxDx + 1e-9; v += step) {
      const xt = x(v);
      svgEl("line", { x1: xt, x2: xt, y1: rTop + rH, y2: rTop + rH + 5, stroke: cssVar("--axis"), "stroke-width": 1 }, svg);
      const anchor = Math.abs(xt - padL) < 14 ? "start" : Math.abs(xt - (padL + pw)) < 14 ? "end" : "middle";
      svgEl("text", { x: xt, y: rTop + rH + 20, "text-anchor": anchor, "font-size": 12 }, svg).textContent = (v === 0 ? "0" : (dir === 1 ? "+" : "−") + kmLabel(v)) + " km";
      if (offRiver(v) || !hasKm) continue;
      const kmEl = svgEl("text", { x: xt, y: rTop + rH + 35, "text-anchor": anchor, "font-size": 11 }, svg);
      kmEl.textContent = kmText(v);
      // jaka część napisu leży po stronie końca rzeki: zależy od zakotwiczenia i kierunku rysunku
      const towardEnd = anchor === "middle" ? 0.5 : (anchor === "start") === (dir === 1) ? 1 : 0;
      kmEdge = xt + dir * towardEnd * textWidth(kmEl, 11);
    }
    if (endDx < maxDx) {
      const xe = x(endDx);
      const near = kmEdge === null ? xe + dir * 6 : dir === 1 ? Math.max(xe + 6, kmEdge + 10) : Math.min(xe - 6, kmEdge - 10);
      const far = dir === 1 ? W : 0;
      const room = Math.abs(far - near);
      const offEl = svgEl("text", { x: ((near + far) / 2).toFixed(1), y: rTop + rH + 35, "text-anchor": "middle", "font-size": 11 }, svg);
      offEl.textContent = offLabel;
      const need = textWidth(offEl, 11);
      // Za mało miejsca nawet po ściśnięciu: napis zostaje w dymku i przy kresce końca.
      if ((dir === 1 ? far > near : far < near) && room >= need * 0.7) fitText(offEl, room);
      else svg.removeChild(offEl);
    }
    if (beyond > 0) {
      const share = (beyond / opts.samples.length) * 100;
      svgEl("text", { x: dir === 1 ? padL + pw : padL, y: histTop + 4, "text-anchor": dir === 1 ? "end" : "start", "font-size": 11 }, svg)
        .textContent = `${ui.fmt(share, 1)}% ${noun} dalej niż ${kmLabel(maxDx)} km`;
    }

    // warstwa odczytu: udział rozkładu bliżej niż wskazany punkt
    const sorted = [...opts.samples].sort((a, b) => a - b);
    const cross = svgEl("line", { y1: histTop, y2: rTop + rH, stroke: cssVar("--ink"), "stroke-width": 1, visibility: "hidden" }, svg);
    const hit = svgEl("rect", { x: padL, y: 0, width: pw, height: rTop + rH + 8, fill: "transparent" }, svg);
    const show = (clientX) => {
      const box = svg.getBoundingClientRect();
      const px = ((clientX - box.left) / box.width) * W;
      const frac = Math.max(0, Math.min(1, dir === 1 ? (px - padL) / pw : (padL + pw - px) / pw));
      const dx = frac * maxDx;
      let lo = 0, hi = sorted.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= dx) lo = mid + 1; else hi = mid; }
      cross.setAttribute("x1", x(dx)); cross.setAttribute("x2", x(dx)); cross.setAttribute("visibility", "visible");
      const where = kmText(dx);
      placeTip(tip, `${kmLabel(dx)} km od punktu odniesienia${where ? ` (${where})` : ""}: ${ui.fmt((lo / sorted.length) * 100, 0)}% ${noun} bliżej`,
        (x(dx) / W) * box.width, (histTop / H) * box.height, box.width);
    };
    hit.addEventListener("pointermove", (e) => show(e.clientX));
    hit.addEventListener("pointerdown", (e) => show(e.clientX));
    hit.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
  };

  /**
   * Wykres przedziałów: jeden wiersz = jedna sprawa. Pasek = przedział 90% modelu,
   * kreska = mediana modelu, kropka = miejsce faktycznego odnalezienia (pełna, gdy
   * mieści się w przedziale; pusta, gdy poza nim). Oś logarytmiczna.
   *
   * rows: [{ id, title, lo, hi, med, obs, inside }]
   */
  ui.drawIntervals = (host, rows, opts) => {
    opts = opts || {};
    const n = rows.length;
    const rowH = n <= 60 ? 9 : n <= 120 ? 6 : 4;
    const top = 30, bottom = 30;
    const H = top + bottom + Math.max(1, n) * rowH;
    const { W, svg, tip } = prepare(host, chartWidth(host), H, opts.ariaLabel || "Przedziały modelu i miejsca odnalezienia");
    const padL = 12, padR = 16, pw = W - padL - padR;
    const FLOOR = 0.05;
    const hiMax = Math.max(10, ...rows.map((r) => Math.max(r.hi, r.obs)));
    const lmin = Math.log10(FLOOR), lmax = Math.log10(hiMax * 1.15);
    const x = (v) => padL + ((Math.log10(Math.max(FLOOR, v)) - lmin) / (lmax - lmin)) * pw;
    const ticks = [0.1, 1, 10, 100, 1000].filter((t) => Math.log10(t) <= lmax);
    ticks.forEach((t) => {
      svgEl("line", { x1: x(t), x2: x(t), y1: top - 4, y2: H - bottom + 4, stroke: cssVar("--grid"), "stroke-width": 1 }, svg);
      [top - 10, H - bottom + 18].forEach((yy) => {
        svgEl("text", { x: x(t), y: yy, "text-anchor": "middle", "font-size": 12 }, svg).textContent = (t < 1 ? ui.fmt(t, 1) : ui.fmt(t, 0)) + " km";
      });
    });
    const sorted = [...rows].sort((a, b) => a.obs - b.obs);
    const g = svgEl("g", {}, svg);
    const marks = [];
    const barH = Math.max(2, rowH - 2);
    sorted.forEach((r, i) => {
      const y = top + i * rowH + rowH / 2;
      // pasek przedziału: jasne wypełnienie z ciemniejszym obrysem (kontrast z tłem)
      svgEl("rect", {
        x: x(r.lo).toFixed(1), y: (y - barH / 2).toFixed(1), width: Math.max(1, x(r.hi) - x(r.lo)).toFixed(1), height: barH,
        fill: cssVar("--water-250"), stroke: cssVar("--water-550"), "stroke-width": barH >= 4 ? 1 : 0.5
      }, g);
      svgEl("line", { x1: x(r.med), x2: x(r.med), y1: y - rowH / 2 + 0.5, y2: y + rowH / 2 - 0.5, stroke: cssVar("--ink"), "stroke-width": 1.5 }, g);
      const rad = Math.max(2.2, Math.min(4, rowH / 2 + 0.6));
      const dot = svgEl("circle", {
        cx: x(r.obs), cy: y, r: rad,
        fill: r.inside ? cssVar("--observed") : cssVar("--surface"),
        stroke: r.inside ? cssVar("--surface") : cssVar("--observed"),
        "stroke-width": r.inside ? 1 : 1.6
      }, g);
      marks.push({ r, y, dot });
    });
    const hl = svgEl("rect", { x: padL, width: pw, height: rowH, fill: cssVar("--ink"), opacity: 0.12, visibility: "hidden" }, svg);
    const hit = svgEl("rect", { x: 0, y: top, width: W, height: Math.max(1, n) * rowH, fill: "transparent" }, svg);
    const show = (clientX, clientY) => {
      const box = svg.getBoundingClientRect();
      const py = ((clientY - box.top) / box.height) * H;
      const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor((py - top) / rowH)));
      const m = marks[idx];
      if (!m) return;
      hl.setAttribute("y", top + idx * rowH); hl.setAttribute("visibility", "visible");
      placeTip(tip, `${m.r.title}. Odnaleziono ${kmLabel(m.r.obs)} km od wejścia; model: mediana ${kmLabel(m.r.med)} km, przedział 90%: ${kmLabel(m.r.lo)}–${kmLabel(m.r.hi)} km (${m.r.inside ? "w przedziale" : "poza przedziałem"}).`,
        clientX - box.left, ((top + idx * rowH) / H) * box.height - 4, box.width);
    };
    hit.addEventListener("pointermove", (e) => show(e.clientX, e.clientY));
    hit.addEventListener("pointerdown", (e) => show(e.clientX, e.clientY));
    hit.addEventListener("pointerleave", () => { tip.hidden = true; hl.setAttribute("visibility", "hidden"); });
  };

  /**
   * Słupki porównawcze na wspólnej skali: [{label, value, note, emphasis, lo, hi, ref}].
   * lo i hi: przedział niepewności wartości (cienka linia z ogranicznikami); ref: wartość
   * odniesienia dla tego jednego słupka (przerywana kreska).
   * Na wąskim wykresie (telefon, duży tekst) etykieta i dopisek stoją nad słupkiem,
   * a słupek zajmuje całą szerokość; inaczej etykiety wchodziłyby na słupki.
   */
  ui.drawBars = (host, items, opts) => {
    opts = opts || {};
    const W0 = chartWidth(host);
    const stacked = W0 < 480;
    const rowH = stacked ? 58 : 34, top = 6;
    const H = top + items.length * rowH + 22;
    const { W, svg } = prepare(host, W0, H, opts.ariaLabel || "Porównanie");
    const labelW = stacked ? 0 : Math.min(230, Math.max(120, W * 0.42)), padR = 64;
    const pw = W - labelW - padR;
    const textW = stacked ? W : labelW - 8;
    const max = opts.max || Math.max(...items.map((d) => d.value)) * 1.05;
    items.forEach((d, i) => {
      const y = top + i * rowH, yb = stacked ? y + 30 : y;
      const t = svgEl("text", { x: 0, y: y + 15, "font-size": 13, class: "t-ink" }, svg);
      t.textContent = d.label;
      if (d.emphasis) t.setAttribute("font-weight", 700);
      fitText(t, textW);
      if (d.note) {
        const nt = svgEl("text", { x: 0, y: y + 29, "font-size": 11 }, svg);
        nt.textContent = d.note;
        fitText(nt, textW);
      }
      const w = Math.max(2, (d.value / max) * pw);
      svgEl("path", { d: `M${labelW},${yb + 5} h${w - 4} a4,4 0 0 1 4,4 v8 a4,4 0 0 1 -4,4 h${-(w - 4)} Z`, fill: d.emphasis ? cssVar("--water") : cssVar("--axis") }, svg);
      const hasCi = Number.isFinite(d.lo) && Number.isFinite(d.hi);
      const xOf = (v) => labelW + (Math.max(0, Math.min(max, v)) / max) * pw;
      if (Number.isFinite(d.ref)) {
        svgEl("line", { x1: xOf(d.ref), x2: xOf(d.ref), y1: yb + 1, y2: yb + 25, stroke: cssVar("--ink-2"), "stroke-width": 1.5, "stroke-dasharray": "4 3" }, svg);
      }
      if (hasCi) {
        const yc = yb + 13;
        svgEl("line", { x1: xOf(d.lo), x2: xOf(d.hi), y1: yc, y2: yc, stroke: cssVar("--ink"), "stroke-width": 1.5 }, svg);
        [d.lo, d.hi].forEach((v) => svgEl("line", { x1: xOf(v), x2: xOf(v), y1: yc - 4, y2: yc + 4, stroke: cssVar("--ink"), "stroke-width": 1.5 }, svg));
      }
      svgEl("text", { x: Math.max(labelW + w, hasCi ? xOf(d.hi) : 0, Number.isFinite(d.ref) ? xOf(d.ref) : 0) + 6, y: yb + 18, "font-size": 13, class: "t-ink", "font-weight": 650 }, svg).textContent = opts.format ? opts.format(d.value) : d.value;
    });
    // Linie pionowe (początek skali i wartość odniesienia): w układzie piętrowym tylko na
    // wysokości słupków, żeby nie przecinały napisów nad nimi.
    const bottom = top + items.length * rowH;
    const spans = stacked ? items.map((_d, i) => [top + i * rowH + 32, top + i * rowH + 54]) : [[top, bottom]];
    spans.forEach(([y1, y2]) => svgEl("line", { x1: labelW, x2: labelW, y1, y2, stroke: cssVar("--axis"), "stroke-width": 1 }, svg));
    if (opts.reference) {
      const xr = labelW + (opts.reference.value / max) * pw;
      spans.forEach(([y1, y2], i) => svgEl("line", { x1: xr, x2: xr, y1, y2: i === spans.length - 1 ? bottom + 4 : y2, stroke: cssVar("--ink-2"), "stroke-width": 1.5, "stroke-dasharray": "6 4" }, svg));
      svgEl("text", { x: xr, y: H - 4, "text-anchor": xr > W - 120 ? "end" : "middle", "font-size": 11 }, svg).textContent = opts.reference.label;
    }
  };

  // Ponowne rysowanie po zmianie szerokości okna (zmianę motywu obsługuje sekcja „Motyw”).
  let rt = null;
  let lastW = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(rt);
    rt = setTimeout(ui.redrawAll, 150);
  });
})();
