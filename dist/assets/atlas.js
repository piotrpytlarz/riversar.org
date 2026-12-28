// The atlas reads the same public aggregates as the front page. The geographic
// background is self-contained and has no event layer or external tile requests.
(() => {
  "use strict";

  const { fmt, esc, registerOffline } = window.RSAR.ui;
  const byId = id => document.getElementById(id);
  const mapRoot = byId("validationMap");
  const results = byId("porownanie");
  registerOffline(byId("pwaStatus"));

  // On narrow screens the two tables always show the same columns.
  const switches = results.querySelectorAll("[data-view-key]");
  for (const button of switches) {
    button.addEventListener("click", () => {
      results.dataset.view = button.dataset.viewKey;
      for (const other of switches) other.setAttribute("aria-pressed", String(other === button));
    });
  }

  const header = `<thead><tr>
    <th scope="col">Obszar</th>
    <th class="sample" scope="col">Sprawy</th>
    <th class="sample" scope="col">T &gt; 1 d</th>
    <th class="sample" scope="col">Mediana <span>[km]</span></th>
    <th class="version" scope="col">Model</th>
    <th class="coverage" scope="col">q50</th>
    <th class="coverage" scope="col">q75</th>
    <th class="coverage" scope="col">q90</th>
    <th class="scores" scope="col">CRPS <span>[km]</span></th>
    <th class="scores" scope="col">Log <span>[bit]</span></th>
  </tr></thead>`;

  // Use the pooled rates and scores in the export. An average of country
  // percentages would give every country the same weight.
  function group(country, scores, pooled = false) {
    const { kod, nazwa_pl, n_wszystkie, n_ponad_1d, mediana_ponad_1d_km } = country;
    const label = pooled ? "Łącznie" :
      `<button type="button" class="atlas-pick" data-region="${esc(kod)}" aria-controls="validationMap"
        aria-label="Pokaż na mapie – ${esc(nazwa_pl)}">${esc(nazwa_pl)} <span aria-hidden="true">↑</span></button>`;
    const common = `<th scope="rowgroup" rowspan="2">${label}</th>
      <td class="sample" rowspan="2">${esc(n_wszystkie)}</td>
      <td class="sample" rowspan="2">${esc(n_ponad_1d)}</td>
      <td class="sample" rowspan="2">${fmt(mediana_ponad_1d_km, 2)}</td>`;
    const rows = scores.map((s, index) => {
      const rate = q => pooled ? s["do_q" + q + "_proc"][0] : s["q" + q];
      const value = key => pooled ? s[key][0] : s[key];
      return `<tr>${index ? "" : common}
        <th class="version" scope="row">${index ? "2.2" : "2.0"}</th>
        ${[50, 75, 90].map(q => `<td class="coverage">${fmt(rate(q), 1)}%</td>`).join("")}
        <td class="scores">${fmt(value("crps_km"), 3)}</td>
        <td class="scores">${fmt(value("log_bit"), 3)}</td>
      </tr>`;
    }).join("");
    return pooled ? `<tfoot>${rows}</tfoot>` : `<tbody>${rows}</tbody>`;
  }

  function render(stats) {
    const test = stats.slepy_test_7_krajow_ogolem;
    const p1 = test.pytanie_glowne_1d;
    const base = stats.polska_karta_bazowa;
    const regions = stats.kraje_mapa_7_sasiadow;
    const map = window.renderValidationMap(mapRoot, stats);

    byId("atlasTotals").innerHTML = `
      <div><dt>Ślepy test · ${regions.length} krajów</dt><dd>${test.n_spraw} spraw · ${test.n_rzek} rzek</dd></div>
      <div><dt>Baza polska</dt><dd>${base.n_wszystkie} spraw · ${base.n_rzek_wszystkie} rzek</dd></div>`;
    byId("atlasProof").textContent = "SHA-256 · " + stats.zamrozenie_sha256.rsar_2_2_zamrozenie.slice(0, 8) + "…";
    byId("atlasSample").textContent =
      `Po dobie poszukiwania wciąż trwały w ${p1.n} ze ${test.n_spraw} spraw. Dla tej grupy (T > 1 d), obejmującej ${p1.n_rzek} rzek, podajemy medianę dryfu i wyniki obu modeli.`;
    byId("baseDescription").textContent =
      `W Polsce do porównania po dobie weszło ${base.n_ponad_1d} z ${base.n_wszystkie} spraw. W każdej rundzie walidacji LORO sprawdzano prognozy na rzece pominiętej przy dopasowaniu. Polska pozostaje poza próbą ślepego testu.`;
    const total = {
      n_wszystkie: test.n_spraw,
      n_ponad_1d: p1.n,
      mediana_ponad_1d_km: test.mediana_obs_ponad_1_dobe_km,
    };
    byId("atlasComparison").innerHTML = header +
      regions.map(c => group(c, [c.rsar_2_0_1d, c.rsar_2_2_1d])).join("") +
      group(total, [p1["2_0"], p1["2_2e"]], true);
    byId("atlasBase").innerHTML = header + group(base, [base.loro_2_0_1d, base.loro_2_2_1d]);
    for (const button of results.querySelectorAll("[data-region]")) {
      button.addEventListener("click", () => map.selectRegion(button.dataset.region));
    }
  }

  fetch("/assets/data/validation.json?v=29")
    .then(response => {
      if (!response.ok) throw new Error("Brak statystyk");
      return response.json();
    })
    .then(render)
    .catch(() => {
      results.hidden = true;
      mapRoot.innerHTML = '<p class="note note-limit" role="alert">Nie udało się otworzyć atlasu. Sprawdź połączenie i <a href="/mapy/">spróbuj ponownie</a>.</p>';
    })
    .finally(() => mapRoot.setAttribute("aria-busy", "false"));
})();
