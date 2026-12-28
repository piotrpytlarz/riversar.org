import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const file = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const exported = file("dist/assets/data/validation.json");
const stats = JSON.parse(exported);
const sample = stats.slepy_test_7_krajow_ogolem;
const p = sample.pytanie_glowne_1d;
const countries = stats.kraje_mapa_7_sasiadow;
const hashes = stats.zamrozenie_sha256;

test("agregaty przechodzą kontrolę skrótu, a próby krajowe i reżimy mają poprawne mianowniki", () => {
  assert.ok(!("najdalej_km" in sample));
  const sum = key => countries.reduce((n, c) => n + c[key], 0);
  assert.equal(sum("n_wszystkie"), sample.n_spraw);
  assert.equal(sum("n_ponad_1d"), p.n);
  assert.equal(sample.n_zbiornikow, 17);
  assert.ok(countries.every(c => c.n_zbiornikow === "<5" || c.n_zbiornikow === 0 || c.n_zbiornikow >= 5));
  assert.equal(stats.zbior_uczacy_2_2_global_341.n_spraw + sample.n_spraw, 478);
  assert.equal(sample.n_ponad_1_dobe, p.n);
  const groups = sample.rezimy_fizyczne_1d;
  assert.equal(groups.zbiornik_zaporowy.n + groups.tylko_rzeka_plynaca.n, p.n);
  const lake = groups.zbiornik_zaporowy;
  assert.equal(Math.round((1 - lake["2_2e"].crps_km / lake["2_0"].crps_km) * 100), 68);
  assert.deepEqual(stats.horyzonty_otwarte_slepy_test.map(r => r.t_od_d), [0.25, 0.5, 1, 2, 3, 5, 7]);
});

test("reguła z punktu 6 protokołu 2.2 i trzy poziomy kalibracji wskazują właściwy silnik", () => {
  const covers = (engine, level) => {
    const [, lo, hi] = engine["do_q" + level + "_proc"];
    return lo <= level && level <= hi;
  };
  const old = p["2_0"], candidate = p["2_2e"], delta = p.roznica_2_2_minus_2_0;
  const error = m => Math.abs(m.do_q50_proc[0] - 50);
  const passes = p.n >= 80 && p.n_rzek >= 10 && covers(candidate, 50)
    && (error(candidate) < error(old) || (covers(old, 50) && candidate.crps_km[0] < old.crps_km[0]))
    && delta.crps_km[1] <= 0 && delta.log_bit[1] <= 0;
  assert.equal(p.werdykt_wdrozeniowy_strony, passes ? "2.2" : "2.0");
  assert.deepEqual([50,75,90].map(l => covers(old, l)), [true,true,true]);
  assert.deepEqual([50,75,90].map(l => covers(candidate, l)), [true,false,true]);
  assert.equal(createHash("sha256").update(file("dist/assets/rsar-engine.js")).digest("hex"), hashes.rsar_2_0_silnik_strony);
  assert.match(file("dist/index.html"), /src="\/assets\/rsar-engine\.js\?v=/);
  assert.doesNotMatch(file("dist/index.html"), /src="[^"]*engine-2\./);
});

test("geometrie mapy odpowiadają ośmiu obszarom, bez punktów spraw", () => {
  const window = {};
  vm.runInNewContext(file("dist/assets/validation-geography.js"), {window});
  const geo = window.riverSarGeography;
  const codes = [...countries, stats.polska_karta_bazowa].map(c => c.kod);
  assert.deepEqual(Object.keys(geo.regions).sort(), codes.sort());
  assert.equal(countries.find(c => c.kod === "DE-E").kraje_zwiazkowe.length, 6);
  assert.deepEqual(Object.keys(geo).sort(), ["land", "regions", "rivers"]);
  assert.equal(Object.keys(geo.rivers).length, 25);
  for (const shape of [...Object.values(geo.regions), ...Object.values(geo.rivers)]) {
    assert.ok(/^M[\d, MZ]+$/.test(shape));
  }
  assert.doesNotMatch(file("dist/assets/validation-map.js"), /<circle|L\.(?:circle|marker)|<image|fetch\(/);
});

test("wykresy, tabela, oś czasu i mapa korzystają z jednego eksportu", async () => {
  const nodes = new Map(), errors = [];
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { addEventListener() {} });
    return nodes.get(id);
  };
  let passed;
  const document = { getElementById: node, dispatchEvent() {} };
  const sandbox = {
    document, location: { hash: "" }, CustomEvent, console: {error: (...args) => errors.push(args)},
    window: {renderValidationMap(root, data) { passed = data; }},
    fetch: async url => {
      assert.ok(file("dist/index.html").includes('href="' + url + '"'));
      return {ok: true, json: () => stats};
    }
  };
  vm.runInNewContext(file("dist/assets/validation.js"), sandbox);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, []);
  assert.equal(passed, stats);
  const figure = node("comparison").innerHTML;
  assert.equal((figure.match(/<svg role="img"/g) || []).length, 2);
  assert.equal((figure.match(/class="v-ci"/g) || []).length, 6);
  assert.equal((figure.match(/class="target"/g) || []).length, 3);
  assert.equal((figure.match(/scope="rowgroup"/g) || []).length, stats.horyzonty_otwarte_slepy_test.length);
  for (const key of ["rsar_2_0_zamrozenie","rsar_2_1_zamrozenie","rsar_2_2_zamrozenie","slepy_test_wynik_sha256"]) {
    assert.ok(node("protokoly").innerHTML.includes('data-hash="' + hashes[key] + '"'));
  }
  for (const element of nodes.values()) assert.doesNotMatch(element.innerHTML || "", /NaN|undefined/);
});
