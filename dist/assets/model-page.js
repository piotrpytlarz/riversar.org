/*
 * River-SAR 2.0. Kalkulator, mechanizm modelu i zbiorcze wyniki walidacji.
 * Geometria koryta służy wyłącznie do obliczeń z przegrodami i eksportu GPX.
 */
(function () {
  "use strict";
  const RSAR = window.RSAR || {};
  const ui = RSAR.ui, engine = RSAR.engine;
  const MODEL = RSAR.data && RSAR.data.model;
  if (!ui || !engine || !MODEL) {
    // Bez pliku danych, silnika albo warstwy wspólnej strona nie może nic policzyć.
    // Mówi o tym wprost, zamiast zostawiać napisy „Łączenie…” i puste pola.
    const box = document.getElementById("opResultContainer");
    const live = document.getElementById("opImgwLiveStatus"), pwa = document.getElementById("pwaStatus");
    if (box) box.innerHTML = '<p class="note note-stop">Nie udało się wczytać plików kalkulatora (brak sieci albo niepełny zapis do pracy bez sieci). Odśwież stronę po odzyskaniu połączenia.</p>';
    if (live) live.textContent = "";
    if (pwa) pwa.textContent = "";
    return;
  }
  const WISLA = (RSAR.data.rivers && RSAR.data.rivers.wisla) || null;
  const { fmt, esc } = ui;
  const $ = (id) => document.getElementById(id);

  ui.initTheme(() => ui.redrawAll());
  ui.initSectionNav();
  ui.registerOffline($("pwaStatus"));

  // =====================================================================
  // 1. KALKULATOR
  // =====================================================================
  const sites = MODEL.operational_bridges || [];
  const els = {
    form: $("opForm"), site: $("opBridgeSelect"), q: $("opFlowQ"), tw: $("opTempW"), err: $("opInputError"),
    status: $("opImgwLiveStatus"), refresh: $("opImgwRefreshBtn"),
    fwdBtn: $("opModeForwardBtn"), bwdBtn: $("opModeBackwardBtn"),
    fwdPanel: $("opForwardControls"), bwdPanel: $("opBackwardControls"),
    hours: $("opElapsedHours"),
    recKm: $("opBwdRecKm"), days: $("opBwdDays"),
    out: $("opResultContainer"), reading: $("opReadingNote")
  };
  let opMode = "forward";
  let liveById = {};
  let lastForward = null;
  // Skąd pochodzą warunki w polach: live (oba pomiary), partial (część), reference (żaden),
  // manual (wpisane ręcznie).
  let hydroSource = "reference";
  let hydroDetail = "";
  let userTouched = false;
  let currentRibbon = null;
  if (els.form) els.form.addEventListener("submit", (e) => e.preventDefault());

  const SEASONAL_TW = { 1: 1.8, 2: 2.2, 3: 5.5, 4: 10.5, 5: 16.5, 6: 20.0, 7: 21.5, 8: 21.0, 9: 16.5, 10: 11.0, 11: 6.0, 12: 2.5 };
  const siteById = (id) => sites.find((s) => s.id === id) || sites[0];

  function fillSites() {
    const rivers = [...new Set(sites.map((s) => s.river))];
    els.site.innerHTML = rivers.map((r) =>
      `<optgroup label="${esc(r)}">` + sites.filter((s) => s.river === r).map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("") + "</optgroup>"
    ).join("");
    const cnt = $("mdSiteCount");
    if (cnt) cnt.textContent = `${ui.plural(sites.length, ["most", "mosty", "mostów"])} na ${rivers.length} rzekach`;
    const kick = $("opSiteCount");
    if (kick) kick.textContent = `${ui.plural(sites.length, ["miejsce", "miejsca", "miejsc"])} na ${rivers.length} rzekach`;
  }

  // Odczyt IMGW liczy się tylko wtedy, gdy stacja leży na tej samej rzece co miejsce.
  // Lista stacji w danych bywała błędna, a odczyt z dopływu podpisany „pomiar” wprowadza w błąd.
  const riverKey = (name) => String(name || "").trim().toLowerCase();
  const onSiteRiver = (site, x) => (x && riverKey(x.rzeka) === riverKey(site.river) ? x : null);
  // Odczyt bez daty albo starszy niż 48 godzin nie jest dla strony pomiarem. To ten sam próg co
  // w Workerze (src/index.ts, MAX_AGE_H), który starsze wartości oddaje jako null. Strona sprawdza
  // wiek jeszcze raz, bo odczyt pobrany wcześniej zostaje w pamięci karty, gdy odświeżenie się nie uda.
  // IMGW podaje czas bez strefy i nie potwierdzono, czy to czas polski, czy UTC. Worker liczy go
  // jak UTC, przeglądarka jak czas urządzenia; na urządzeniu z czasem polskim oba rachunki różnią
  // się najwyżej o 2 godziny. Stąd zapas 3 godzin: strona nie odrzuci odczytu, który Worker
  // uznał za świeży.
  const MAX_AGE_H = 48, ZONE_MARGIN_H = 3;
  const isFresh = (iso) => {
    const t = Date.parse(String(iso || "").replace(" ", "T"));
    return Number.isFinite(t) && Date.now() - t < (MAX_AGE_H + ZONE_MARGIN_H) * 36e5;
  };
  // "2026-12-24 10:00:00" -> "24.12.2026, godz. 10:00"
  const stamp = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(iso || ""));
    return m ? `${m[3]}.${m[2]}.${m[1]}${m[4] ? `, godz. ${m[4]}:${m[5]}` : ""}` : String(iso || "");
  };
  const hasValue = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

  function applyHydro(site) {
    const st = onSiteRiver(site, liveById[site.imgw_id]);
    const stT = onSiteRiver(site, liveById[site.imgw_temp_id]) || st;
    const other = !st && liveById[site.imgw_id] ? liveById[site.imgw_id] : null;

    let q = site.q_ref, qKind = "ref", qHow = "wartość odniesienia dla tego miejsca, nie pomiar";
    if (st && hasValue(st.przeplyw_m3s) && Number(st.przeplyw_m3s) > 2 && isFresh(st.przeplyw_data)) {
      q = Math.round(Number(st.przeplyw_m3s)); qKind = "live";
      qHow = `pomiar ze stacji ${st.stacja}, ${stamp(st.przeplyw_data)}`;
    } else if (st && hasValue(st.stan_cm) && site.h_ref > 0 && isFresh(st.stan_data)) {
      q = Math.max(8, Math.round(site.q_ref * Math.pow(Math.max(30, Number(st.stan_cm)) / site.h_ref, 1.45)));
      qKind = "stage";
      qHow = `przeliczenie ze stanu wody (${st.stan_cm} cm, stacja ${st.stacja}, ${stamp(st.stan_data)}), nie pomiar przepływu; przy niskich stanach może zaniżać przepływ nawet o jedną trzecią, więc lepiej wpisać wartość z pomiaru`;
    } else if (st && st.przeplyw_data) {
      qHow += ` (ostatni odczyt przepływu ze stacji ${st.stacja}: ${stamp(st.przeplyw_data)})`;
    }

    let tw, twLive = false, twHow;
    if (stT && hasValue(stT.temp_c) && isFresh(stT.temp_data)) {
      // odczyt poniżej zera (lód przy czujniku) nie może zablokować kalkulatora
      tw = Math.min(30, Math.max(0, Number(stT.temp_c))); twLive = true;
      twHow = `pomiar ze stacji ${stT.stacja}, ${stamp(stT.temp_data)}`;
    } else {
      tw = SEASONAL_TW[new Date().getMonth() + 1] || 12.0;
      twHow = "średnia dla miesiąca, nie pomiar" + (stT && stT.temp_data ? ` (ostatni odczyt temperatury ze stacji ${stT.stacja}: ${stamp(stT.temp_data)})` : "");
    }

    els.q.value = String(q);
    els.tw.value = fmt(tw, 1);
    userTouched = false;
    hydroSource = qKind === "live" && twLive ? "live" : (qKind !== "ref" || twLive ? "partial" : "reference");
    hydroDetail = [
      qKind === "live" ? null : (qKind === "stage" ? "przepływ przeliczony ze stanu wody" : "przepływ: wartość odniesienia"),
      twLive ? null : "temperatura: średnia dla miesiąca"
    ].filter(Boolean).join("; ");

    const head = hydroSource === "live"
      ? `<span class="kind kind-measured">pomiar</span> IMGW-PIB.`
      : (hydroSource === "partial"
        ? `<span class="kind kind-measured">pomiar</span> <span class="kind kind-hypothesis">założenie</span> IMGW-PIB podaje tylko część wartości.`
        : `<span class="kind kind-hypothesis">założenie</span> Brak bieżących danych IMGW-PIB dla tego miejsca.`);
    els.status.innerHTML = head +
      (other ? ` Stacja przypisana do tego miejsca (${esc(other.stacja)}) leży na innej rzece (${esc(other.rzeka)}), więc strona nie używa jej odczytu.` : "") +
      ` Przepływ: ${esc(qHow)}. Temperatura wody: ${esc(twHow)}.` +
      (st && st.lod ? ` <strong>IMGW zgłasza na stacji ${esc(st.stacja)} zjawiska lodowe${st.lod_data ? " (odczyt " + esc(stamp(st.lod_data)) + ")" : ""}. Model nie obejmuje rzeki pod lodem.</strong>` : "") +
      (hydroSource === "live" ? "" : " Wpisz własne wartości, jeśli je znasz.");
  }

  const MAX_DAYS = 3650;
  function readInputs(site) {
    const problems = [], bad = new Set();
    const flag = (el, text) => { problems.push(text); bad.add(el); };
    const q = ui.readNumber(els.q);
    const tw = ui.readNumber(els.tw);
    if (q === null || q <= 0) flag(els.q, "Przepływ musi być liczbą większą od zera.");
    if (tw === null || tw < 0 || tw > 30) flag(els.tw, "Temperatura wody musi być liczbą od 0 do 30 °C.");
    let recKm = null, days = null;
    if (opMode === "backward") {
      recKm = ui.readNumber(els.recKm);
      days = ui.readNumber(els.days);
      const top = kmLimit(site);
      if (recKm === null || recKm < 0) flag(els.recKm, "Podaj kilometr rzeki, na którym dokonano znaleziska.");
      else if (top && recKm > top.km + (top.exact ? 0 : 25)) flag(els.recKm, `Na tej rzece kilometraż kończy się ${top.exact ? "na" : "około"} km ${fmt(top.km, top.exact ? 1 : 0)}. Podaj kilometr z tego zakresu.`);
      if (days === null || days <= 0 || days > MAX_DAYS) flag(els.days, `Czas w wodzie musi być liczbą dób większą od zera (najwyżej ${MAX_DAYS}).`);
    }
    els.err.hidden = problems.length === 0;
    els.err.textContent = problems.join(" ");
    [els.q, els.tw, els.recKm, els.days].forEach((el) => {
      if (bad.has(el)) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
    });
    return problems.length ? null : { q, tw, recKm, days };
  }

  // "po 2 dobach", "po 1 dobie", "po 3,5 doby", "po 12 godzinach"
  const afterDays = (d) => (Number.isInteger(d) ? (d === 1 ? "1 dobie" : `${d} dobach`) : `${fmt(d, 1)} doby`);
  // "12 godzin", "1 doba", "2 doby", "14 dób"
  const elapsedLabel = (h) => (h >= 24 && h % 24 === 0 ? ui.plural(h / 24, ["doba", "doby", "dób"]) : ui.plural(h, ["godzina", "godziny", "godzin"]));
  // zawsze po słowie „około”: "około 3,4 doby", "około 43 dób", "około 102 dób"
  const daysText = (d) => (d >= 20 ? `${Math.round(d)} dób` : `${fmt(d, 1)} doby`);
  // zakres liczb: półpauza bez spacji, mniejszy kilometr pierwszy
  const kmRange = (a, b) => `km ${fmt(Math.min(a, b), 1)}–${fmt(Math.max(a, b), 1)}`;
  // Kilometraż rzeki nie zawsze rośnie z nurtem. Wisła i Odra są kilometrowane od góry,
  // Warta, San, Narew, Bug i Dunajec od ujścia. Każde przeliczenie odległości w dół rzeki
  // na kilometr przechodzi przez tę jedną funkcję (dx > 0: w dół rzeki, dx < 0: w górę).
  const kmSignOf = (site) => (site.km_downstream_sign === -1 ? -1 : 1);
  const kmAt = (site, fromKm, dx) => fromKm + kmSignOf(site) * dx;
  const kmDirNote = (site) => (kmSignOf(site) === -1 ? "Na tej rzece kilometraż liczy się od ujścia, więc w dół rzeki numery kilometrów maleją." : "");

  // Koniec rzeki. Kalkulator nie zna odcinka poniżej ujścia ani powyżej początku osi,
  // więc nie podaje kilometrów, których rzeka nie ma (ujemnych albo większych niż jej długość).
  const axisOf = (site) => {
    const mr = MODEL.multiriver_explorer && MODEL.multiriver_explorer[site.river];
    return mr && Array.isArray(mr.centerline) && mr.centerline.length >= 2 && Number.isFinite(site.osm_s0_km) ? mr.centerline : null;
  };
  // Odległość w dół rzeki od miejsca do ujścia. exact: z kilometrażu; inaczej z długości osi w danych.
  function riverEnd(site) {
    if (kmSignOf(site) === -1) return { dx: site.km, exact: true };                    // kilometraż od ujścia: do km 0
    if (Number.isFinite(site.mouth_km) && site.mouth_km > site.km) return { dx: site.mouth_km - site.km, exact: true };
    const cl = axisOf(site);                                                           // brak pola mouth_km w danych
    const d = cl ? cl[cl.length - 1][2] - site.osm_s0_km : null;
    return d !== null && d > 0 ? { dx: d, exact: false } : null;
  }
  // Największy kilometr, jaki ma ta rzeka (do sprawdzenia wpisanego kilometra znaleziska).
  function kmLimit(site) {
    if (kmSignOf(site) === 1) {
      const end = riverEnd(site);
      return end ? { km: site.km + end.dx, exact: end.exact } : null;
    }
    return axisOf(site) ? { km: site.km + site.osm_s0_km, exact: false } : null;      // początek osi w danych
  }
  // Odległość w górę rzeki od kilometra znaleziska do początku rzeki (km 0 albo początek osi w danych).
  function upstreamRoom(site, recKm) {
    if (kmSignOf(site) === 1) return recKm;
    const top = kmLimit(site);
    return top ? Math.max(0, top.km - recKm) : null;
  }

  // Oś koryta w danych ma własną miarę odległości. Jej przesunięcie względem kilometrażu urzędowego
  // zmienia się wzdłuż rzeki (na Wiśle od 70 do 89 km), więc przeliczenie opiera się na miejscach
  // z listy kalkulatora: między dwoma miejscami interpolacja, poza nimi stałe przesunięcie.
  function axisKm(site, s) {
    const anchors = sites.filter((x) => x.river === site.river && Number.isFinite(x.osm_s0_km)).sort((a, z) => a.osm_s0_km - z.osm_s0_km);
    if (!anchors.length) return null;
    for (let i = 0; i + 1 < anchors.length; i++) {
      const a = anchors[i], b = anchors[i + 1];
      if (s >= a.osm_s0_km && s <= b.osm_s0_km && b.osm_s0_km > a.osm_s0_km) return a.km + ((s - a.osm_s0_km) / (b.osm_s0_km - a.osm_s0_km)) * (b.km - a.km);
    }
    const e = s < anchors[0].osm_s0_km ? anchors[0] : anchors[anchors.length - 1];
    return kmAt(e, e.km, s - e.osm_s0_km);
  }
  // Typ przegrody z nazwy w konfiguracji miejsca: zapora (piętrzy zbiornik) albo jaz lub stopień wodny.
  // Model przyjmuje dla każdego typu inną skuteczność zatrzymywania.
  const typeFromName = (name) => (/zapora|zbiornik/i.test(String(name || "")) ? "zapora" : "jaz");
  // Zapory i jazy z konfiguracji miejsc na danej rzece: kilometr urzędowy, nazwa i typ.
  function configWeirs(river) {
    const named = [];
    sites.filter((x) => x.river === river && x.weir_dx).forEach((x) => {
      const km = kmAt(x, x.km, x.weir_dx);
      if (!named.some((n) => Math.abs(n.km - km) < 0.5)) named.push({ km, label: String(x.weir_name || "zapora lub jaz").split(" (km")[0], named: Boolean(x.weir_name), type: typeFromName(x.weir_name), exact: true });
    });
    return named;
  }
  // Obiekt z mapy koryta nie dalej niż 3 km od zapory z konfiguracji to ta sama budowla.
  const SAME_WEIR_KM = 3;
  const UNNAMED_WEIR = /^(WEIR|DAM) km/;
  // Nazwa z konfiguracji dla obiektu z mapy koryta (s: odległość wzdłuż osi w danych); null, gdy brak.
  function configWeirName(river, s) {
    const anchor = sites.find((x) => x.river === river && Number.isFinite(x.osm_s0_km));
    const km = anchor ? axisKm(anchor, s) : null;
    if (km === null) return null;
    const hit = configWeirs(river).filter((n) => n.named && Math.abs(n.km - km) <= SAME_WEIR_KM).sort((a, z) => Math.abs(a.km - km) - Math.abs(z.km - km))[0];
    return hit ? hit.label : null;
  }
  // Wszystkie przegrody na rzece wybranego miejsca: najpierw te z konfiguracji miejsc (kilometr urzędowy
  // i nazwa), potem pozostałe z mapy koryta (położenie przybliżone). Z mapy bierze się obiekty tą samą
  // regułą co w teście modelu: bez leżących na samym końcu osi rzeki.
  const MAP_TAIL_KM = 0.5, BARRIER_GAP_KM = 0.08;
  function riverBarriers(site) {
    const named = configWeirs(site.river);
    const rd = MODEL.multiriver_explorer && MODEL.multiriver_explorer[site.river];
    const cl = rd && Array.isArray(rd.centerline) && rd.centerline.length >= 2 ? rd.centerline : null;
    const total = cl ? cl[cl.length - 1][2] : Infinity;
    const mapped = ((rd && rd.weirs) || [])
      .filter((w) => w.s < total - MAP_TAIL_KM)
      .map((w) => ({ km: axisKm(site, w.s), label: UNNAMED_WEIR.test(w.nm) ? (w.tp === "dam" ? "zapora bez nazwy w danych" : "jaz lub próg bez nazwy w danych") : w.nm, type: w.tp === "dam" ? "zapora" : "jaz", exact: false }))
      .filter((w) => w.km !== null && !named.some((n) => Math.abs(n.km - w.km) <= SAME_WEIR_KM));   // ta sama budowla co w konfiguracji
    return [...named, ...mapped];
  }
  // Przegrody poniżej miejsca wejścia, z odległością w dół rzeki według kilometrażu.
  function barriersBelow(site) {
    return riverBarriers(site).map((w) => ({ ...w, dKm: kmSignOf(site) * (w.km - site.km) }))
      .filter((w) => w.dKm > BARRIER_GAP_KM).sort((a, z) => a.dKm - z.dKm);
  }
  // Przegrody powyżej znaleziska, nie dalej niż reach km.
  function weirsAbove(site, recKm, reach) {
    return riverBarriers(site).map((w) => ({ ...w, up: kmSignOf(site) * (recKm - w.km) }))
      .filter((w) => w.up > BARRIER_GAP_KM && w.up <= reach).sort((a, z) => a.up - z.up);
  }

  // Zakres warunków w sprawach uczących (zapisany razem z parametrami modelu). Poza nim model liczy,
  // ale nie ma oparcia w danych, więc strona mówi o tym wprost.
  function rangeNote(tDays, tw, q) {
    const z = engine.PARAMS.strojenie && engine.PARAMS.strojenie.zakres;
    if (!z) return "";
    const out = [];
    if (tDays !== null && tDays > z.t_doby[1]) out.push(`czas (${daysText(tDays)}) jest dłuższy niż w którejkolwiek sprawie, na której zbudowano model (najdłuższy: ${fmt(z.t_doby[1], 0)} dób)`);
    if (tw < z.tw_c[0] || tw > z.tw_c[1]) out.push(`temperatura wody ${fmt(tw, 1)} °C leży poza zakresem tych spraw (od ${fmt(z.tw_c[0], 1)} do ${fmt(z.tw_c[1], 1)} °C)`);
    if (q < z.q_m3s[0] || q > z.q_m3s[1]) out.push(`przepływ ${fmt(q, 0)} m³/s leży poza zakresem tych spraw (od ${fmt(z.q_m3s[0], 0)} do ${fmt(z.q_m3s[1], 0)} m³/s)`);
    if (!out.length) return "";
    const txt = out.join("; ");
    return `<p class="note note-stop" style="margin-top:0.75rem;"><strong>Poza zakresem danych.</strong> ${txt.charAt(0).toUpperCase() + txt.slice(1)}. Dla takich warunków wynik jest przedłużeniem modelu poza dane, a nie wnioskiem z nich.</p>`;
  }

  // Miejsca z listy kalkulatora na tej samej rzece, razem z wybranym.
  function landmarksFor(site) {
    return sites.filter((s) => s.river === site.river).map((s) => ({ km: s.km, label: s.name.split(" (")[0] }));
  }

  // Krótki komunikat dla czytnika ekranu: jeden po zakończeniu pisania, nie cały panel po każdym znaku.
  // Nowy tekst pojawia się z opóźnieniem, ale stary znika od razu: w czasie oczekiwania pole nie może
  // opisywać poprzedniego wyniku (innego miejsca albo innych warunków niż te widoczne w panelu).
  let liveTimer = null;
  const announce = (txt) => {
    clearTimeout(liveTimer);
    const el = $("opLive");
    if (!el) return;
    if (el.textContent !== txt) el.textContent = "";
    liveTimer = setTimeout(() => { el.textContent = txt; }, 900);
  };

  const SRC_PILL = { manual: "wpisane ręcznie", reference: "wartości odniesienia, nie pomiar" };
  const SAFETY = `<p class="small"><strong>Bezpieczeństwo.</strong> Z bezpiecznego, dostępnego miejsca na brzegu może patrzeć każdy. Na wodę i do wody wchodzą tylko służby i grupy działające z nimi w porozumieniu. Jeśli coś zauważysz, niczego nie dotykaj i zadzwoń pod <a href="tel:112">112</a>.</p>`;
  // odległość z dokładnością zależną od wielkości: 0,35 km; 4,8 km; 46 km
  const kmNum = (v) => fmt(v, v < 1 ? 2 : (v < 10 ? 1 : 0));
  const pct = (v) => (v > 0 && v < 0.01 ? "mniej niż 1%" : `${fmt(v * 100, 0)}%`);
  const BARRIER_PL = { zapora: "zapora", jaz: "jaz lub stopień wodny" };
  const N_SHAPE = 400;   // liczba punktów, z których rysowany jest kształt rozkładu nad wstęgą
  // Zapas czasu w ograniczeniu fizycznym: ten sam, z którym model był testowany (czas bywa zaokrąglony do doby).
  const SLACK_DAYS = engine.PARAMS.stale.zapas_czasu_dane_doby;
  // Pasma na wstędze liczą się od punktu odniesienia: ciemne do połowy rozkładu, jasne do 9 na 10.
  const ribbonBands = (q) => ({ q05: 0, q25: 0, med: q.med, q75: q.med, q95: q.q90 });

  // W kalkulatorze porównujemy wyłącznie wyniki dla wybranego czasu.
  // W szczególności nie zastępujemy ukrytej małej grupy krótszym horyzontem.
  const MIN_ROW_N = 10;
  const PAGE_VERSION = "2.0";
  const levels = [50, 75, 90];
  const firstTest = RSAR.data.backtest?.wynik;
  const secondTest = RSAR.data.nowyTest?.wynik;
  const openRows = table => Object.values(table || {})
    .filter(row => row.n >= MIN_ROW_N && row.model)
    .sort((a, b) => a.t_od_doby - b.t_od_doby);
  const historicTests = [
    ["Etap I", openRows(firstTest?.sprawa_otwarta)],
    ["Etap II", openRows(secondTest?.sprawa_otwarta[PAGE_VERSION])]
  ];
  const coverage = (row, level) => row.model["do_q" + level + "_proc"];
  const daysLabel = t => elapsedLabel(t * 24);
  const historicalAt = days => historicTests.flatMap(([label, rows]) => {
    const row = rows.find(r => r.t_od_doby === days);
    return row ? [{ label, n: row.n, values: levels.map(level => coverage(row, level)) }] : [];
  });

  function openTestNote(tDays) {
    const rows = historicalAt(tDays);
    const latest = RSAR.data.validation?.horyzonty_otwarte_slepy_test.find(r => r.t_od_d === tDays && r.n >= MIN_ROW_N);
    if (latest) rows.push({ label: "7 krajów", n: latest.n, values: levels.map(l => latest.rsar_2_0["q" + l]) });
    const caption = `Czas bez odnalezienia · ${daysLabel(tDays)}`;
    const body = rows.length ? `
      <table class="tight">
        <caption>${caption}</caption>
        <thead><tr><th scope="col">Test</th>${levels.map(l => `<th scope="col">Do q${l}</th>`).join("")}</tr></thead>
        <tbody>
          <tr><th scope="row">Cel</th>${levels.map(l => `<td class="num">${l}%</td>`).join("")}</tr>
          ${rows.map(r => `<tr${r.label === "7 krajów" ? ' class="latest-row"' : ""}>
            <th scope="row">${r.label}<span class="sub">n = ${r.n}</span></th>
            ${r.values.map(value => `<td class="num">${fmt(value, 1)}%</td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>
      <p class="small">W każdym teście sprawdzano, jaki odsetek późniejszych odnalezień przypadał na dany odcinek. Odcinek q50 określa pierwszy obszar do sprawdzenia. Odnalezienia zdarzają się również dalej.</p>`
      : `<p>${caption}. Brak publicznego porównania dla tego czasu. Nie podajemy wyników dla grup mniejszych niż ${MIN_ROW_N} spraw.</p>`;
    return `<div class="note" id="opTestNote"><strong>Pokrycie odcinków wersji ${PAGE_VERSION}</strong>${body}
      <a href="#wiarygodnosc">Jak sprawdzano model</a></div>`;
  }
  document.addEventListener("rsar:validation", event => {
    RSAR.data.validation = event.detail;
    if (opMode === "forward") {
      const note = $("opTestNote");
      if (note) note.outerHTML = openTestNote(Number(els.hours.value) / 24);
    }
  });

  function renderCalculator() {
    const site = siteById(els.site.value);
    const inp = readInputs(site);
    if (!inp) {
      els.out.innerHTML = `<p class="muted">Popraw dane wejściowe, żeby zobaczyć wynik. Model nie podstawia wartości domyślnych w miejsce błędnych.</p>`;
      lastForward = null;
      currentRibbon = null;
      announce("Popraw dane wejściowe, żeby zobaczyć wynik.");
      return;
    }
    const srcTag = hydroSource === "live" ? "" : ` <span class="pill">warunki: ${esc(hydroSource === "partial" ? hydroDetail : SRC_PILL[hydroSource])}</span>`;
    const qNote = inp.q > 10 * site.q_ref || inp.q < site.q_ref / 20
      ? `<p class="note note-stop" style="margin-top:0.75rem;"><strong>Sprawdź przepływ.</strong> Wpisano ${fmt(inp.q, 0)} m³/s, a typowy przepływ w tym miejscu to około ${fmt(site.q_ref, 0)} m³/s.</p>` : "";
    const P = engine.PARAMS.parametry;

    if (opMode === "forward") {
      const showEvidence = els.out.querySelector("#opEvidence")?.open;
      const hours = parseFloat(els.hours.value) || 48;
      const tDays = hours / 24;
      const below = barriersBelow(site);
      // Pytanie kalkulatora: minęło tDays, ciała dotąd nie odnaleziono. Model uśrednia więc po sprawach,
      // które w tym czasie były jeszcze otwarte (czas odnalezienia dłuższy niż tDays).
      const fc = engine.forecast({ tDays: null, notFoundDays: tDays, twC: inp.tw, qM3s: inp.q, timeSlackDays: SLACK_DAYS,
        barriers: below.map((b) => ({ dKm: b.dKm, type: b.type, name: b.label })) });
      const p = fc.q;
      // koniec rzeki: kilometry i punkty GPX nie wychodzą poza ujście
      const end = riverEnd(site);
      const endDx = end ? end.dx : null;
      const cap = (dx) => (endDx === null ? dx : Math.min(dx, endDx));
      const beyond = endDx === null ? 0 : 1 - fc.cdf(endDx);
      const kmF = (dx) => kmAt(site, site.km, cap(dx));
      // Koniec znany z kilometrażu to ujście; koniec znany tylko z długości osi w danych (Odra) jest przybliżony.
      const endExact = end ? end.exact : null;
      const cutNote = endExact === false ? "; kilometry obcięte na końcu osi rzeki w danych (kilometr przybliżony)" : "; kilometry obcięte na końcu rzeki";
      const cutIf = (dx) => (endDx !== null && dx > endDx ? cutNote : "");
      const within1 = fc.cdf(1);
      // przegrody, przy których model zatrzymuje co najmniej 1 na 100 odnalezień
      const exactByName = Object.fromEntries(below.map((b) => [b.label + "|" + b.dKm.toFixed(3), b.exact]));
      const stops = fc.barriers.filter((b) => b.pStop >= 0.01 && (endDx === null || b.dKm <= endDx));
      const stopNote = stops.length
        ? `<p class="note" style="margin-top:0.75rem;"><span class="kind kind-hypothesis">założenie</span> <strong>${stops.length === 1 ? "Przegroda w zasięgu" : "Przegrody w zasięgu"}.</strong> ${stops.map((b) =>
          `${esc(b.name)}, ${kmNum(b.dKm)} km poniżej miejsca wejścia${exactByName[b.name + "|" + b.dKm.toFixed(3)] ? "" : " (położenie z mapy koryta, przybliżone)"}: model umieszcza przy niej ${pct(b.pStop)} odnalezień, bo przyjmuje, że ${BARRIER_PL[b.type]} zatrzymuje ${fmt(b.r * 100, 0)} na 100 ciał, które do niej dotrą`).join(". ")}. Te skuteczności dobrano na kilku sprawach; to założenie, nie pomiar. Wodę tuż powyżej przegrody, kraty i jaz warto sprawdzić niezależnie od tych liczb.</p>` : "";
      const beyondNote = beyond > 0.01
        ? `<p class="note note-stop" style="margin-top:0.75rem;"><span class="kind kind-model">wynik modelu</span> <strong>${pct(beyond)} rozkładu wychodzi poza koniec tej rzeki</strong> (${end.exact ? "ujście jest" : "koniec osi rzeki w danych jest około"} ${fmt(endDx, 1)} km od miejsca wejścia). Kalkulator nie zna odcinka ${end.exact ? "poniżej ujścia" : "poniżej końca osi"}, więc kilometry obcięto ${end.exact ? "na końcu rzeki" : "na końcu osi rzeki w danych"}. Dalej trzeba szukać na wodach, do których ta rzeka uchodzi (rzeka, zbiornik albo morze).</p>` : "";
      lastForward = { site, hours, fc, q: inp.q, tw: inp.tw, endDx, endExact, stops };
      const samples = engine.sampleGrid(fc, N_SHAPE);
      els.out.innerHTML = `
        <div class="result-meta"><span>Wynik modelu 2.0</span>${srcTag}</div>
        <h3 style="margin-bottom:0.15rem;">${esc(site.name)}</h3>
        <p class="small muted">Czas od wejścia: ${elapsedLabel(hours)}; ciała dotąd nie odnaleziono. Przepływ ${fmt(inp.q, 0)} m³/s, woda ${fmt(inp.tw, 1)} °C.</p>
        ${qNote}
        ${rangeNote(tDays, inp.tw, inp.q)}
        <div class="stats" style="margin:0.75rem 0;">
          <div class="stat"><div class="stat-label">Połowa odnalezień</div><div class="stat-value num">${kmRange(site.km, kmF(p.med))}</div><div class="stat-note">od miejsca wejścia do ${kmNum(p.med)} km w dół rzeki${cutIf(p.med)}</div></div>
          <div class="stat"><div class="stat-label">3 na 4 odnalezienia</div><div class="stat-value num">${kmRange(site.km, kmF(p.q75))}</div><div class="stat-note">do ${kmNum(p.q75)} km w dół rzeki${cutIf(p.q75)}</div></div>
          <div class="stat"><div class="stat-label">9 na 10 odnalezień</div><div class="stat-value num">${kmRange(site.km, kmF(p.q90))}</div><div class="stat-note">do ${kmNum(p.q90)} km w dół rzeki${cutIf(p.q90)}; 1 na 20 dalej niż ${kmNum(p.q95)} km</div></div>
          <div class="stat"><div class="stat-label">W pierwszym kilometrze</div><div class="stat-value num">${pct(within1)}</div><div class="stat-note">udział odnalezień do 1 km od wejścia</div></div>
        </div>
        ${beyondNote}
        <div id="opRibbon"></div>
        <div class="legend">
          <span><i class="lg-entry"></i>miejsce wejścia</span>
          <span><i class="lg-band50"></i>ciemne pasmo: połowa odnalezień w modelu</span>
          <span><i class="lg-band90"></i>jasne pasmo: 9 na 10</span>
          <span><i class="lg-median"></i>koniec odcinka połowy</span>
          <span><i class="swatch" style="background:var(--water-250); outline:1px solid var(--water-550);"></i>kształt rozkładu: wyższy słupek to więcej odnalezień na kilometr rzeki</span>
          ${below.length ? '<span><i class="lg-weir"></i>zapora lub jaz</span>' : ""}
        </div>
        <p class="operational"><strong>To odcinki orientacyjne.</strong> Miejsce wejścia jest założeniem. Odnalezienie może nastąpić również poza zaznaczonym obszarem.</p>
        <details class="more" id="opEvidence"${showEvidence ? " open" : ""}><summary>Pokrycie w testach i założenia obliczeń</summary><div class="more-body">
        ${openTestNote(tDays)}
        ${stopNote}
        <p style="margin-top:0.75rem;">Model składa wynik z dwóch części: odnalezień przy samym miejscu wejścia (zwykle do kilkuset metrów) i odnalezień rozrzuconych szeroko w dół rzeki, od kilkuset metrów do około ${kmNum(fc.upperLimitKm)} km przy tym przepływie. Dla podanego czasu pierwsza część to ${pct(1 - fc.wideShare)} rozkładu, druga ${pct(fc.wideShare)}. ${fc.wideShare > 0.97
          ? "Po takim czasie wynik prawie nie zależy już od czasu ani od temperatury wody: zostaje rozkład odległości w sprawach długich, zależny od wielkości rzeki i przegród."
          : "Im dłużej ciała nie odnaleziono, tym mniejsza pierwsza część."}</p>
        </div></details>
        ${SAFETY}
        <p class="small muted">Model mówi, gdzie w podobnych warunkach odnajdywano ciała. Nie rozróżnia dna, powierzchni ani brzegów i nie wie, gdzie ciało jest teraz. ${kmDirNote(site)}</p>
        <div class="btn-row no-print"><button type="button" id="opExportGpxBtn" class="btn">Pobierz punkty odcinków (GPX)</button></div>
        <p class="small muted" id="opGpxNote"></p>`;
      const draw = () => {
        const host = $("opRibbon");
        if (host) ui.drawCorridor(host, {
          samples, q: ribbonBands(p), originKm: site.km, direction: 1, kmSign: kmSignOf(site), originLabel: "wejście", shareNoun: "odnalezień w modelu",
          weirs: below.map((b) => ({ dx: b.dKm, name: b.label })),
          riverEndDx: endDx === null ? undefined : endDx,
          // napisy końca osi: ui.drawCorridor używa ich dosłownie
          riverEndLabel: endDx === null ? undefined : (endExact ? "ujście" : "koniec osi w danych"),
          riverEndBeyond: endDx === null ? undefined : (endExact ? "za ujściem" : "poza osią w danych"),
          ariaLabel: `Odcinki poszukiwań od miejsca wejścia w dół rzeki: połowa odnalezień w modelu ${kmRange(site.km, kmF(p.med))}, 9 na 10 ${kmRange(site.km, kmF(p.q90))}`
        });
      };
      draw();
      currentRibbon = draw;
      wireGpx();
      announce(`Wynik: połowa odnalezień w modelu ${kmRange(site.km, kmF(p.med))}, 9 na 10 ${kmRange(site.km, kmF(p.q90))}.`);
    } else {
      // Tryb wsteczny: ciało znaleziono, czas w wodzie jest znany albo oszacowany.
      const room = upstreamRoom(site, inp.recKm);
      const ups = weirsAbove(site, inp.recKm, room === null ? Infinity : room);
      const ask = (days) => engine.backward({ tDays: days, twC: inp.tw, qM3s: inp.q, timeSlackDays: SLACK_DAYS, maxUpKm: room === null ? undefined : room,
        barriersUp: ups.map((w) => ({ dKm: w.up, type: w.type, name: w.label })) });
      const bw = ask(inp.days);
      const dist = bw.q;
      lastForward = null;
      // odległość w górę rzeki od znaleziska (dodatnia = powyżej znaleziska)
      const upDist = (km) => kmSignOf(site) * (inp.recKm - km);
      // kilometr w górę rzeki, nie dalej niż początek rzeki
      const kmUp = (dx) => kmAt(site, inp.recKm, -(room === null ? dx : Math.min(dx, room)));
      // Górna granica: na rzece kilometrowanej od góry (Wisła, Odra) to km 0 kilometrażu;
      // na kilometrowanej od ujścia to początek osi rzeki w danych.
      const topIsKm0 = kmSignOf(site) === 1;
      const marks = landmarksFor(site).filter((lm) => upDist(lm.km) > 0 && upDist(lm.km) <= dist.q90);
      const reachWeirs = bw.barriers.filter((b) => b.dKm <= dist.q95);
      const exactUp = Object.fromEntries(ups.map((w) => [w.label + "|" + w.up.toFixed(3), w.exact]));
      const weirNote = reachWeirs.length
        ? `<p class="note" style="margin-top:0.75rem;"><span class="kind kind-hypothesis">założenie</span> <strong>${reachWeirs.length === 1 ? "W zasięgu leży zapora lub jaz" : `W zasięgu leżą zapory lub jazy (${reachWeirs.length})`}.</strong> ${reachWeirs.map((b) =>
          `${esc(b.name)}, ${kmNum(b.dKm)} km powyżej znaleziska${exactUp[b.name + "|" + b.dKm.toFixed(3)] ? "" : " (położenie z mapy koryta, przybliżone)"}: model przyjmuje, że ${BARRIER_PL[b.type]} przepuszcza ${fmt((1 - b.r) * 100, 0)} na 100 ciał, więc miejscom wejścia powyżej niej daje razem ${pct(b.pBeyond)}`).join(". ")}. Te skuteczności dobrano na kilku sprawach; to założenie, nie pomiar. Odcinek od znaleziska do najbliższej przegrody sprawdź w pierwszej kolejności; to nie wyklucza miejsc powyżej niej.</p>` : "";
      const beyondUpNote = bw.beyondTop > 0.01
        ? `<p class="note note-limit" style="margin-top:0.75rem;"><span class="kind kind-model">wynik modelu</span> Bez granicy rzeki ${pct(bw.beyondTop)} rozkładu sięgałoby powyżej ${topIsKm0 ? "km 0, czyli początku kilometrażu tej rzeki" : "początku osi tej rzeki w danych"} (${fmt(room, 1)} km powyżej znaleziska). Tam rzeki w danych nie ma, więc rozkład zamknięto ${topIsKm0 ? "na km 0" : "na początku osi"}.</p>` : "";
      // Przepływ i temperatura pochodzą z wybranego miejsca: podpowiedź, gdy inne leży bliżej znaleziska.
      const nearer = sites.filter((s) => s.river === site.river).sort((a, z) => Math.abs(a.km - inp.recKm) - Math.abs(z.km - inp.recKm))[0];
      const farNote = nearer && nearer.id !== site.id && Math.abs(site.km - inp.recKm) - Math.abs(nearer.km - inp.recKm) > 5
        ? `<p class="note note-limit" style="margin-top:0.75rem;">Znalezisko leży ${fmt(Math.abs(site.km - inp.recKm), 0)} km od wybranego miejsca, a przepływ i temperatura wody pochodzą z tego miejsca. Bliżej znaleziska jest na liście: ${esc(nearer.name)}.</p>` : "";
      // Przełącznik modelu zależy od iloczynu czasu i temperatury. Blisko niego wynik zmienia się najszybciej,
      // a czas w wodzie jest zwykle tylko oszacowaniem: strona pokazuje wtedy wynik dla czasu krótszego i dłuższego.
      const add = bw.degreeDays, ratio = add / P.theta;
      const nearSwitch = ratio > 0.55 && ratio < 1.8;
      const alt = nearSwitch ? [ask(inp.days * 0.5).q, ask(Math.min(MAX_DAYS, inp.days * 2)).q] : null;
      const switchNote = nearSwitch
        ? `<p class="note note-stop" style="margin-top:0.75rem;"><span class="kind kind-model">wynik modelu</span> <strong>Wynik zależy tu silnie od czasu w wodzie.</strong> Przy ${fmt(inp.tw, 1)} °C model przechodzi od odnalezień przy miejscu wejścia do odnalezień rozrzuconych szeroko po około ${daysText(engine.switchDays(inp.tw))}. Dla czasu o połowę krótszego: połowa możliwych miejsc wejścia do ${kmNum(alt[0].med)} km, 9 na 10 do ${kmNum(alt[0].q90)} km powyżej znaleziska. Dla dwa razy dłuższego: do ${kmNum(alt[1].med)} km i do ${kmNum(alt[1].q90)} km. Jeśli czas w wodzie jest niepewny, przyjmij szerszy z tych zasięgów.</p>` : "";
      const half = kmRange(kmUp(dist.med), inp.recKm), wide = kmRange(kmUp(dist.q90), inp.recKm);
      els.out.innerHTML = `
        <div class="result-meta"><span>Wynik modelu 2.0</span>${srcTag}</div>
        <h3 style="margin-bottom:0.15rem;">Skąd mogło przypłynąć: ${esc(site.river)}, znalezisko na km ${fmt(inp.recKm, 1)}</h3>
        <p class="small muted">Po ${afterDays(inp.days)} w wodzie. Przepływ ${fmt(inp.q, 0)} m³/s i woda ${fmt(inp.tw, 1)} °C jak dla: ${esc(site.name)}.</p>
        ${qNote}
        ${rangeNote(inp.days, inp.tw, inp.q)}
        <div class="stats" style="margin:0.75rem 0;">
          <div class="stat"><div class="stat-label">Połowa możliwych miejsc wejścia</div><div class="stat-value num">${half}</div><div class="stat-note">do ${kmNum(dist.med)} km w górę rzeki od znaleziska</div></div>
          <div class="stat"><div class="stat-label">3 na 4</div><div class="stat-value num">${kmRange(kmUp(dist.q75), inp.recKm)}</div><div class="stat-note">do ${kmNum(dist.q75)} km w górę rzeki</div></div>
          <div class="stat"><div class="stat-label">9 na 10</div><div class="stat-value num">${wide}</div><div class="stat-note">do ${kmNum(dist.q90)} km w górę rzeki; 1 na 20 dalej niż ${kmNum(dist.q95)} km</div></div>
          <div class="stat"><div class="stat-label">Czas × temperatura wody</div><div class="stat-value num">${fmt(add, 0)} <small>°C·doba</small></div><div class="stat-note">przełącznik modelu: ${fmt(P.theta, 0)} °C·doba; ${pct(bw.wideShare)} rozkładu to odnalezienia rozrzucone szeroko</div></div>
        </div>
        ${beyondUpNote}
        <div id="opRibbon"></div>
        <div class="legend">
          <span><i class="lg-entry"></i>miejsce znaleziska</span>
          <span><i class="lg-band50"></i>ciemne pasmo: połowa możliwych miejsc wejścia</span>
          <span><i class="lg-band90"></i>jasne pasmo: 9 na 10</span>
          <span><i class="lg-median"></i>koniec odcinka połowy</span>
          ${ups.length ? '<span><i class="lg-weir"></i>zapora lub jaz</span>' : ""}
        </div>
        ${switchNote}
        ${weirNote}
        ${farNote}
        ${marks.length ? `<p style="margin-top:0.75rem;">Miejsca z listy kalkulatora w odcinku „9 na 10”: ${marks.map((m) => `${esc(m.label)} (km ${fmt(m.km, 1)})`).join(", ")}. Lista obejmuje tylko miejsca skonfigurowane w kalkulatorze, nie wszystkie mosty na tym odcinku.</p>` : ""}
        ${SAFETY}
        <p class="small muted" style="margin-top:0.5rem;">Tryb wsteczny odwraca rozkład odległości w dół rzeki i zakłada, że przed uwzględnieniem modelu każde miejsce powyżej znaleziska jest jednakowo możliwe. To zawężenie listy miejsc do sprawdzenia, nie ustalenie miejsca wejścia. ${kmDirNote(site)}</p>`;
      const samples = engine.sampleGrid(bw, N_SHAPE);
      const draw = () => {
        const host = $("opRibbon");
        if (host) ui.drawCorridor(host, {
          samples, q: ribbonBands(dist), originKm: inp.recKm, direction: -1, kmSign: kmSignOf(site), originLabel: "znalezisko", shareNoun: "możliwych miejsc wejścia",
          weirs: ups.map((w) => ({ dx: w.up, name: w.label })), landmarks: marks,
          riverEndDx: room === null ? undefined : room,
          riverEndLabel: room === null ? undefined : (topIsKm0 ? "km 0" : "początek osi w danych"),
          riverEndBeyond: room === null ? undefined : (topIsKm0 ? "powyżej km 0" : "poza osią w danych"),
          ariaLabel: `Możliwe miejsca wejścia w górę rzeki od znaleziska: połowa ${half}, 9 na 10 ${wide}`
        });
      };
      draw();
      currentRibbon = draw;
      announce(`Wynik: połowa możliwych miejsc wejścia ${half}, 9 na 10 ${wide}.`);
    }
  }

  ui.onRedraw(() => { if (currentRibbon) currentRibbon(); });

  // Współrzędne punktu na osi rzeki; null, gdy brak osi dla tego miejsca.
  const AXIS_END_SLACK_KM = 3;
  function pointForKm(site, km) {
    if (site.river === "Wisła" && WISLA) {
      const p = ui.pointOnCenterline(WISLA.centerline, km);
      if (p) return { ll: p, coarse: false };
    }
    const mr = MODEL.multiriver_explorer && MODEL.multiriver_explorer[site.river];
    if (mr && mr.centerline && site.osm_s0_km !== undefined && site.osm_s0_km !== null) {
      // oś z OSM jest zawsze liczona z nurtem; kilometraż urzędowy bywa odwrotny
      let s = site.osm_s0_km + kmSignOf(site) * (km - site.km);
      // Kilometraż urzędowy i oś z danych rozchodzą się przy końcach rzeki o 1–3 km (Bug 0,9 km,
      // Warta 2,3 km przy ujściu): punkt tuż za końcem osi dostaje położenie jej końca.
      const first = mr.centerline[0][2], last = mr.centerline[mr.centerline.length - 1][2];
      if (s > last && s - last <= AXIS_END_SLACK_KM) s = last;
      if (s < first && first - s <= AXIS_END_SLACK_KM) s = first;
      const p = ui.pointOnCenterline(mr.centerline, s);
      if (p) return { ll: p, coarse: true };
    }
    return null;
  }

  function wireGpx() {
    const btn = $("opExportGpxBtn"), note = $("opGpxNote");
    if (!btn || !lastForward) return;
    const { site, hours, fc, q, tw, endDx, endExact, stops } = lastForward;
    const p = fc.q;
    const capG = (dx) => (endDx === null ? dx : Math.min(dx, endDx));
    const cutG = (dx) => (endDx !== null && dx > endDx ? (endExact === false ? " (obciete na koncu osi rzeki w danych, kilometr przyblizony)" : " (obciete na koncu rzeki)") : "");
    const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const ascii = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L");
    const pts = [
      { tag: "WEJSCIE", km: site.km, desc: `Miejsce wejscia przyjete w rachunku: ${site.name}` },
      { tag: "POLOWA_DO", km: kmAt(site, site.km, capG(p.med)), desc: "Wynik modelu: do tego miejsca polowa odnalezien w modelu" + cutG(p.med) },
      { tag: "TRZY_NA_CZTERY_DO", km: kmAt(site, site.km, capG(p.q75)), desc: "Wynik modelu: do tego miejsca 3 na 4 odnalezienia w modelu" + cutG(p.q75) },
      { tag: "DZIEWIEC_NA_10_DO", km: kmAt(site, site.km, capG(p.q90)), desc: "Wynik modelu: do tego miejsca 9 na 10 odnalezien w modelu" + cutG(p.q90) },
      ...stops.map((b) => ({ tag: "PRZEGRODA", km: kmAt(site, site.km, b.dKm), desc: `${ascii(b.name)}: model umieszcza tu ${Math.round(b.pStop * 100)}% odnalezien (skutecznosc przegrody to zalozenie)` }))
    ].map((pt) => ({ ...pt, pos: pointForKm(site, pt.km) }));
    const missing = pts.filter((pt) => !pt.pos);
    if (missing.length) {
      btn.disabled = true;
      note.textContent = "Eksport niedostępny: dla części punktów nie ma osi rzeki w danych, a strona nie podaje współrzędnych szacowanych z linii prostej.";
      return;
    }
    const coarse = pts.some((pt) => pt.pos.coarse);
    note.textContent = (coarse
      ? "Uwaga: dla tej rzeki oś koryta w danych jest uproszczona (punkty co około 2 km), więc punkty GPX mogą leżeć obok nurtu. Służą do orientacji, nie do prowadzenia do punktu."
      : "Punkty leżą na osi nurtu z danych OpenStreetMap. To znaczniki końców odcinków, nie miejsca do sprawdzenia co do metra.")
      + " Plik zawiera opis warunków, dla których go policzono.";
    btn.addEventListener("click", () => {
      const wpts = pts.map((pt) => `  <wpt lat="${pt.pos.ll[0].toFixed(6)}" lon="${pt.pos.ll[1].toFixed(6)}"><name>${xml(pt.tag)}_km${pt.km.toFixed(1)}</name><desc>${xml(pt.desc)}${pt.pos.coarse ? " (pozycja przyblizona)" : ""}</desc></wpt>`).join("\n");
      const about = `Wynik warunkowy: zaklada wejscie do wody w punkcie WEJSCIE. Przeplyw ${fmt(q, 0)} m3/s, woda ${fmt(tw, 1)} C, ${hours} h od wejscia, ciala dotad nie odnaleziono. Model opisuje, gdzie w podobnych warunkach odnajdywano ciala; nie wskazuje, gdzie cialo jest teraz. Odcinki licza sie od punktu WEJSCIE w dol rzeki. Plik nie wyklucza zadnego odcinka rzeki. Na wode wchodza tylko sluzby; w naglej sytuacji 112.`;
      const doc = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="River-SAR ${xml(engine.ENGINE_VERSION)}" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>Odcinki ${xml(ascii(site.river))} km ${site.km.toFixed(1)} (${hours} h), wynik modelu</name><desc>${xml(about)}</desc></metadata>\n${wpts}\n</gpx>`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([doc], { type: "application/gpx+xml;charset=utf-8" }));
      a.download = `odcinki-${site.id}-${hours}h.gpx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }

  // Domyślny kilometr znaleziska: 8 km poniżej wybranego miejsca, a gdy bliżej jest zapora, w połowie drogi do niej.
  const defaultRecKm = (site) => fmt(kmAt(site, site.km, site.weir_dx ? Math.min(8.0, site.weir_dx / 2) : 8.0), 1);

  function setMode(mode) {
    opMode = mode;
    els.fwdBtn.setAttribute("aria-pressed", String(mode === "forward"));
    els.bwdBtn.setAttribute("aria-pressed", String(mode === "backward"));
    els.fwdPanel.hidden = mode !== "forward";
    els.bwdPanel.hidden = mode !== "backward";
    const rf = $("opReadFirst"), rb = $("opReadFirstBwd"), tf = $("opReadTest"), tb = $("opReadTestBwd");
    if (rf) rf.hidden = mode !== "forward";
    if (rb) rb.hidden = mode !== "backward";
    if (tf) tf.hidden = mode !== "forward";
    if (tb) tb.hidden = mode !== "backward";
    if (mode === "backward") {
      const site = siteById(els.site.value);
      if (!els.recKm.value) els.recKm.value = defaultRecKm(site);
      if (!els.days.value) els.days.value = "14";
    }
    renderCalculator();
  }

  // auto === true: pobranie przy otwarciu strony; nie nadpisuje pól, których użytkownik już dotknął.
  async function fetchLive(auto) {
    els.status.textContent = "Pobieranie bieżących danych IMGW-PIB…";
    els.refresh.disabled = true;
    let failed = false;
    try {
      const res = await fetch("/api/imgw-hydro", { cache: "no-store" });
      const payload = await res.json();
      if (payload && payload.status === "ok" && Array.isArray(payload.stations)) {
        liveById = {};
        payload.stations.forEach((s) => { liveById[s.id] = s; });
      } else failed = true;
    } catch (_e) {
      failed = true;   // poprzedni odczyt zostaje; strona sama odrzuca odczyty starsze niż 48 godzin (z zapasem 3 godzin)
    }
    els.refresh.disabled = false;
    if (auto === true && userTouched) {
      // pola zmienione w trakcie pobierania zostają; status nie może zostać na „Pobieranie…”
      if (els.status.textContent.indexOf("Pobieranie") === 0) {
        els.status.innerHTML = failed
          ? `<span class="kind kind-hypothesis">założenie</span> Nie udało się pobrać danych IMGW-PIB. W polach zostały wartości wpisane ręcznie.`
          : `<span class="kind kind-hypothesis">założenie</span> Dane IMGW-PIB pobrane, ale pól nie nadpisano, bo zostały już zmienione ręcznie. Przycisk „Pobierz bieżące dane IMGW” wpisze bieżące wartości.`;
      }
    } else {
      applyHydro(siteById(els.site.value));
      if (failed) els.status.insertAdjacentHTML("beforeend", Object.keys(liveById).length ? " <strong>Odświeżenie się nie udało; to poprzedni odczyt.</strong>" : " <strong>Nie udało się pobrać danych IMGW-PIB.</strong>");
    }
    renderCalculator();
  }

  if (sites.length && els.site) {
    fillSites();
    applyHydro(siteById(els.site.value));
    els.site.addEventListener("change", () => {
      const site = siteById(els.site.value);
      applyHydro(site);
      // także w trybie „w dół rzeki”: pole jest wtedy ukryte, ale nie może zostać z kilometrem innego miejsca
      els.recKm.value = defaultRecKm(site);
      renderCalculator();
    });
    // Liczenie dopiero po chwili bez pisania: jedna symulacja zamiast jednej na każdy znak.
    let renderTimer = null;
    const renderSoon = () => { clearTimeout(renderTimer); renderTimer = setTimeout(renderCalculator, 300); };
    [els.q, els.tw].forEach((el) => el.addEventListener("input", () => {
      userTouched = true;
      if (hydroSource !== "manual") {
        hydroSource = "manual";
        els.status.innerHTML = `<span class="kind kind-hypothesis">założenie</span> Przepływ lub temperaturę wpisano ręcznie. Przycisk „Pobierz bieżące dane IMGW” przywróci odczyt.`;
      }
    }));
    [els.q, els.tw, els.recKm, els.days].forEach((el) => el.addEventListener("input", renderSoon));
    els.hours.addEventListener("change", renderCalculator);
    els.refresh.addEventListener("click", () => fetchLive(false));
    els.fwdBtn.addEventListener("click", () => setMode("forward"));
    els.bwdBtn.addEventListener("click", () => setMode("backward"));
    renderCalculator();
    fetchLive(true);
  }

  // =====================================================================
  // 2. JAK DZIAŁA: liczby z pliku silnika
  // =====================================================================
  (function fillMechanism() {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    const E = engine.PARAMS, P = E.parametry, C = E.stale, T = E.czas, U = E.niepewnosc_95;
    set("mdEngineVer", engine.ENGINE_VERSION);
    set("mdNCases", String(E.strojenie.n_spraw));
    set("mdNRivers", String(E.strojenie.n_rzek));
    set("mdTheta", fmt(P.theta, 0));
    [20, 10, 3].forEach((tw) => set("mdSwitch" + tw, daysText(engine.switchDays(tw))));
    set("mdLocalMed", fmt(Math.exp(P.muL) * 1000, 0));
    set("mdLocalHi", kmNum(Math.exp(P.muL + 1.645 * P.sL)));
    set("mdShare0", pct(P.w0));
    set("mdShare1", pct(P.w1));
    set("mdWideLo", kmNum(P.a_km));
    [30, 300, 3000].forEach((q) => set("mdWideHi" + q, kmNum(engine.upperLimitKm(q))));
    set("mdRZapora", fmt(C.r_zapora * 100, 0));
    set("mdRJaz", fmt(C.r_jaz * 100, 0));
    set("mdUmax", fmt(C.u_max_ms, 1));
    set("mdUmaxKm", fmt(86.4 * C.u_max_ms, 0));
    const body = $("mdParamsBody");
    if (!body) return;
    const FIT = `<span class="kind kind-model">dopasowane</span>`, ASSUMED = `<span class="kind kind-hypothesis">założenie</span>`;
    const num = (v, d) => fmt(v, d).replace("-", "−");
    const ci = (k, d, f) => { const r = (U.parametry[k] || U.czas[k]); return r ? `${num(f ? f(r[0]) : r[0], d)} do ${num(f ? f(r[1]) : r[1], d)}` : "brak"; };
    const timeRows = [
      ["Czas do odnalezienia: mediana przy 12 °C", `${fmt(Math.exp(T.a0), 1)} doby`, `${fmt(Math.exp(U.czas.a0[0]), 1)} do ${fmt(Math.exp(U.czas.a0[1]), 1)} doby`, "Używany, gdy pytanie brzmi „ciała dotąd nie odnaleziono”", FIT],
      ["Czas do odnalezienia: zmiana z temperaturą", `${num(T.a1, 2)} na °C`, ci("a1", 2), "Logarytm czasu maleje o tyle na każdy stopień cieplejszej wody", FIT],
      ["Czas do odnalezienia: rozrzut", fmt(T.sT, 2), ci("sT", 2), "Odchylenie standardowe logarytmu czasu; rozkład czasu jest w danych dwugarbny, więc to przybliżenie", FIT]
    ];
    const rows = [
      ["Odnalezienia przy miejscu wejścia: środek", `${fmt(Math.exp(P.muL) * 1000, 0)} m`, `${fmt(Math.exp(U.parametry.muL[0]) * 1000, 0)} do ${fmt(Math.exp(U.parametry.muL[1]) * 1000, 0)} m`, "Mediana odległości w części miejscowej (rozkład logarytmiczno-normalny)", FIT],
      ["Odnalezienia przy miejscu wejścia: rozrzut", fmt(P.sL, 2), ci("sL", 2), "Odchylenie standardowe logarytmu odległości", FIT],
      ["Udział odnalezień rozrzuconych szeroko przed przełącznikiem", pct(P.w0), `${pct(U.parametry.w0[0])} do ${pct(U.parametry.w0[1])}`, "Część ciał odnajduje się daleko już w pierwszych godzinach", FIT],
      ["Udział odnalezień rozrzuconych szeroko po przełączniku", pct(P.w1), `${pct(U.parametry.w1[0])} do ${pct(U.parametry.w1[1])}`, "", FIT],
      ["Przełącznik: suma stopniodób", `${fmt(P.theta, 1)} °C·doba`, `${ci("theta", 1)} °C·doba`, "Czas w dobach razy temperatura wody (nie mniej niż 1 °C), przy której udział jest w połowie drogi", FIT],
      ["Przełącznik: szerokość", fmt(P.s, 2), ci("s", 2), "Rozrzut w skali logarytmicznej; dolna granica przedziału to granica przyjęta w dopasowaniu", FIT],
      ["Rozkład szeroki: dolna granica", `${fmt(P.a_km, 2)} km`, `${ci("a_km", 2)} km`, "Od tej odległości odnalezienia rozkładają się równomiernie w skali logarytmicznej", FIT],
      ["Rozkład szeroki: górna granica przy 300 m³/s", `${fmt(P.b0_km, 0)} km`, `${ci("b0_km", 0)} km`, "Słabo określona: przedział jest bardzo szeroki", FIT],
      ["Rozkład szeroki: wzrost górnej granicy z przepływem", fmt(P.beta, 2), ci("beta", 2), "Wykładnik: górna granica rośnie jak (Q / 300 m³/s) do tej potęgi", FIT],
      ["Rozkład szeroki: rozmycie brzegów", fmt(P.tau, 2), ci("tau", 2), "W skali logarytmicznej", FIT],
      ...timeRows,
      ["Zapora: zatrzymuje", `${fmt(C.r_zapora * 100, 0)} na 100`, "nie liczono", "Wybrane z krótkiej listy wartości na kilku sprawach uczących", ASSUMED],
      ["Jaz lub stopień wodny: zatrzymuje", `${fmt(C.r_jaz * 100, 0)} na 100`, "nie liczono", "Jak wyżej", ASSUMED],
      ["Ograniczenie fizyczne", `${fmt(C.u_max_ms, 1)} m/s`, "nie liczono", `Ciało nie wyprzedzi wody: najwyżej ${fmt(86.4 * C.u_max_ms, 0)} km na dobę. Do czasu doliczany jest zapas ${fmt(C.zapas_czasu_dane_doby, 0)} doby, bo czas w opisach spraw bywa zaokrąglony`, ASSUMED]
    ];
    body.innerHTML = rows.map((r) => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join("");
  })();

  // Zbiorcze wyniki wcześniejszych testów. Każdy wykres powstaje
  // z tych samych statystyk, z których korzysta kalkulator.
  const chip = word => {
    const kind = { "zgodne": "status-hit", "wykazane": "status-hit", "nie wykazano": "status-near" };
    return `<span class="status ${kind[word] || "status-miss"}">${esc(word)}</span>`;
  };
  const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n), 3);
  const delta = ([value, low, high], unit) =>
    `${signed(value)} ${unit}<span class="sub">od ${signed(low)} do ${signed(high)}</span>`;
  const interval = ([value, low, high]) => `${fmt(value, 1)}% [${fmt(low, 1)}–${fmt(high, 1)}%]`;
  const coverageCells = (row, minForAgreement = 0) => levels.map(l => {
    const verdict = row.kryteria?.K1_kalibracja_od_miejsca_wejscia?.pokrycie[l];
    const note = verdict && (verdict !== "zgodne" || row.n >= minForAgreement) ? `<span class="sub">${esc(verdict)}</span>` : "";
    return `<td class="num">${fmt(coverage(row, l), 1)}%${note}</td>`;
  }).join("");
  const plot = (id, items) => ui.drawBars($(id), items, {
    max: 100, format: value => fmt(value, 1) + "%",
    ariaLabel: items.map(r => `${r.label} ${interval([r.value, r.lo, r.hi])}`).join(". ")
  });
  const bar = (label, level, [value, lo, hi], emphasis) => ({
    label, value, lo, hi, ref: level, emphasis
  });

  function firstReport(W) {
    if (!W) {
      $("btLead").textContent = "Wynik pierwszego testu jest chwilowo niedostępny.";
      return;
    }
    $("btLead").innerHTML = `<p>Model dopasowano na 112 sprawach, a następnie oceniono na ${W.n} odłożonych sprawach z ${W.n_rzek} rzek. Starsze wersje korzystały już z tej próby podczas oceny. Jej wyniki zbiorcze były więc znane przed budową 2.0.</p>
      <p>Wersja 2.0 zastąpiła symulacje fizyczne z serii 1.x. Ich przedziały były zbyt wąskie. Zgodność z danymi użytymi do strojenia wczesnych wersji 1.0 i 1.1 nie wystarczała do sprawdzenia trafności prognoz.</p>`;
    const buttons = document.querySelectorAll(".bt-mode-btn");
    let mode = "bez_czasu";
    function draw() {
      const estimates = W.przedzialy_95[mode];
      plot("btCoverageBars", [
        ...[50, 80, 90].map(l => bar(`Przedział ${l}% · 2.0`, l, estimates["pokrycie_" + l], true)),
        ...[50, 90].map(l => bar(`Przedział ${l}% · 1.7`, l, estimates["stary_silnik_pokrycie_" + l], false))
      ]);
    }
    function renderMode() {
      const known = mode === "czas_znany";
      const model = W.model[mode], estimates = W.przedzialy_95[mode], diff = W.roznice[mode];
      const criterion = W.kryteria[mode], ref = criterion.K2_lepszy_niz_brak_modelu;
      const label = known ? "Rozkład odległości z podziałem według czasu" : "Rozkład odległości ze spraw uczących";
      $("btModeStatus").textContent = known
        ? "Model i punkt odniesienia uwzględniają czas do odnalezienia."
        : "Prognoza na dzień wejścia. Model nie zna czasu do odnalezienia.";
      $("btCoverageNote").textContent = `Linia przerywana oznacza cel, cienka kreska przedział ufności 95% z losowania całych rzek. Wersja 2.0 objęła kolejno ${[50,80,90].map(l => interval(estimates["pokrycie_" + l])).join(", ")} odnalezień.`;
      const rows = [
        [label, "CRPS", model.crps_km, estimates.punkt_odniesienia_crps_km[0], diff.crps_wobec_punktu_odniesienia_km, "km", ref.crps],
        [label, "Punktacja logarytmiczna", model.punktacja_log_bit, estimates.punkt_odniesienia_punktacja_log_bit[0], diff.punktacja_log_wobec_punktu_odniesienia_bit, "bit", ref.punktacja_log],
        ["Silnik 1.7", "Strata kwantylowa", model.strata_kwantylowa_km, W.odniesienia.stary_silnik_v17[mode].strata_kwantylowa_km, diff.strata_kwantylowa_wobec_starego_silnika_km, "km", criterion.K3_lepszy_niz_stary_silnik.strata_kwantylowa]
      ];
      $("btCompareBody").innerHTML = rows.map(([name, metric, value, base, change, unit, verdict]) => `
        <tr><th scope="row">${name}<span class="sub">${metric}</span></th><td class="num">${fmt(value, 3)} ${unit}</td>
        <td class="num">${fmt(base, 3)} ${unit}</td><td class="num">${delta(change, unit)}</td><td>${chip(verdict)}</td></tr>`).join("");
      buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.btmode === mode)));
      draw();
    }
    buttons.forEach(b => b.addEventListener("click", () => { mode = b.dataset.btmode; renderMode(); }));
    ui.onRedraw(draw);
    renderMode();
    $("btOpenBody").innerHTML = historicTests[0][1].map(r => `
      <tr><th scope="row">${daysLabel(r.t_od_doby)}</th><td>${r.n}</td>${coverageCells(r)}</tr>`).join("");
  }

  function secondReport(W) {
    if (!W) {
      $("ntLead").textContent = "Wynik drugiego testu jest chwilowo niedostępny.";
      return;
    }
    const p = W.pytanie_glowne, day = W.porownanie_2_1_z_2_0["1"];
    $("ntLead").innerHTML = `<p>Po zamrożeniu wersji 2.1 zebrano ${W.n} nowych spraw z ${W.n_rzek} rzek. Miejsce i odległość odczytywano niezależnie dwa razy. Rozbieżności oceniono na podstawie źródeł.</p>
      <p>Po dobie bez odnalezienia w próbie pozostało ${p.n} spraw z ${p.n_rzek} rzek. Odcinek q50 w wersji 2.0 objął ${interval(p.udzial_2_0_proc)} odnalezień, a w 2.1 aż ${interval(p.udzial_2_1_proc)}. Wersja 2.1 dawała więc zbyt długi odcinek.</p>
      <p>Po dobie 2.1 wypadła gorzej w punktacji logarytmicznej. Przedział różnicy CRPS obejmował zero. Zgodnie z regułą protokołu pozostała wersja ${esc(p.wersja_na_strone)}.</p>`;
    const versions = ["2.0", "2.1"];
    const items = levels.flatMap(l => versions.map(v =>
      bar(`Do q${l} · ${v}`, l, day["do_q" + l + "_" + v.replace(".", "_")], v === PAGE_VERSION)));
    const draw = () => plot("ntBars", items);
    draw();
    ui.onRedraw(draw);
    $("ntBarsNote").textContent = "Przerywana linia oznacza cel, cienka kreska przedział ufności 95%. Pogrubione etykiety oznaczają wersję działającą w kalkulatorze. W tabeli poniżej protokół pozwala stwierdzić zgodność dopiero od 80 spraw.";
    $("ntOpenBody").innerHTML = historicTests[1][1].map(row => {
      const other = W.sprawa_otwarta["2.1"][String(row.t_od_doby)];
      if (!other || other.n < MIN_ROW_N || other.n !== row.n) return "";
      return `<tr><th scope="rowgroup" rowspan="2">${daysLabel(row.t_od_doby)}</th>
        <td rowspan="2">${row.n}</td><th scope="row">2.0</th>${coverageCells(row, 80)}</tr>
        <tr><th scope="row">2.1</th>${coverageCells(other, 80)}</tr>`;
    }).join("");
    const known = W.czas_znany[PAGE_VERSION].model;
    $("ntKnown").textContent = `Przy znanym czasie do odnalezienia centralny przedział 90% wersji 2.0 objął ${fmt(known.pokrycie_90, 1)}% odnalezień. Wynik ten opisuje odległość dryfu. Nie sprawdza skuteczności ustalania miejsca wejścia z miejsca odnalezienia.`;
  }
  firstReport(firstTest);
  secondReport(secondTest);

  // Zamknięty panel nie ma szerokości przy pierwszym rysowaniu SVG.
  for (const id of ["test20", "test21"]) {
    $(id)?.addEventListener("toggle", () => { if ($(id).open) ui.redrawAll(); });
  }

  const previous = historicalAt(1);
  const statement = previous.length === 2
    ? `Po dobie bez odnalezienia odcinek q50 objął ${fmt(previous[0].values[0], 1)}% odnalezień w pierwszym teście i ${fmt(previous[1].values[0], 1)}% w drugim. Pokrycie zależy od próby.`
    : "";
  const limit = $("limitOpenTest");
  if (limit && statement) {
    limit.textContent = statement;
    limit.hidden = false;
  }

  if (els.reading) {
    const S = engine.PARAMS.strojenie;
    els.reading.innerHTML = `
      <ul style="margin:0; padding-left:1.1rem;">
        <li id="opReadFirst">W trybie „w dół rzeki” centralnym punktem odniesienia jest miejsce wejścia. Odcinek q50 biegnie od tego miejsca do prognozowanej mediany odległości.</li>
        <li id="opReadFirstBwd" hidden>W trybie „w górę rzeki” model zakłada, że przed obliczeniem każde miejsce powyżej znaleziska jest jednakowo prawdopodobne. Tego założenia nie sprawdzono w niezależnej próbie.</li>
        <li>Model dopasowano na ${S.n_spraw} sprawach z ${S.n_rzek} rzek. Uwzględnia czas, temperaturę wody, przepływ, zapory i jazy. Pomija zakola, ostrogi i łachy.</li>
        <li id="opReadTest">${statement} Odnalezienia mogą nastąpić poza każdym z odcinków. <a href="#wiarygodnosc">Wyniki walidacji</a>.</li>
        <li id="opReadTestBwd" hidden>W pierwszym teście przy znanym czasie do odnalezienia przedziały 2.0 spełniły kryteria kalibracji. Nie wykazano jednak przewagi nad punktem odniesienia, który również uwzględniał czas. <a href="#test20">Porównanie w etapie I</a>.</li>
        <li>O kolejności sprawdzania odcinków decydują osoby kierujące akcją.</li>
      </ul>`;
  }
})();
