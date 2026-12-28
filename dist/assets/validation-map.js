// Map values come from the approved aggregate export only. The base map is local
// Natural Earth geometry, projected at build time (scripts/validation-geography.py).
(() => {
  "use strict";

  const versions = ["2.0", "2.2"];
  const metrics = {
    n: { label: "Liczba spraw", legend: "Zweryfikowane sprawy", breaks: [16, 19, 22, 25],
      value: c => c.n_wszystkie, decimals: 0 },
    q50: { label: "Kalibracja q50", legend: "Odchylenie od 50% po dobie [p.p.]", breaks: [5, 10, 15, 20],
      value: (c, version) => Math.abs(scores(c, version).q50 - 50), decimals: 1, model: true },
    crps: { label: "CRPS", legend: "Średni błąd po dobie [km]", breaks: [3, 5, 7, 10],
      value: (c, version) => scores(c, version).crps_km, decimals: 2, model: true },
    median: { label: "Mediana dryfu", legend: "Mediana odległości przy T > 1 d [km]", breaks: [0.5, 1.5, 3.5, 5],
      value: c => c.mediana_ponad_1d_km, decimals: 2 },
  };
  const labels = {
    PL: [341, 219], CZ: [194, 319], SK: [333, 372], HU: [350, 447],
    AT: [198, 422], RO: [515, 499], "DE-E": [159, 220], LT: [468, 83],
  };
  const fmt = (n, decimals) => n.toLocaleString("pl-PL", {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  });
  const escape = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");

  // For Poland only the leave-one-river-out estimate is available.
  function scores(c, version) {
    return c[(c.kod === "PL" ? "loro_" : "rsar_") + version.replace(".", "_") + "_1d"];
  }

  function description(c) {
    return escape(c.nazwa_pl) + " · n = " + c.n_wszystkie + " · po dobie n = " + c.n_ponad_1d +
      " · mediana " + fmt(c.mediana_ponad_1d_km, 2) + " km";
  }

  function drawMap(countries, geography) {
    return `<svg class="vm-svg" viewBox="0 0 720 624" role="group" aria-label="Regiony walidacji. Wybierz obszar, aby porównać wyniki.">
      <g transform="scale(.5)">
        <path class="vm-land" d="${geography.land}"/>
        ${countries.map(c => `<path class="vm-region" role="button" tabindex="0" data-code="${c.kod}"
          aria-label="${description(c)}" d="${geography.regions[c.kod]}"><title>${description(c)}</title></path>`).join("")}
        <g class="vm-rivers" aria-hidden="true">
          ${Object.entries(geography.rivers).map(([name, path]) =>
            `<path d="${path}" stroke-width="${["Dunaj", "Wisła", "Łaba", "Odra", "Niemen"].includes(name) ? 3.6 : 2.2}"><title>${escape(name)}</title></path>`
          ).join("")}
        </g>
        <path class="vm-outline" aria-hidden="true"/>
      </g>
      <g class="vm-context" aria-hidden="true">
        <text x="284" y="58" font-style="italic">Bałtyk</text>
        <text x="591" y="211">BIAŁORUŚ</text>
        <text x="575" y="343">UKRAINA</text>
        <text x="74" y="313">NIEMCY</text>
        <text x="74" y="330" letter-spacing=".04em">poza próbą</text>
        <text x="101" y="515">WŁOCHY</text>
        <text x="339" y="572">SERBIA</text>
        <text x="508" y="612">BUŁGARIA</text>
      </g>
      <g class="vm-river-labels" aria-hidden="true">
        <text transform="translate(400,270) rotate(-82)">Wisła</text>
        <text transform="translate(257,231) rotate(45)">Odra</text>
        <text transform="translate(419,81) rotate(5)">Niemen</text>
        <text transform="translate(73,362) rotate(-17)">Dunaj</text>
        <text transform="translate(385,570) rotate(18)">Dunaj</text>
        <text transform="translate(116,187) rotate(-64)">Łaba</text>
        <text transform="translate(401,432) rotate(-46)">Cisa</text>
        <text transform="translate(615,435) rotate(49)">Prut</text>
      </g>
      <g class="vm-map-labels" aria-hidden="true">
        ${countries.map(c => {
          const [x, y] = labels[c.kod];
          return `<g transform="translate(${x},${y})" data-label="${c.kod}">
            <text class="vm-name" y="-3">${c.kod === "DE-E" ? "DE-E" : escape(c.nazwa_pl)}</text>
            <text class="vm-iso" y="-3">${c.kod}</text>
            <text class="vm-value" y="18"></text>
          </g>`;
        }).join("")}
      </g>
      <g class="vm-furniture" aria-hidden="true">
        <path d="M27 590v7h80v-7m-40 7v-4" stroke="currentColor" fill="none" stroke-width="2"/>
        <text x="67" y="585">200 km</text>
        <text x="37" y="37">N</text>
        <path d="M37 43l-8 26 8-7 8 7Z" fill="currentColor"/>
      </g>
    </svg>`;
  }

  function comparison(c, maxCRPS, maxLog) {
    const rows = [
      ["q50", "q50", "%", 100], ["q75", "q75", "%", 100], ["q90", "q90", "%", 100],
      ["crps_km", "CRPS", "km", maxCRPS], ["log_bit", "Log", "bit", maxLog],
    ];
    return `<table class="vm-table">
      <caption>Po dobie · n = ${c.n_ponad_1d} · ${c.n_rzek_ponad_1d} ${c.n_rzek_ponad_1d === 4 ? "rzeki" : "rzek"}</caption>
      <thead><tr><th scope="col">Miara</th>${versions.map(v => `<th scope="col">River-SAR ${v}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([key, title, unit, max]) =>
        `<tr><th scope="row">${title} ${unit === "%" ? "" : `<small>[${unit}]</small>`}</th>
          ${versions.map(v => {
            const n = scores(c, v)[key];
            return `<td>${fmt(n, unit === "%" ? 1 : 3)}${unit === "%" ? "%" : ""}
              <span class="vm-track" aria-hidden="true"><i style="width:${100 * n / max}%"></i></span>
            </td>`;
          }).join("")}
        </tr>`
      ).join("")}</tbody>
    </table>`;
  }

  function profile(c, maxCRPS, maxLog) {
    const base = c.kod === "PL";
    // Keep the published suppression marker as text. Also suppress old numeric
    // counts while a browser updates its cache from an earlier release.
    const reservoirs = c.n_zbiornikow;
    const smallGroup = reservoirs === "<5" || (reservoirs > 0 && reservoirs < 5);
    return `<div class="vm-sample">${base ? "Obszar bazowy · walidacja LORO" : "Ślepy test międzynarodowy"}</div>
      <dl class="vm-counts">${[
        ["Sprawy", c.n_wszystkie], ["T > 1 d", c.n_ponad_1d],
        ["Rzeki", c.n_rzek_wszystkie], ["Zbiorniki", smallGroup ? "<5" : reservoirs],
      ].map(([label, count]) => `<div><dt>${label}</dt><dd>${escape(count)}</dd></div>`).join("")}</dl>
      ${smallGroup ? '<p class="vm-suppressed">Dla mniej niż pięciu zbiorników ukrywamy dokładną liczbę.</p>' : ""}
      <div class="vm-median">Mediana dryfu przy T &gt; 1 d <strong>${fmt(c.mediana_ponad_1d_km, 2)} km</strong></div>
      ${comparison(c, maxCRPS, maxLog)}
      <p class="vm-explainer">Dla q50, q75 i q90 celem jest odpowiednio 50%, 75% i 90%. W CRPS i Log lepszy jest niższy wynik.</p>
      <p class="vm-range"><b>Badane rzeki</b> ${escape(c.zakres)}</p>
      ${base ? '<p class="vm-range">16 mostów operacyjnych IMGW-PIB na 7 rzekach. Polska jest poza próbą ślepego testu.</p>' : ""}
      ${c.kraje_zwiazkowe ? '<p class="vm-range"><b>Zasięg</b> Berlin, Brandenburgia, Saksonia, Saksonia-Anhalt, Turyngia i Meklemburgia-Pomorze Przednie.</p>' : ""}`;
  }

  window.renderValidationMap = function (root, stats) {
    const countries = [stats.polska_karta_bazowa, ...stats.kraje_mapa_7_sasiadow];
    const byCode = new Map(countries.map(c => [c.kod, c]));
    // Consistent bar scales across every region and both versions.
    const all = countries.flatMap(c => versions.map(v => scores(c, v)));
    const maximum = key => Math.ceil(Math.max(...all.map(s => s[key])));
    const maxCRPS = maximum("crps_km");
    const maxLog = maximum("log_bit");
    const geography = window.riverSarGeography;
    let selected = "CZ";
    let displayed;
    let metric = "n";
    let version = "2.0";
    root.innerHTML = `<div class="vm-box">
      <div class="vm-tools">
        <div class="vm-metrics" role="group" aria-label="Barwienie regionów">
          ${Object.entries(metrics).map(([key, m]) =>
            `<button type="button" data-metric="${key}">${m.label}</button>`).join("")}
        </div>
        <div class="vm-heading">7 krajów testu i Polska</div>
        <div class="vm-versions" role="group" aria-label="Wersja modelu na mapie" hidden>
          <span>River-SAR</span>
          ${versions.map(v => `<button type="button" data-version="${v}">${v}</button>`).join("")}
        </div>
      </div>
      <div class="vm-layout">
        <div class="vm-figure">
          <div class="vm-picture">${geography ? drawMap(countries, geography) :
            '<p>Podkład mapy jest niedostępny. Wybierz obszar z listy.</p>'}</div>
          <div class="vm-key" aria-live="polite"></div>
        </div>
        <div class="vm-side">
          <div class="vm-selector">
            <select class="vm-country" aria-label="Wybierz kraj lub obszar">
              ${countries.map(c => `<option value="${c.kod}">${escape(c.nazwa_pl)}</option>`).join("")}
            </select>
            <span class="vm-code" aria-hidden="true"></span>
          </div>
          <div class="vm-profile"></div>
        </div>
      </div>
      <div class="vm-foot"><span>Wybierz obszar na mapie lub z listy. Małe próby krajowe ograniczają precyzję porównań.</span>
        <a href="https://www.naturalearthdata.com/">Granice i rzeki · Natural Earth</a></div>
    </div>`;
    const el = selector => root.querySelector(selector);
    const paths = [...root.querySelectorAll(".vm-region")];
    const selector = el(".vm-country");

    function recolour() {
      const m = metrics[metric];
      for (const button of root.querySelectorAll("[data-metric]")) {
        button.setAttribute("aria-pressed", String(button.dataset.metric === metric));
      }
      el(".vm-versions").hidden = !m.model;
      el(".vm-heading").hidden = !!m.model;
      for (const button of root.querySelectorAll("[data-version]")) {
        button.setAttribute("aria-pressed", String(button.dataset.version === version));
      }
      for (const path of paths) {
        const c = byCode.get(path.dataset.code);
        const value = m.value(c, version);
        const band = m.breaks.filter(n => value >= n).length;
        path.style.fill = `var(--vm-fill-${band})`;
        const label = el(`[data-label="${c.kod}"]`);
        label.querySelector(".vm-value").textContent = fmt(value, m.decimals);
        label.dataset.band = band;
        path.setAttribute("aria-label", `${description(c)}. ${m.legend} · ${fmt(value, m.decimals)}`);
      }
      const ticks = m.breaks.map(v => fmt(v, Number.isInteger(v) ? 0 : 1));
      const scale = [`&lt; ${ticks[0]}`, ...ticks.slice(1).map((v, i) =>
        metric === "n" ? `${ticks[i]}–${Number(v) - 1}` : `${ticks[i]}–&lt;${v}`), `≥ ${ticks.at(-1)}`];
      el(".vm-key").innerHTML = `<strong>${m.legend}${m.model ? " · " + version + " · mniej znaczy lepiej" : ""}</strong>
        <div class="vm-scale">${scale.map((text, i) =>
          `<span><i style="background:var(--vm-fill-${i})"></i>${text}</span>`).join("")}</div>`;
    }

    function show(code, commit = false) {
      if (commit) {
        selected = code;
        for (const path of paths) path.setAttribute("aria-pressed", String(path.dataset.code === selected));
      }
      if (displayed === code) return;
      displayed = code;
      selector.value = code;
      el(".vm-code").textContent = code;
      el(".vm-profile").innerHTML = profile(byCode.get(code), maxCRPS, maxLog);
      if (geography) el(".vm-outline").setAttribute("d", geography.regions[code]);
    }

    for (const button of root.querySelectorAll("[data-metric], [data-version]")) {
      button.addEventListener("click", () => {
        if (button.dataset.metric) metric = button.dataset.metric;
        if (button.dataset.version) version = button.dataset.version;
        recolour();
      });
    }
    selector.addEventListener("change", () => show(selector.value, true));
    for (const path of paths) {
      const code = path.dataset.code;
      path.addEventListener("pointerenter", e => {
        if (e.pointerType === "mouse") show(code);
      });
      path.addEventListener("focus", () => show(code));
      path.addEventListener("click", () => show(code, true));
      path.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          show(code, true);
        }
      });
    }
    const picture = el(".vm-picture");
    picture.addEventListener("pointerleave", () => {
      show(picture.querySelector(".vm-region:focus-visible")?.dataset.code ?? selected);
    });
    picture.addEventListener("focusout", e => {
      if (!picture.contains(e.relatedTarget)) show(selected);
    });
    recolour();
    show(selected, true);
    // The atlas table can bring a chosen region back into view without
    // synthesising mouse events or rebuilding the map.
    return {
      selectRegion(code) {
        if (!byCode.has(code)) return;
        show(code, true);
        selector.focus({ preventScroll: true });
        root.scrollIntoView({ block: "start" });
      },
    };
  };
})();
