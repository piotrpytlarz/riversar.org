/*
 * River-SAR · Teledetekcja koryta Wisły (km 515,6–558,6) z 210 scen Sentinel-2 L2A (2023–2026)
 * oraz planer taktyczny alokacji wysiłku łodzi sonarowej co 100 m (Koopman).
 * Warstwa czysto hydro-geomorfologiczna i taktyczna — bez danych osobowych.
 */
(function () {
  "use strict";

  const RSAR = window.RSAR || {};
  const ui = RSAR.ui || {};
  const fmt = ui.fmt || ((n, d = 1) => Number(n).toFixed(d).replace(".", ","));
  const esc = ui.esc || ((s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const byId = (id) => document.getElementById(id);

  if (ui.initSectionNav) ui.initSectionNav();
  if (ui.registerOffline && byId("pwaStatus")) ui.registerOffline(byId("pwaStatus"));

  const D = (RSAR.data && RSAR.data.wislaSentinel2) || null;
  if (!D) return;

  const TRAPS = D.pulapki || [];
  const CL = D.os_wisly || [];
  const BINS = D.profil_500m || [];

  // ---------- Stan widoku pułapek i batymetrii ----------
  const state = {
    filter: "NW",
    reach: "ALL",
    bank: "ALL",
    sort: "RANK",
    query: "",
    stageCm: 112,
    selected: TRAPS[0] || null,
    mapHits: [],
    profHits: [],
  };

  const REACH_BOUNDS = {
    ALL: { lonMin: 20.575, lonMax: 21.028, latMin: 52.252, latMax: 52.444 },
    WAW: { lonMin: 20.905, lonMax: 21.025, latMin: 52.254, latMax: 52.356 },
    LOM: { lonMin: 20.765, lonMax: 20.925, latMin: 52.348, latMax: 52.412 },
    MOD: { lonMin: 20.575, lonMax: 20.785, latMin: 52.398, latMax: 52.444 },
  };

  function isDark() {
    const dt = document.documentElement.getAttribute("data-theme");
    if (dt === "dark") return true;
    if (dt === "light") return false;
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  function trapColor(t) {
    const dark = isDark();
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_ZAROSNIETA") return dark ? "#4ade80" : "#15803d";
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_NADBUDOWANA") return dark ? "#fbbf24" : "#d97706";
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_STABILNA") return dark ? "#38bdf8" : "#0284c7";
    if (t.trwalosc_kod === "CZESCIOWO_PRZEBUDOWANA") return dark ? "#f472b6" : "#db2777";
    return dark ? "#64748b" : "#94a3b8";
  }

  function trapBadgeClass(t) {
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_ZAROSNIETA") return "badge-surv badge-willow";
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_NADBUDOWANA") return "badge-surv badge-sand";
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_STABILNA") return "badge-surv badge-stable";
    if (t.trwalosc_kod === "CZESCIOWO_PRZEBUDOWANA") return "badge-surv badge-reworked";
    return "badge-surv badge-washed";
  }

  function trapShortTag(t) {
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_ZAROSNIETA") return "NIGDY NIEROZMYTA · ZAROŚNIĘTA WIERZBĄ";
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_NADBUDOWANA") return "NIGDY NIEROZMYTA · NADBUDOWANA PIASKIEM";
    if (t.trwalosc_kod === "NIGDY_NIEROZMYTA_STABILNA") return "NIGDY NIEROZMYTA · STABILNY PRÓG";
    if (t.trwalosc_kod === "CZESCIOWO_PRZEBUDOWANA") return "CZĘŚCIOWO PRZEBUDOWANA · RDZEŃ ZACHOWANY";
    return "ROZMYTA PRZEZ NURT (2024–2026)";
  }

  // ---------- 1. Hydrogram fali referencyjnej ----------
  function renderHydroStrip() {
    const el = byId("hydroStrip");
    if (!el || !D.fala_referencyjna_2023) return;
    el.innerHTML = D.fala_referencyjna_2023.map((st) => {
      const inWin = st.data >= "2023-05-29" && st.data <= "2023-06-03";
      return `<div class="hydro-step${inWin ? " is-window" : ""}">
        <div class="hydro-step-date">${esc(st.data)}</div>
        <div class="hydro-step-val">${esc(st.h_cm)} cm</div>
        <div class="hydro-step-sub">${fmt(st.q_m3s, 0)} m³/s · ${esc(st.etap)}</div>
      </div>`;
    }).join("");
  }

  function matchesMainFilter(t) {
    if (state.filter === "NW") return t.nigdy_nierozmyta;
    if (state.filter === "WILLOW") return t.trwalosc_kod === "NIGDY_NIEROZMYTA_ZAROSNIETA";
    if (state.filter === "SAND") return t.trwalosc_kod === "NIGDY_NIEROZMYTA_NADBUDOWANA";
    if (state.filter === "POOL") return t.basen_odciety_m2 >= 300;
    return true;
  }

  function getFilteredList() {
    const q = state.query.trim().toLowerCase();
    const list = TRAPS.filter((t) => {
      if (!matchesMainFilter(t)) return false;
      if (state.bank !== "ALL" && t.brzeg !== state.bank) return false;
      if (state.reach === "WAW" && (t.km_wisly < 515.0 || t.km_wisly > 529.5)) return false;
      if (state.reach === "LOM" && (t.km_wisly < 529.0 || t.km_wisly > 543.5)) return false;
      if (state.reach === "MOD" && t.km_wisly < 543.0) return false;
      if (q) {
        const hay = `${t.id_pulapki} ${t.km_wisly} ${t.mechanizm_opis} ${t.trwalosc_opis}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (state.sort === "KM") list.sort((a, b) => a.km_wisly - b.km_wisly);
    else if (state.sort === "AREA") list.sort((a, b) => b.pow_m2 - a.pow_m2);
    else if (state.sort === "DH") list.sort((a, b) => b.zmiana_dna_cm - a.zmiana_dna_cm);
    else list.sort((a, b) => a.ranking - b.ranking);
    return list;
  }

  // ---------- 2. Inspektor wybranej pułapki ----------
  function renderInspector() {
    const t = state.selected;
    if (!t) return;
    byId("inspTitle").textContent = `${t.id_pulapki} · km ${fmt(t.km_wisly, 2)} (priorytet ${fmt(t.priorytet_pkt, 1)} pkt)`;
    byId("inspBadgeWrap").innerHTML = `<span class="${trapBadgeClass(t)}">${esc(trapShortTag(t))}</span>`;
    byId("inspMech").textContent = t.mechanizm_opis;
    byId("inspSurv").textContent = t.trwalosc_opis;

    const cutNow = state.stageCm <= t.prog_bulwary_cm;
    const dhStr = (t.zmiana_dna_cm >= 0 ? "+" : "") + t.zmiana_dna_cm + " cm";
    const offStr = (t.odsunięcie_m >= 0 ? "+" : "") + t.odsunięcie_m + " m";
    byId("inspKv").innerHTML = `
      <div><dt>Stan przy H = ${state.stageCm} cm</dt><dd>${cutNow ? "ODCIĘTA / WYNURZONA" : "POŁĄCZONA Z NURTEM"}</dd></div>
      <div><dt>Od Mostu Gdańskiego</dt><dd>+${fmt(t.km_od_gdanskiego, 2)} km</dd></div>
      <div><dt>Brzeg i odsunięcie od osi</dt><dd>${t.brzeg === "L" ? "Lewy (SW)" : "Prawy (NE)"} (${offStr})</dd></div>
      <div><dt>Powierzchnia (w tym basen P1)</dt><dd>${t.pow_m2.toLocaleString("pl-PL")} m² (${t.basen_odciety_m2.toLocaleString("pl-PL")} m²)</dd></div>
      <div><dt>Próg wynurzenia H* (zmiana ΔH*)</dt><dd>${t.prog_bulwary_cm} cm (${dhStr})</dd></div>
      <div><dt>Częstość zalania (210 scen / nurt niżówki)</dt><dd>${fmt(t.zalanie_210_proc, 1)}% / ${fmt(t.nizowka_nurt_proc, 1)}%</dd></div>
      <div><dt>Sukcesja roślinna NDVI (06.2023 → 25/26)</dt><dd>${fmt(t.ndvi_2023, 2)} → ${fmt(t.ndvi_2026, 2)}</dd></div>
      <div><dt>Współrzędne środka (WGS84)</dt><dd>${t.szer_geogr.toFixed(5)}°N, ${t.dlug_geogr.toFixed(5)}°E</dd></div>
    `;
  }

  // ---------- 3. Rysowanie mapy wektorowej koryta i 93 pułapek ----------
  function drawTrapMap() {
    const canvas = byId("wislaMapCanvas");
    if (!canvas) return;
    const dark = isDark();
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue("--ink").trim() || (dark ? "#eef7fa" : "#102e40");
    const muted = cs.getPropertyValue("--ink-2").trim() || (dark ? "#b0c6d0" : "#475f6e");

    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(300, Math.floor(rect.width || 640));
    const H = W < 540 ? 310 : 400;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const b = REACH_BOUNDS[state.reach] || REACH_BOUNDS.ALL;
    const cosLat = Math.cos(52.35 * Math.PI / 180);
    const dxW = (b.lonMax - b.lonMin) * cosLat;
    const dyW = b.latMax - b.latMin;
    const pad = 24;
    const sc = Math.min((W - 2 * pad) / dxW, (H - 2 * pad) / dyW);
    const ox = (W - dxW * sc) / 2;
    const oy = (H - dyW * sc) / 2;

    const xy = (lat, lon) => [
      ox + (lon - b.lonMin) * cosLat * sc,
      H - (oy + (lat - b.latMin) * sc),
    ];

    // Wstęga aktywnego koryta Wisły
    ctx.beginPath();
    CL.forEach(([la, lo], idx) => {
      const [x, y] = xy(la, lo);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = dark ? "rgba(51, 140, 237, 0.23)" : "rgba(8, 123, 182, 0.20)";
    ctx.lineWidth = state.reach === "ALL" ? 10 : 18;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    ctx.strokeStyle = dark ? "#58b4ff" : "#04649c";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Punkty orientacyjne wyznaczane po kilometrażu z osi nawigacyjnej CL
    function pointAtKm(targetKm) {
      if (!CL.length) return null;
      let best = CL[0], bd = Math.abs(CL[0][2] - targetKm);
      for (let i = 1; i < CL.length; i++) {
        const d = Math.abs(CL[i][2] - targetKm);
        if (d < bd) { bd = d; best = CL[i]; }
      }
      return best;
    }
    const landmarks = [
      [515.62, "Most Gdański (515,6)"],
      [518.02, "Most Grota (518,0)"],
      [521.92, "Most Północny (521,9)"],
      [531.20, "Kępa Kiełpińska / Łomianki (531)"],
      [534.26, "Rajszew (534,3)"],
      [539.80, "Czosnów (539,8)"],
      [547.80, "Secymin / Wychódźc (547,8)"],
      [551.30, "Ujście Narwi / Modlin (551)"],
      [555.40, "Zakroczym DK7 (555,4)"],
    ];
    ctx.font = "12px " + (cs.getPropertyValue("--sans") || "sans-serif");
    ctx.fillStyle = muted;
    landmarks.forEach(([kmMark, label]) => {
      const pt = pointAtKm(kmMark);
      if (!pt) return;
      const [la, lo] = pt;
      if (la < b.latMin - 0.005 || la > b.latMax + 0.005 || lo < b.lonMin - 0.01 || lo > b.lonMax + 0.01) return;
      const [x, y] = xy(la, lo);
      ctx.beginPath();
      ctx.arc(x, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
      const tx = Math.min(W - 145, Math.max(6, x + 7));
      const ty = Math.max(14, Math.min(H - 8, y - 6));
      ctx.fillText(label, tx, ty);
    });

    const visIds = new Set(getFilteredList().map((t) => t.id_pulapki));
    state.mapHits = [];

    // Rysuj najpierw nieaktywne, potem aktywne, a na wierzchu zaznaczoną
    const ordered = [...TRAPS].sort((a, b) => {
      const av = visIds.has(a.id_pulapki) ? 1 : 0;
      const bv = visIds.has(b.id_pulapki) ? 1 : 0;
      if (av !== bv) return av - bv;
      return b.ranking - a.ranking;
    });

    ordered.forEach((t) => {
      const [cx, cy] = xy(t.szer_geogr, t.dlug_geogr);
      if (cx < -20 || cx > W + 20 || cy < -20 || cy > H + 20) return;
      const isVis = visIds.has(t.id_pulapki);
      const isSel = state.selected && state.selected.id_pulapki === t.id_pulapki;
      const col = trapColor(t);
      const isCutNow = state.stageCm <= t.prog_bulwary_cm || t.basen_odciety_m2 >= 300;

      ctx.save();
      ctx.globalAlpha = isVis ? (isCutNow ? 0.95 : 0.42) : 0.14;

      // Przy przybliżeniu odcinka rysuj również rzeczywisty wielokąt pułapki
      if (state.reach !== "ALL" && t.obrys && t.obrys.length >= 4) {
        ctx.beginPath();
        t.obrys.forEach(([la, lo], idx) => {
          const [px, py] = xy(la, lo);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      }

      const r = isSel ? 8 : (t.pow_m2 >= 10000 ? 6 : (t.pow_m2 >= 2500 ? 4.8 : 3.8));
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();

      if (isSel) {
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      ctx.restore();

      if (isVis) state.mapHits.push({ x: cx, y: cy, t });
    });
  }

  // ---------- 4. Profil podłużny batymetrii 500 m (km 515,6 -> 558,6) ----------
  function drawBathyProfile() {
    const canvas = byId("bathyProfileCanvas");
    if (!canvas || !BINS.length) return;
    const dark = isDark();
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue("--ink").trim() || (dark ? "#eef7fa" : "#102e40");
    const muted = cs.getPropertyValue("--ink-2").trim() || (dark ? "#b0c6d0" : "#475f6e");
    const grid = cs.getPropertyValue("--rule").trim() || (dark ? "#2c4958" : "#d0dde3");

    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(300, Math.floor(rect.width || 640));
    const H = 255;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const padL = 46, padR = 16, padT = 18, padB = 30;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const kmMin = 515.6, kmMax = 558.6;
    const hMin = 15, hMax = 235;
    const xOf = (km) => padL + ((km - kmMin) / (kmMax - kmMin)) * pw;
    const yOf = (h) => padT + (1 - (h - hMin) / (hMax - hMin)) * ph;

    // Pasmo okna odcinania 112–143 cm
    const y143 = yOf(143), y112 = yOf(112);
    ctx.fillStyle = dark ? "rgba(251, 179, 21, 0.13)" : "rgba(217, 84, 26, 0.10)";
    ctx.fillRect(padL, y143, pw, y112 - y143);

    // Siatka
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.font = "12px " + (cs.getPropertyValue("--sans") || "sans-serif");
    ctx.fillStyle = muted;
    [50, 100, 150, 200].forEach((hv) => {
      const y = yOf(hv);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(hv + " cm", padL - 6, y + 4);
    });
    [520, 525, 530, 535, 540, 545, 550, 555].forEach((kv) => {
      const x = xOf(kv);
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ph); ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText("km " + kv, x, H - 9);
    });

    // Wypełnienie wody do aktualnego stanu H
    const yWat = yOf(state.stageCm);
    ctx.fillStyle = dark ? "rgba(51, 140, 237, 0.18)" : "rgba(8, 123, 182, 0.15)";
    ctx.fillRect(padL, yWat, pw, (padT + ph) - yWat);

    // Obwiednia mediany progów wynurzenia łach co 500 m
    ctx.beginPath();
    ctx.moveTo(xOf(BINS[0].km_mid), padT + ph);
    BINS.forEach((b) => {
      const hm = Math.min(hMax, Math.max(hMin, b.median_shoal_emergence_cm || 120));
      ctx.lineTo(xOf(b.km_mid), yOf(hm));
    });
    ctx.lineTo(xOf(BINS[BINS.length - 1].km_mid), padT + ph);
    ctx.closePath();
    ctx.fillStyle = dark ? "rgba(251, 179, 21, 0.17)" : "rgba(217, 119, 6, 0.20)";
    ctx.fill();

    ctx.beginPath();
    BINS.forEach((b, idx) => {
      const hm = Math.min(hMax, Math.max(hMin, b.median_shoal_emergence_cm || 120));
      const x = xOf(b.km_mid), y = yOf(hm);
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = dark ? "#fbb315" : "#b45309";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Poziom wody H
    ctx.beginPath();
    ctx.moveTo(padL, yWat);
    ctx.lineTo(W - padR, yWat);
    ctx.strokeStyle = dark ? "#72c6ff" : "#04649c";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Punkty 24 nigdy nierozmytych pułapek + dużych basenów odciętych
    state.profHits = [];
    const keyList = TRAPS.filter((t) => t.nigdy_nierozmyta || t.basen_odciety_m2 >= 800);
    let cutNW = 0;
    TRAPS.forEach((t) => { if (t.nigdy_nierozmyta && state.stageCm <= t.prog_bulwary_cm) cutNW++; });

    keyList.forEach((t) => {
      const x = xOf(t.km_wisly);
      const hPlot = Math.min(hMax - 4, Math.max(hMin + 4, t.prog_bulwary_cm));
      const y = yOf(hPlot);
      const isCut = state.stageCm <= t.prog_bulwary_cm;
      const isSel = state.selected && state.selected.id_pulapki === t.id_pulapki;
      const col = trapColor(t);
      const r = isSel ? 7 : (t.pow_m2 >= 7500 ? 5.2 : 4.0);

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = isCut ? col : "transparent";
      ctx.fill();
      ctx.lineWidth = isSel ? 2.4 : 1.6;
      ctx.strokeStyle = isSel ? ink : col;
      ctx.stroke();

      state.profHits.push({ x, y, t });
    });

    if (byId("profStageLabel")) byId("profStageLabel").textContent = state.stageCm + " cm";
    if (byId("profEmergenceStats")) {
      byId("profEmergenceStats").textContent = `Wynurzone z trwałych pułapek: ${cutNW} / 24`;
    }
  }

  // ---------- 5. Tabela 93 stref + eksport GPX ----------
  function renderTable() {
    const list = getFilteredList();
    if (byId("tblCountOut")) byId("tblCountOut").textContent = String(list.length);
    const tbody = byId("wislaTableBody");
    if (!tbody) return;
    tbody.innerHTML = list.map((t) => {
      const isSel = state.selected && state.selected.id_pulapki === t.id_pulapki;
      const dhStr = (t.zmiana_dna_cm >= 0 ? "+" : "") + t.zmiana_dna_cm + " cm";
      const offStr = (t.odsunięcie_m >= 0 ? "+" : "") + t.odsunięcie_m + " m";
      const p1Note = t.basen_odciety_m2 > 0 ? ` (${t.basen_odciety_m2.toLocaleString("pl-PL")} m²)` : "";
      return `<tr data-id="${esc(t.id_pulapki)}" class="${isSel ? "is-selected" : ""}">
        <td class="mono"><strong>${esc(t.id_pulapki)}</strong></td>
        <td class="mono">${fmt(t.km_wisly, 2)} <span class="muted">(+${fmt(t.km_od_gdanskiego, 1)})</span></td>
        <td>${t.brzeg === "L" ? "Lewy SW" : "Prawy NE"} <span class="mono muted">(${offStr})</span></td>
        <td class="mono">${t.pow_m2.toLocaleString("pl-PL")} m²${p1Note}</td>
        <td class="mono">${t.prog_bulwary_cm} cm <span class="muted">(${dhStr})</span></td>
        <td class="mono">${fmt(t.zalanie_210_proc, 1)}% <span class="muted">(${fmt(t.nizowka_nurt_proc, 1)}%)</span></td>
        <td class="mono">${fmt(t.ndvi_2023, 2)} → ${fmt(t.ndvi_2026, 2)}</td>
        <td><span class="${trapBadgeClass(t)}">${esc(trapShortTag(t))}</span></td>
        <td class="mono">${t.szer_geogr.toFixed(5)}, ${t.dlug_geogr.toFixed(5)}</td>
      </tr>`;
    }).join("");

    tbody.querySelectorAll("tr[data-id]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const found = TRAPS.find((x) => x.id_pulapki === tr.dataset.id);
        if (found) {
          state.selected = found;
          refreshWislaViews();
          byId("mapa-pulapek").scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    });
  }

  function buildGpxXml(items, title) {
    const xmlEsc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="River-SAR Teledetekcja Wisly Sentinel-2" xmlns="http://www.topografix.com/GPX/1/1">',
      `  <metadata><name>${xmlEsc(title)}</name></metadata>`,
    ];
    items.forEach((t) => {
      const nm = `${t.id_pulapki} km${t.km_wisly.toFixed(1)} (${t.brzeg})`;
      const desc = `${trapShortTag(t)} | ${t.mechanizm_opis} | Pow: ${t.pow_m2} m2 (woda P1: ${t.basen_odciety_m2} m2) | Prog H*: ${t.prog_bulwary_cm} cm (dH: ${t.zmiana_dna_cm} cm) | NDVI: ${t.ndvi_2023}->${t.ndvi_2026}`;
      lines.push(`  <wpt lat="${t.szer_geogr.toFixed(6)}" lon="${t.dlug_geogr.toFixed(6)}">`);
      lines.push(`    <name>${xmlEsc(nm)}</name>`);
      lines.push(`    <desc>${xmlEsc(desc)}</desc>`);
      lines.push("  </wpt>");
    });
    lines.push("</gpx>");
    return lines.join("\n");
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function syncStageControls(val) {
    state.stageCm = Math.max(20, Math.min(230, Math.round(Number(val) || 112)));
    const sl = byId("mapStageSlider");
    if (sl) sl.value = String(state.stageCm);
    if (byId("mapStageVal")) byId("mapStageVal").textContent = state.stageCm + " cm";
    document.querySelectorAll(".stage-preset").forEach((b) => {
      b.setAttribute("aria-pressed", String(Number(b.dataset.h) === state.stageCm));
    });
  }

  function refreshWislaViews() {
    renderInspector();
    drawTrapMap();
    drawBathyProfile();
    renderTable();
  }

  // ---------- Zdarzenia sekcji mapy, batymetrii i tabeli ----------
  byId("trapFilterGroup")?.querySelectorAll("button[data-flt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.flt;
      byId("trapFilterGroup").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      const list = getFilteredList();
      if (list.length && (!state.selected || !list.some((x) => x.id_pulapki === state.selected.id_pulapki))) {
        state.selected = list[0];
      }
      refreshWislaViews();
    });
  });

  byId("reachZoomGroup")?.querySelectorAll("button[data-reach]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.reach = btn.dataset.reach;
      byId("reachZoomGroup").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      refreshWislaViews();
    });
  });

  byId("mapStageSlider")?.addEventListener("input", (e) => {
    syncStageControls(e.target.value);
    renderInspector();
    drawTrapMap();
    drawBathyProfile();
  });

  document.querySelectorAll(".stage-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      syncStageControls(btn.dataset.h);
      renderInspector();
      drawTrapMap();
      drawBathyProfile();
    });
  });

  // Żywy odczyt wodowskazu IMGW Warszawa-Bulwary (152210170) z Workera /api/imgw-hydro
  byId("liveImgwStageBtn")?.addEventListener("click", async () => {
    const badge = byId("liveImgwBadge");
    if (badge) badge.textContent = "Pobieranie z IMGW-PIB…";
    try {
      const res = await fetch("/api/imgw-hydro");
      const data = await res.json();
      const bul = (data.stations || []).find((s) => String(s.id) === "152210170");
      if (bul && bul.stan_cm !== null) {
        syncStageControls(bul.stan_cm);
        renderInspector();
        drawTrapMap();
        drawBathyProfile();
        if (badge) {
          badge.textContent = `IMGW Warszawa-Bulwary: ${bul.stan_cm} cm${bul.przeplyw_m3s ? ` (${Math.round(bul.przeplyw_m3s)} m³/s)` : ""}`;
        }
      } else if (badge) {
        badge.textContent = "Brak bieżącego odczytu Warszawa-Bulwary (< 48 h).";
      }
    } catch (_err) {
      if (badge) badge.textContent = "Nie udało się połączyć z /api/imgw-hydro.";
    }
  });

  function pickNearestHit(canvas, hits, ev) {
    const rect = canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    let best = null, bd = 22;
    hits.forEach((h) => {
      const d = Math.hypot(mx - h.x, my - h.y);
      if (d < bd) { bd = d; best = h.t; }
    });
    if (best) {
      state.selected = best;
      refreshWislaViews();
    }
  }

  byId("wislaMapCanvas")?.addEventListener("click", (e) => pickNearestHit(byId("wislaMapCanvas"), state.mapHits, e));
  byId("bathyProfileCanvas")?.addEventListener("click", (e) => pickNearestHit(byId("bathyProfileCanvas"), state.profHits, e));

  byId("copyTrapGpsBtn")?.addEventListener("click", () => {
    const t = state.selected;
    if (!t || !navigator.clipboard) return;
    navigator.clipboard.writeText(`${t.szer_geogr.toFixed(6)}, ${t.dlug_geogr.toFixed(6)} (${t.id_pulapki} Wisła km ${t.km_wisly.toFixed(2)})`);
    const msg = byId("copyTrapMsg");
    if (msg) {
      msg.hidden = false;
      setTimeout(() => { msg.hidden = true; }, 2000);
    }
  });

  byId("exportSingleGpxBtn")?.addEventListener("click", () => {
    if (!state.selected) return;
    const xml = buildGpxXml([state.selected], `Wisła SAR ${state.selected.id_pulapki} km ${state.selected.km_wisly}`);
    triggerDownload(`wisla-${state.selected.id_pulapki.toLowerCase()}.gpx`, xml, "application/gpx+xml;charset=utf-8");
  });

  byId("exportFilteredGpxBtn")?.addEventListener("click", () => {
    const list = getFilteredList();
    if (!list.length) return;
    const xml = buildGpxXml(list, `Wisła km 515.6-558.6 filtr (${list.length} stref)`);
    triggerDownload(`wisla-pulapki-filtr-${list.length}.gpx`, xml, "application/gpx+xml;charset=utf-8");
  });

  byId("tblBankSelect")?.addEventListener("change", (e) => { state.bank = e.target.value; refreshWislaViews(); });
  byId("tblSortSelect")?.addEventListener("change", (e) => { state.sort = e.target.value; renderTable(); });
  byId("tblSearchInput")?.addEventListener("input", (e) => { state.query = e.target.value; refreshWislaViews(); });

  // Przełącznik 3 map rastrowych PNG
  byId("rasterSwitchGroup")?.querySelectorAll("button[data-img]").forEach((btn) => {
    btn.addEventListener("click", () => {
      byId("rasterSwitchGroup").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      const img = byId("rasterPreviewImg");
      if (img) img.src = btn.dataset.img;
      if (byId("rasterCaption")) byId("rasterCaption").textContent = btn.dataset.cap || "";
    });
  });

  // =========================================================================
  // 6. PLANER TAKTYCZNY CO 100 M (TEORIA KOOPMANA + RIVER-SAR 2.0 / 2.2)
  // =========================================================================
  const KP_PAR = {
    "20": { muL: -1.801636, sL: 0.628373, w0: 0.162049, w1: 0.992318, theta: 17.705167, s: 0.222908, a_km: 0.323616, b0_km: 55.297127, beta: 0.500939, tau: 0.530955, delta_zb: 0.0 },
    "22": { muL: -0.938706, sL: 1.084390, w0: 0.075872, w1: 0.838828, theta: 36.954227, s: 0.327943, a_km: 0.566236, b0_km: 37.227578, beta: 0.287340, tau: 0.596980, delta_zb: -2.005982 },
  };
  const C_NORM = 0.3989422804014327;
  const phi = (u) => C_NORM * Math.exp(-0.5 * u * u);
  function ndtr(x) {
    const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
    const sign = x < 0 ? -1 : 1;
    const z = Math.abs(x) / Math.SQRT2;
    const t = 1.0 / (1.0 + p * z);
    const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
    return 0.5 * (1.0 + sign * y);
  }
  const calkaPhi = (u) => u * ndtr(u) + phi(u);

  function cdfModel(p, xKm, tDoby, tw, q, isZb, hasWeir) {
    if (xKm <= 0) return 0.0;
    const add = Math.max(tDoby, 0.02) * Math.max(tw, 1.0);
    const w = p.w0 + (p.w1 - p.w0) * ndtr((Math.log(add) - Math.log(p.theta)) / p.s);
    const la = Math.log(p.a_km);
    const dzb = isZb ? p.delta_zb : 0.0;
    const lb = Math.max(la + 0.5, Math.log(p.b0_km) + p.beta * Math.log(Math.max(q, 0.5) / 300.0) + dzb);
    function f0(xx) {
      const lx = Math.log(Math.max(xx, 1e-9));
      const fl = ndtr((lx - p.muL) / p.sL);
      const fs = p.tau * (calkaPhi((lx - la) / p.tau) - calkaPhi((lx - lb) / p.tau)) / (lb - la);
      return (1.0 - w) * fl + w * fs;
    }
    const xMax = 172.8 * (tDoby + 0.25);
    const denom = Math.max(1e-9, f0(xMax));
    const f1 = (xx) => (xx >= xMax ? 1.0 : Math.min(1.0, f0(xx) / denom));
    let f = f1(xKm);
    if (hasWeir && xKm >= 4.5) {
      const rStop = isZb ? 0.85 : 0.25;
      f = 1.0 - (1.0 - f) * (1.0 - rStop);
    }
    return f;
  }

  const kpState = {
    timeH: 24,
    tw: 19,
    riv: "600",
    budgetMin: 360,
    cleared500: false,
    weir45: false,
    zoom: "3",
    eng: "20",
    hoverBin: -1,
    cache: null,
  };

  function computeKoopman() {
    const p = KP_PAR[kpState.eng];
    const tD = kpState.timeH / 24.0;
    const isZb = kpState.riv === "zb";
    const q = isZb ? 250.0 : Number(kpState.riv);
    const nBins = 600;
    const probs = new Float64Array(nBins);
    let prev = 0.0;
    for (let i = 0; i < nBins; i++) {
      const x1 = (i + 1) * 0.1;
      const c = cdfModel(p, i === 44 && kpState.weir45 ? 4.5001 : (i < 44 ? x1 : x1 + 0.0001), tD, kpState.tw, q, isZb, kpState.weir45);
      probs[i] = Math.max(0.0, c - prev);
      prev = c;
    }
    if (kpState.cleared500) {
      for (let i = 0; i < 5; i++) probs[i] *= 0.20;
      let s = Math.max(0, 1.0 - prev);
      for (let i = 0; i < nBins; i++) s += probs[i];
      if (s > 0) for (let i = 0; i < nBins; i++) probs[i] /= s;
    }
    const alpha = 0.25;
    let maxP = 1e-9;
    for (let i = 0; i < nBins; i++) if (probs[i] > maxP) maxP = probs[i];
    let lo = 1e-9, hi = maxP;
    for (let it = 0; it < 55; it++) {
      const mid = Math.sqrt(lo * hi);
      let tot = 0.0;
      for (let i = 0; i < nBins; i++) if (probs[i] > mid) tot += Math.log(probs[i] / mid) / alpha;
      if (tot > kpState.budgetMin) lo = mid; else hi = mid;
    }
    const mins = new Float64Array(nBins);
    let lastActive = 0, podSum = 0.0;
    for (let i = 0; i < nBins; i++) {
      if (probs[i] > hi) {
        mins[i] = Math.log(probs[i] / hi) / alpha;
        if (mins[i] >= 0.15) lastActive = i;
        podSum += probs[i] * (1.0 - Math.exp(-alpha * mins[i]));
      }
    }
    const stopKm = (lastActive + 1) * 0.1;
    let massInStop = 0.0, mass1km = 0.0;
    for (let i = 0; i <= lastActive; i++) massInStop += probs[i];
    for (let i = 0; i < 10; i++) mass1km += probs[i];
    const add = tD * Math.max(kpState.tw, 1.0);
    return { probs, mins, stopKm, lastActive, massInStop, mass1km, podSum, add, theta: p.theta };
  }

  function drawKoopman() {
    const canvas = byId("kpCanvas");
    const wrap = byId("kpPlotWrap");
    if (!canvas || !wrap) return;

    const dark = isDark();
    const cs = getComputedStyle(document.documentElement);
    const muted = cs.getPropertyValue("--ink-2").trim() || (dark ? "#b0c6d0" : "#475f6e");
    const grid = cs.getPropertyValue("--rule").trim() || (dark ? "#2c4958" : "#d0dde3");
    const colBar = dark ? "rgba(51, 140, 237, 0.72)" : "rgba(8, 123, 182, 0.74)";
    const colBarOut = dark ? "rgba(100, 116, 139, 0.25)" : "rgba(148, 163, 184, 0.35)";
    const colBarHov = dark ? "#94d4f1" : "#0d4767";
    const colEffort = dark ? "#e76624" : "#d9541a";
    const colStop = dark ? "#eb6263" : "#dc3c3d";

    const res = computeKoopman();
    byId("kpStopOut").textContent = `${fmt(res.stopKm, 1)} km (${res.lastActive + 1} × 100 m)`;
    byId("kpMassOut").textContent = `${fmt(res.massInStop * 100, 1)}% · 0–1 km: ${fmt(res.mass1km * 100, 1)}%`;
    const phase = res.add < res.theta * 0.75 ? "przed wypłynięciem (dno)" : (res.add < res.theta * 1.35 ? "okno wypływania" : "faza dryfu szerokiego");
    byId("kpRegimeOut").textContent = `${fmt(res.add, 0)} °C·d · ${phase}`;
    byId("kpPodOut").textContent = `Oczekiwana szansa wykrycia w zmianie: ${fmt(res.podSum * 100, 1)}%`;

    const showKm = kpState.zoom === "3" ? 3.0 : Math.min(60.0, Math.max(2.0, Math.ceil(res.stopKm * 1.18)));
    const showBins = Math.min(600, Math.round(showKm * 10));

    const W = Math.max(300, Math.floor(wrap.clientWidth || 640));
    const H = W < 560 ? 250 : 290;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const padL = 46, padR = 46, padT = 18, padB = 30;
    const pw = W - padL - padR;
    const ph = H - padT - padB;

    let maxPct = 1.0, maxMin = 2.0;
    for (let i = 0; i < showBins; i++) {
      maxPct = Math.max(maxPct, res.probs[i] * 100.0);
      maxMin = Math.max(maxMin, res.mins[i]);
    }
    maxPct *= 1.10;
    maxMin *= 1.12;

    ctx.font = "12px " + (cs.getPropertyValue("--sans") || "sans-serif");
    for (let g = 0; g <= 4; g++) {
      const frac = g / 4;
      const yy = padT + ph * (1 - frac);
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(padL + pw, yy); ctx.stroke();

      ctx.fillStyle = muted;
      ctx.textAlign = "right";
      const pVal = maxPct * frac;
      ctx.fillText((pVal >= 10 ? fmt(pVal, 0) : fmt(pVal, 1)) + "%", padL - 6, yy + 4);

      ctx.fillStyle = colEffort;
      ctx.textAlign = "left";
      ctx.fillText(fmt(maxMin * frac, 0) + " min", padL + pw + 6, yy + 4);
    }

    const stepKm = showKm <= 3.0 ? 0.5 : (showKm <= 10 ? 1.0 : (showKm <= 25 ? 2.0 : 5.0));
    for (let k = 0; k <= showKm + 1e-6; k += stepKm) {
      const xx = padL + (k / showKm) * pw;
      ctx.fillStyle = muted;
      ctx.textAlign = k === 0 ? "left" : (Math.abs(k - showKm) < 0.05 ? "right" : "center");
      ctx.fillText(k < 3.0 && k % 1 !== 0 ? `${Math.round(k * 1000)} m` : `${fmt(k, k % 1 ? 1 : 0)} km`, xx, padT + ph + 19);
    }

    const bw = pw / showBins;
    for (let i = 0; i < showBins; i++) {
      const x0 = padL + i * bw;
      const bh = ((res.probs[i] * 100.0) / maxPct) * ph;
      ctx.fillStyle = i === kpState.hoverBin ? colBarHov : (i <= res.lastActive ? colBar : colBarOut);
      const gap = bw > 3.5 ? 0.8 : 0.0;
      ctx.fillRect(x0 + gap / 2, padT + ph - bh, Math.max(0.8, bw - gap), bh);
    }

    ctx.strokeStyle = colEffort;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    for (let i = 0; i < showBins; i++) {
      const xc = padL + (i + 0.5) * bw;
      const yc = padT + ph - (res.mins[i] / maxMin) * ph;
      if (i === 0) ctx.moveTo(xc, yc); else ctx.lineTo(xc, yc);
    }
    ctx.stroke();

    if (res.stopKm <= showKm) {
      const xs = padL + (res.stopKm / showKm) * pw;
      ctx.strokeStyle = colStop;
      ctx.lineWidth = 1.7;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(xs, padT); ctx.lineTo(xs, padT + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = colStop;
      ctx.textAlign = xs > padL + pw - 120 ? "right" : "left";
      ctx.fillText(`Zawróć: ${fmt(res.stopKm, 1)} km`, xs + (xs > padL + pw - 120 ? -6 : 6), padT + 12);
    }

    kpState.cache = { res, padL, padT, pw, ph, showBins, W, H };
  }

  function onKpPointer(e) {
    if (!kpState.cache) return;
    const canvas = byId("kpCanvas");
    const tip = byId("kpTooltip");
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const { res, padL, padT, pw, ph, showBins, W, H } = kpState.cache;
    if (x < padL || x > padL + pw || y < padT || y > padT + ph) {
      if (kpState.hoverBin !== -1) { kpState.hoverBin = -1; drawKoopman(); }
      tip.hidden = true;
      return;
    }
    const bin = Math.max(0, Math.min(showBins - 1, Math.floor(((x - padL) / pw) * showBins)));
    if (bin !== kpState.hoverBin) { kpState.hoverBin = bin; drawKoopman(); }
    const m0 = bin * 100, m1 = (bin + 1) * 100;
    const rangeLbl = m1 <= 2000 ? `${m0}–${m1} m` : `${fmt(m0 / 1000, 1)}–${fmt(m1 / 1000, 1)} km`;
    let cum = 0;
    for (let i = 0; i <= bin; i++) cum += res.probs[i] * 100;
    const minV = res.mins[bin];
    const actionTxt = minV >= 0.2
      ? `Zalecany czas sonaru: <strong>${fmt(minV, 1)} min</strong> na tych 100 m`
      : `Poza punktem zawrócenia (${fmt(res.stopKm, 1)} km) — nie płyń dalej w tej zmianie`;
    tip.innerHTML = `<div><strong>Odcinek ${rangeLbl}</strong>${kpState.weir45 && bin === 44 ? " · PRZEGRODA!" : ""}</div>
      <div>Szansa w pasie 100 m: <strong>${fmt(res.probs[bin] * 100, 2)}%</strong> (narastająco: ${fmt(cum, 1)}%)</div>
      <div class="muted">${actionTxt}</div>`;
    tip.hidden = false;
    const tw = tip.offsetWidth || 260, th = tip.offsetHeight || 60;
    tip.style.left = Math.max(6, Math.min(W - tw - 6, x - tw / 2)) + "px";
    tip.style.top = (y > th + 16 ? y - th - 10 : Math.min(H - th - 4, y + 12)) + "px";
  }

  byId("kpCanvas")?.addEventListener("pointermove", onKpPointer);
  byId("kpCanvas")?.addEventListener("pointerdown", onKpPointer);
  byId("kpCanvas")?.addEventListener("pointerleave", () => {
    kpState.hoverBin = -1;
    if (byId("kpTooltip")) byId("kpTooltip").hidden = true;
    drawKoopman();
  });

  byId("kpTime")?.addEventListener("change", (e) => { kpState.timeH = Number(e.target.value); drawKoopman(); });
  byId("kpTemp")?.addEventListener("change", (e) => { kpState.tw = Number(e.target.value); drawKoopman(); });
  byId("kpRiver")?.addEventListener("change", (e) => {
    kpState.riv = e.target.value;
    if (kpState.riv === "zb") {
      kpState.eng = "22";
      byId("kpEngGroup")?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.eng === "22")));
    }
    drawKoopman();
  });
  byId("kpBudget")?.addEventListener("change", (e) => { kpState.budgetMin = Number(e.target.value); drawKoopman(); });
  byId("kpCleared500")?.addEventListener("change", (e) => { kpState.cleared500 = e.target.checked; drawKoopman(); });
  byId("kpWeir45")?.addEventListener("change", (e) => {
    kpState.weir45 = e.target.checked;
    if (kpState.weir45) {
      kpState.zoom = "auto";
      byId("kpZoomGroup")?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.zoom === "auto")));
    }
    drawKoopman();
  });
  byId("kpZoomGroup")?.querySelectorAll("button[data-zoom]").forEach((btn) => {
    btn.addEventListener("click", () => {
      kpState.zoom = btn.dataset.zoom;
      byId("kpZoomGroup").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      drawKoopman();
    });
  });
  byId("kpEngGroup")?.querySelectorAll("button[data-eng]").forEach((btn) => {
    btn.addEventListener("click", () => {
      kpState.eng = btn.dataset.eng;
      byId("kpEngGroup").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      drawKoopman();
    });
  });

  // ---------- Inicjalizacja i przerysowania przy zmianie motywu / rozmiaru ----------
  function redrawCanvases() {
    drawTrapMap();
    drawBathyProfile();
    drawKoopman();
  }
  if (ui.onRedraw) ui.onRedraw(redrawCanvases);
  window.addEventListener("resize", redrawCanvases);

  renderHydroStrip();
  syncStageControls(112);
  refreshWislaViews();
  drawKoopman();
})();
