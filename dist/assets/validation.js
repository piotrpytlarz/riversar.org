// Jedynym źródłem statystyk etapu IV jest publiczny eksport. Awaria jego
// odczytu nie może blokować niezależnego kalkulatora ani testów historycznych.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const number = (v, d = 1) => v.toFixed(d).replace(".", ",").replace("-", "−");
  const signed = n => (n > 0 ? "+" : "") + number(n, 3);
  const band = ([m, lo, hi], f = signed) => `${f(m)} [${f(lo)}; ${f(hi)}]`;
  const models = ["2_0", "2_2e"];
  const levels = [50, 75, 90];
  const legend = '<div class="v-legend"><span>River-SAR 2.0</span><span>River-SAR 2.2</span></div>';

  function overview() {
    const geo = window.riverSarGeography;
    if (!geo) return;
    $("regionOverview").innerHTML = `
      <path d="${geo.land}" class="context" />
      ${Object.entries(geo.regions).map(([code, d]) => `<path class="${code === "PL" ? "base-country" : "test-country"}" d="${d}"/>`).join("")}
      <path d="${Object.values(geo.rivers).join(" ")}" class="waterways"/>`;
  }

  function calibration(p) {
    // Every row uses the same scale from 0 to 100. Symbols identify both
    // models even when the figure is printed without colour.
    const x = n => 53 + n * 3.03;
    const describe = levels.map(l => `q${l} — ${models.map((k, i) =>
      `${i ? "2.2" : "2.0"} ${band(p[k]["do_q" + l + "_proc"], number)}%`).join(", ")}`).join(". ");
    return `<svg role="img" aria-labelledby="calTitle calDesc" viewBox="0 0 442 226">
      <title id="calTitle">Udział odnalezień w odcinku po dobie, w procentach</title>
      <desc id="calDesc">Punkt i przedział ufności 95%. ${describe}.</desc>
      ${[0,25,50,75,100].map(t => `<path class="v-grid" d="M${x(t)} 12v183"/><text x="${x(t)}" y="218" text-anchor="middle">${t}%</text>`).join("")}
      ${levels.map((l,i) => {
        const y = 39 + 64 * i;
        return `<text class="v-label" x="0" y="${y+5}">q${l}</text>
          <path class="target" d="M${x(l)} ${y-27}v54"/>
          ${models.map((key,j) => {
            const [m, a, b] = p[key]["do_q" + l + "_proc"];
            const cy = y - 11 + 22 * j;
            return `<g class="v${j}">
              <path class="v-ci" d="M${x(a)} ${cy}H${x(b)} M${x(a)} ${cy-5}v10 M${x(b)} ${cy-5}v10"/>
              ${j ? `<rect x="${x(m)-5}" y="${cy-5}" width="10" height="10"/>` : `<circle cx="${x(m)}" cy="${cy}" r="5.6"/>`}
              <text class="v-score" x="440" y="${cy+5}" text-anchor="end">${number(m)}%</text></g>`;
          }).join("")}`;
      }).join("")}</svg>`;
  }

  function regimes(river, reservoir) {
    const x = n => 4 + n * 46;
    return `<svg role="img" aria-labelledby="regTitle regDesc" viewBox="0 0 442 226">
      <title id="regTitle">Błąd CRPS w kilometrach, mniejszy wynik jest lepszy</title>
      <desc id="regDesc">W kolejności 2.0 i 2.2. ${[river,reservoir].map((r,i) =>
        `${i ? "Zbiorniki" : "Rzeki"} — ${models.map(k => number(r[k].crps_km, 3)).join(" i ")} km.`).join(" ")}</desc>
      ${[0,2,4,6,8].map(t => `<path class="v-grid" d="M${x(t)} 32v59m0 42v62"/><text x="${x(t)}" y="218" text-anchor="middle">${t}</text>`).join("")}
      ${[river,reservoir].map((r,i) => `<text class="v-label" x="4" y="${19+102*i}">${i ? "Zbiorniki zaporowe" : "Rzeki płynące"} · n = ${r.n}</text>
        ${models.map((k,j) => {
          const value = r[k].crps_km, y = 34 + i*102 + j*29;
          return `<g class="v${j}"><rect x="4" y="${y}" width="${x(value)-4}" height="18" rx="2"/>
            <text class="v-score" x="${x(value)+10}" y="${y+15}">${number(value,3)}</text></g>`;
        }).join("")}`).join("")}</svg>`;
  }

  function horizonTable(rows) {
    return `<details class="more"><summary>Od 6 godzin do 7 dób · wszystkie horyzonty prognozy</summary>
      <div class="more-body"><p class="small muted">Kolejne wiersze częściowo obejmują te same sprawy. Różnice liczono jako 2.2 minus 2.0. W nawiasach podano 95% przedziały ufności. Wartość ujemna przemawia za 2.2.</p>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Tabela horyzontów">
      <table class="v-table"><caption>Sprawy otwarte · czas bez odnalezienia</caption>
        <thead><tr><th>Czas</th><th>Spraw / rzek</th><th>Model</th><th>q50</th><th>q75</th><th>q90</th><th>CRPS [km]</th><th>Log [bit]</th><th>ΔCRPS [km]</th><th>ΔLog [bit]</th></tr></thead>
        <tbody>${rows.map(r => [r.rsar_2_0, r.rsar_2_2].map((m,i) => `<tr>
          ${i ? "" : `<th scope="rowgroup" rowspan="2">${r.t_od_d < 1 ? r.t_od_d * 24 + " h" : r.t_od_d + " d"}</th><td rowspan="2">${r.n} / ${r.n_rzek}</td>`}
          <th scope="row">${i ? "2.2" : "2.0"}</th>${levels.map(l => `<td>${number(m["q"+l])}%</td>`).join("")}
          <td>${number(m.crps_km,3)}</td><td>${number(m.log_bit,3)}</td>
          ${i ? "" : `<td rowspan="2">${band(r.delta_2_2_minus_2_0_crps)}</td><td rowspan="2">${band(r.delta_2_2_minus_2_0_log)}</td>`}</tr>`).join("")).join("")}</tbody>
      </table></div></div></details>`;
  }

  function proof(hash, label) {
    return `<button class="copy-hash" type="button" data-hash="${hash}" aria-label="Kopiuj SHA-256, ${label}" title="${hash}">
      <code>${hash.slice(0,8)}…</code><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="17" height="17"><rect x="7" y="7" width="10" height="11" rx="1.5"/><path d="M4 13H2V2h10v2"/></svg></button>`;
  }

  function timeline(stats) {
    const sha = stats.zamrozenie_sha256, training = stats.zbior_uczacy_2_2_global_341;
    const test = stats.slepy_test_7_krajow_ogolem;
    const previous = window.RSAR?.data?.nowyTest?.wynik;
    const secondTest = previous
      ? `Ślepy test objął ${previous.n} nowych spraw międzynarodowych, w tym ${previous.pytanie_glowne.n} po dobie.`
      : "Wynik wcześniejszego testu jest chwilowo niedostępny.";
    const stages = [
      ["24–25 XII", "1.x → 2.0", "Pierwsza kontrola", sha.rsar_2_0_zamrozenie,
        "Model dopasowano na 112 sprawach z 33 rzek i sprawdzono na 109 odłożonych sprawach. Po dobie (n = 77) q50 objął 38,2% [26,8; 48,1%]. Przy znanym czasie model 2.0 spełnił kryteria kalibracji i uzyskał mniejszą stratę kwantylową niż 1.7. Nie wykazano przewagi nad rozkładem ze zbioru uczącego z podziałem według czasu."],
      ["25 XII", "2.1", "Zmiana odrzucona", sha.rsar_2_1_zamrozenie,
        "Pochylenie szerokiej składowej (κ = 0,126) i dwuskładnikowy model czasu nie poprawiły 2.0 zgodnie z regułą protokołu. " + secondTest],
      ["26–27 XII", "2.2e", "Wybór kandydata", sha.rsar_2_2_zamrozenie,
        `Drugi odczyt i arbitraż dały ${training.n_polska} spraw z ${training.n_rzek_polska} polskich rzek. Po dodaniu ${training.n_zagranica} spraw zagranicznych powstała baza global_341 (${training.n_rzek} rzek, ${training.n_zbiornikow} spraw na zbiornikach). Z siedmiu wariantów wybrano 2.2e z 11 parametrami odległości.`],
      ["27 XII", "2.0 a 2.2", "Pozostaje 2.0", sha.slepy_test_wynik_sha256,
        `Po zamrożeniu 2.2 zebrano w językach narodowych ${test.n_spraw} nowych spraw z ${test.n_rzek} rzek, w tym ${test.n_zbiornikow} spraw zbiornikowych. Ślepy drugi odczyt dał ${number(test.zgodnosc_odczytu1_i_odczytu2_bez_sporu_proc)}% zgodności bez sporu. Spory rozstrzygnięto przed oceną.`],
    ];
    $("protokoly").innerHTML = `
      <p class="kicker">Dokumentacja · grudzień 2026</p>
      <h3>Cztery etapy walidacji</h3>
      <p class="prose">Trzy pierwsze skróty SHA-256 identyfikują zestawy plików zamrożone przed otwarciem wyników. Ostatni identyfikuje wynik testu. Kliknij skrót, aby skopiować go w całości.</p>
      <ol class="timeline">${stages.map(([date, model, title, hash, text],i) =>
        `<li><svg class="stage-point" aria-hidden="true" viewBox="0 0 24 24" fill="var(--page)" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/><path d="${["M7 12h10M12 7v10","M8 8l8 8m0-8-8 8","M7 12h10m-5-5 5 5-5 5","M6 12l4 4 8-8"][i]}" fill="none"/></svg>
        <div class="v-date">Etap ${["I","II","III","IV"][i]} · ${date}</div>
        <h4>${model}</h4><strong>${title}</strong><p>${text}</p>
        <div>${i === 3 ? "Wynik" : "Protokół"} ${proof(hash, title)}</div></li>`).join("")}</ol>
      <div id="copyStatus" role="status"></div>
      <details class="more"><summary>Etap III · dlaczego wybrano 2.2e</summary>
      <div class="more-body prose"><p>Warianty 2.2a–2.2g porównano po wyłączeniu kolejno każdej ze ${training.n_rzek} rzek (LORO) i w teście czasowym z uczeniem na latach 2005–2021 oraz oceną na latach 2022–2026.</p>
      <p>W wariantach b–d lewostronne cenzorowanie odległości umownych sprowadzało typowy zasięg składowej lokalnej do około 70 m. W f i g przedział 95% dla κ [−0,365; +0,643] obejmował zero. Wybrano prostszy model bez tego parametru.</p>
      <p>W 2.2e przegrody uwzględniono w wiarygodności przedziałowej. Dla zbiorników δ<sub>zb</sub> = −2,006 [−3,401; −0,863] skraca górną granicę b(Q) około 7,4 razy. W LORO po dobie CRPS wyniósł ${number(training.loro_1d_2_2e.crps_km,3)} km, w Polsce ${number(training.loro_1d_polska_140["2_2e"].crps_km,3)} km, na zbiornikach 0,276 km.</p></div></details>`;
    $("protokoly").addEventListener("click", async event => {
      const button = event.target.closest("[data-hash]");
      if (!button) return;
      const hash = button.dataset.hash;
      try {
        await navigator.clipboard.writeText(hash);
        $("copyStatus").textContent = "Skopiowano SHA-256 · " + hash.slice(0,8) + "…";
      } catch {
        $("copyStatus").textContent = "Skopiuj pełny skrót ręcznie — " + hash;
      }
    });
  }

  function render(stats) {
    const t = stats.slepy_test_7_krajow_ogolem, g = stats.zbior_uczacy_2_2_global_341;
    const p = t.pytanie_glowne_1d, flow = t.rezimy_fizyczne_1d.tylko_rzeka_plynaca;
    const lake = t.rezimy_fizyczne_1d.zbiornik_zaporowy, known = t.czas_znany_137;
    const a = p["2_0"], b = p["2_2e"], diff = p.roznica_2_2_minus_2_0;
    const pl = stats.polska_karta_bazowa, times = stats.horyzonty_otwarte_slepy_test;
    const byCountry = Object.fromEntries(stats.kraje_mapa_7_sasiadow.map(c => [c.kod, c]));
    const fmt3 = n => number(n,3);
    const scores = (values, unit = "%") => values.map(v => number(v) + unit).join(" / ");
    const cut = "−" + number(lake.redukcja_bledu_crps_proc,0) + "%";
    const f = l => a["do_q" + l + "_proc"][0];
    $("overviewTest").textContent = `7 krajów · ${t.n_spraw} spraw`;
    $("overviewBase").textContent = `Polska · ${pl.n_wszystkie} spraw`;
    $("introVerdict").textContent = `Odcinek dla połowy odnalezień objął ${number(f(50))}% po dobie.`;
    $("reservoirNote").textContent = `W ${lake.n} sprawach po dobie mediana wyniosła ${number(lake.mediana_obs_km,2)} km. Mnożnik ×0,135 w wersji 2.2 dotyczy górnej granicy szerokiej składowej. Nie przeliczaj w ten sposób wyniku 2.0.`;
    $("validationSummary").innerHTML = `<div class="summary-strip">
      <div><span>Spraw po dwóch odczytach</span><b>${g.n_spraw + t.n_spraw}</b><small>${g.n_spraw} w bazie + ${t.n_spraw} w ślepym teście</small></div>
      <div><span>Pokrycie po dobie · 2.0</span><b>${scores(levels.map(f))}</b><small>Zakładano 50% / 75% / 90% · n = ${p.n}</small></div>
      <div><span>CRPS na zbiornikach · 2.2</span><b>${cut}</b><small>${number(lake["2_0"].crps_km,2)} → ${number(lake["2_2e"].crps_km,2)} km · n = ${lake.n}</small></div>
      <a href="#protokoly"><span>Protokoły SHA-256</span><b>3</b><small>Sprawdź skróty ↘</small></a>
    </div>`;
    $("comparison").innerHTML = `
      <div class="figure-head"><h3>Ślepy test w siedmiu krajach</h3>${legend}</div>
      <p>Po dobie bez odnalezienia w analizie pozostało <strong>${p.n} ze ${t.n_spraw} spraw</strong> z ${p.n_rzek} rzek. Sprawy z tego samego zdarzenia dzielą wagę. Litera q oznacza kwantyl. Na przykład odcinek od miejsca wejścia do q50 powinien obejmować połowę odnalezień.</p>
      <div class="cols cols-2">
        <figure class="panel"><h4>Kalibracja odcinków</h4>
        ${calibration(p)}
        <figcaption>Poziome kreski pokazują 95% przedziały ufności z 10 000 losowań całych rzek. Pionowe linie przerywane oznaczają cel. W wersji 2.2 odcinek q75 jest za krótki.</figcaption></figure>
        <figure class="panel" id="zbiorniki"><h4>Błąd rozkładu odległości · CRPS [km]</h4>
        ${regimes(flow,lake)}
        <figcaption>Im krótszy słupek, tym mniejszy błąd. Na rzekach płynących niższy CRPS ma 2.0. Na zbiornikach wynik 2.2 jest ponad trzykrotnie niższy, przy małej próbie.</figcaption></figure>
      </div>
      <div class="decision" id="regula">
        <h4>Dlaczego kalkulator pozostał przy 2.0</h4>
        <p>Obie wersje spełniły główne kryterium P1 dla q50. Wersja 2.0 była bliżej celu (${number(f(50))}% wobec ${number(b.do_q50_proc[0])}%) i miała niższy średni CRPS. Tylko 2.0 spełniła jednocześnie trzy kryteria kalibracji K1o. Różnice CRPS i Log między wersjami nie są istotne statystycznie.</p>
      </div>
      <details class="more"><summary>Reguła wdrożenia i dokładne wyniki z przedziałami 95%</summary>
        <div class="more-body">
          <p>Protokół wymagał co najmniej 80 spraw po dobie z co najmniej 10 rzek, zgodności q50 dla 2.2 i braku wykazanego pogorszenia CRPS lub Log. Ponadto 2.2 musiała być bliżej 50% lub przy zgodności obu wersji mieć niższy CRPS. Ten ostatni warunek nie został spełniony.</p>
          <div class="table-scroll" tabindex="0" role="region" aria-label="Wyniki P1"><table class="v-table"><caption>Sprawa otwarta po dobie · odsetki ważone</caption>
          <thead><tr><th scope="col">Miara</th><th scope="col">2.0</th><th scope="col">2.2</th></tr></thead><tbody>
          ${[...levels.map(l => ["q"+l+" [%]", "do_q"+l+"_proc",number]), ["CRPS [km]","crps_km",fmt3],["Log [bit]","log_bit",fmt3]].map(([label,key,format]) =>
            `<tr><th scope="row">${label}</th><td>${band(a[key],format)}</td><td>${band(b[key],format)}</td></tr>`).join("")}
          </tbody></table></div>
          <p>Różnica 2.2 − 2.0 wyniosła ${band(diff.crps_km)} km dla CRPS i ${band(diff.log_bit)} bit dla Log. Oba przedziały obejmują zero. W porównaniu z rozkładem bez modelu (${fmt3(b.crps_km[0]-b.crps_wobec_bez_modelu_km[0])} km) wykazano przewagę 2.2 w CRPS, Δ = ${band(b.crps_wobec_bez_modelu_km)} km.</p>
          <p class="small muted">CRPS mierzy odległość między rozkładem prognozy a obserwacją. Log mierzy, jak małe prawdopodobieństwo przypisano przedziałowi odnalezienia. W obu miarach mniej znaczy lepiej.</p>
        </div></details>
        ${horizonTable(times)}`;
    $("mapProof").textContent = "SHA-256 · " + stats.zamrozenie_sha256.rsar_2_2_zamrozenie.slice(0,8) + "…";
    const crps = c => ["2_2", "2_0"].map(v => fmt3(c["rsar_"+v+"_1d"].crps_km)).join(" wobec ");
    $("findings").innerHTML = `
      <h3>Co zmienia charakter rzeki</h3>
      <div class="cols cols-3">
        <article class="panel"><p class="kicker">Rzeki płynące</p><h4>Kalibracja 2.0 w nowej próbie</h4>
        <p>Na samych rzekach (n = ${flow.n}) pokrycie wyniosło ${scores(flow["2_0"].q50_q75_q90)}. W Polsce q50 obejmował ${number(pl.loro_2_0_1d.q50)}%, na zbiornikach aż 83,3%. Różnicę może tłumaczyć większy udział małych rzek nizinnych i zbiorników w polskiej próbie.</p></article>
        <article class="panel"><p class="kicker">Zbiorniki zaporowe</p><h4>${cut} błędu CRPS w wersji 2.2</h4>
        <p>Przy wejściu do wody stojącej poprawka δ<sub>zb</sub> = −2,006 ogranicza zasięg szerokiej składowej. Log spadł z ${fmt3(lake["2_0"].log_bit)} do ${fmt3(lake["2_2e"].log_bit)} bit (Δ = ${signed(lake["2_2e"].log_bit-lake["2_0"].log_bit)} bit). Mimo poprawy q50 objął ${number(lake["2_2e"].q50_q75_q90[0])}%, powyżej celu. Porównanie całych wersji nie izoluje wpływu samej poprawki.</p></article>
        <article class="panel"><p class="kicker">Hipoteza dla 2.3</p><h4>Czy próg θ zależy od przepływu?</h4>
        <p>Na mniejszych rzekach Polski, Czech, Słowacji i wschodnich Niemiec warto sprawdzić próg około 37 °C·d. W dużych dorzeczach, m.in. Dunaju, Cisy i Niemna, silniejszy nurt może wcześniej oddalać ciało od miejsca wejścia. Warto więc sprawdzić, czy próg θ(Q) spada do około 18 °C·d.</p></article>
      </div>
      <details class="more"><summary>Znany czas, krótkie horyzonty i różnice między krajami</summary>
      <div class="more-body prose">
        <p><strong>Znany czas do odnalezienia (n = ${t.n_spraw}).</strong> Wersja 2.2 obniżyła CRPS z ${fmt3(known["2_0"].crps_km)} do ${fmt3(known["2_2e"].crps_km)} km, a Log z ${fmt3(known["2_0"].log_bit)} do ${fmt3(known["2_2e"].log_bit)} bit. Pokrycie centralnych przedziałów 50/80/90% wzrosło z ${scores(known["2_0"].pokrycie_50_80_90)} do ${scores(known["2_2e"].pokrycie_50_80_90)}. Poniżej q05 znalazło się ${number(known["2_2e"].ponizej_q05_proc)}% zamiast ${number(known["2_0"].ponizej_q05_proc)}%. Ten test dotyczy rozkładu odległości, a nie odtwarzania miejsca wejścia.</p>
        <p><strong>Po 6 i 12 godzinach bez odnalezienia</strong> q50 modelu 2.2 objął odpowiednio ${number(times[0].rsar_2_2.q50)}% i ${number(times[1].rsar_2_2.q50)}%. Po 6 godzinach poprawa Log wyniosła ${band(times[0].delta_2_2_minus_2_0_log)} bit. CRPS w obu horyzontach był wyższy niż w 2.0.</p>
        <p><strong>W Czechach</strong> CRPS wersji 2.2 był niższy niż w 2.0 (${crps(byCountry.CZ)} km), podobnie we wschodnich Niemczech (${crps(byCountry["DE-E"])} km). Na Słowacji 2.2 osiągnęła ${scores(levels.map(l => byCountry.SK.rsar_2_2_1d["q"+l]))}. Mediany dryfu po dobie w Austrii, na Węgrzech, Litwie i w Rumunii wyniosły kolejno ${["AT","HU","LT","RO"].map(k => number(byCountry[k].mediana_ponad_1d_km,2)).join(", ")} km. Porównania krajowe są opisowe. Nie ustalają przyczyny różnic.</p>
      </div></details>`;
    timeline(stats);
    if (window.renderValidationMap) window.renderValidationMap($("validationMap"), stats);
    else $("validationMap").textContent = "Mapa jest niedostępna. Statystyki znajdziesz w sekcji Dane i metodologia.";
  }

  overview();
  fetch("/assets/data/validation.json?v=28")
    .then(response => {
      if (!response.ok) throw new Error("Brak statystyk");
      return response.json();
    })
    .then(stats => {
      document.dispatchEvent(new CustomEvent("rsar:validation", { detail: stats }));
      render(stats);
      // The browser may have resolved a fragment against an empty section.
      const id = location.hash.slice(1);
      if (["wiarygodnosc","mapa-walidacji","regula","zbiorniki","protokoly","test20","test21","granice","dane"].includes(id)) {
        $(id)?.scrollIntoView();
      }
    })
    .catch(error => {
      console.error("River-SAR", error);
      $("validationMap").textContent = "Nie udało się otworzyć mapy i wyników. Odśwież stronę po odzyskaniu połączenia.";
      $("validationSummary").textContent = "Pełne wyniki chwilowo niedostępne.";
    });
})();
