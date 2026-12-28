// Strażnik sprawdza publikację i indeks bez dostępu do zbiorów prywatnych.
// Błąd nie może wypisywać zawartości podejrzanego pliku w logach CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { files, hashes, ignores } from '../scripts/publication.mjs';

const root = resolve(import.meta.dirname, '..');
const privateDirs = new Set([
  '.local-only', 'prompty', 'model-pipeline', 'dane-sentinel2-wisla-2023-2026',
  'zebrane_fala1', 'odczyt2_wyniki', 'rozstrzygniecia_wyniki',
  'do_odczytu2', 'pobrane', 'pamiec_miejsc', 'output', 'outputs', 'odczyt2-125',
  'odzyskiwanie-odrzuconych', 'polska-odczyt2', '_archiwum', 'tmp', 'wnioski', 'studio-jobs',
  'research-articles', 'generated_images', '.wrangler', '.claude', 'node_modules',
]);
function forbidden(path) {
  const parts = path.toLowerCase().split('/');
  const name = parts.pop();
  return parts.some(d => privateDirs.has(d) || d.startsWith('do_rozstrzygniecia')) ||
    /^(?:odczyt[12]|odrzucone|zapytania|podkarpackie|.*_utoniecia|(?:sprawy|wejscia|wynik|prognozy)_.*)\.json$/.test(name) ||
    /^(?:sprawy_.*\.csv|\.env.*|\.dev\.vars.*|\.ds_store)$|\.(?:xlsx?|xlsm|pdf|zip|gz|7z)$/.test(name);
}

const identifier = /(?<![\p{L}\d])E(?:00[1-9]|0[1-9]\d|1[0-3]\d|140)(?![\p{L}\d])/iu;
const fields = /["'](?:data_wejscia|data_odnalezienia|miejsce_wejscia|miejsce_odnalezienia|odczyt[12]|zrodla|dowod|zrodlo_url|imie|nazwisko|imie_nazwisko|pesel|dane_osobowe|opis_osoby|telefon|wiek)["']\s*:/iu;
const coordinates = /(?:^|[^\p{L}])(?:lat(?:itude)?|lon(?:gitude)?|lng|szerokosc|dlugosc|gps|latlng|wsp[oó][łl]rz[eę]dne|coordinates)(?:_[\p{L}\d_]+)?["']?\s*[:=]\s*["'\s\[]*[-+]?\d|["']type["']\s*:\s*["'](?:Multi)?Point["']/iu;
// Pary dziesiętne w obu kolejnościach. Publiczne geometrie w plikach danych
// mają przypięte skróty. Nie trzeba porównywać punktów ze ślepym zbiorem.
const pair = /\b(?:(?:4[3-9]|5[0-7])[.,]\d{2,}[\s,;/]+(?:[7-9]|[12]\d|3[01])[.,]\d{2,}|(?:[7-9]|[12]\d|3[01])[.,]\d{2,}[\s,;/]+(?:4[3-9]|5[0-7])[.,]\d{2,})\b/;
const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i;
const mobile = /(?:tel:\s*|\+48[ -]?)(?:\+48)?(?:45|5[0137]|6[069]|7[2389]|88)\d[ -]?\d{3}[ -]?\d{3}\b/i;
const utf8 = new TextDecoder('utf-8', { fatal: true });

function requirePublic(file) {
  // Ścieżki spoza wykazu odrzucamy przed jakimkolwiek odczytem.
  if (!files.has(file) || forbidden(file) || identifier.test(file)) {
    throw Error('Ścieżka poza wykazem publikacji. Sprawdź dist/ oraz git ls-files.');
  }
}

function inspect(file, bytes) {
  requirePublic(file);
  const digest = hashes[file];
  if (digest && createHash('sha256').update(bytes).digest('hex') !== digest) {
    throw Error(file + ' — zmieniono zatwierdzony plik. Potrzebny przegląd danych.');
  }
  if (digest && /\.(?:woff2|png)$/.test(file)) return;
  let text = utf8.decode(bytes);
  if (Object.hasOwn(ignores, file) && text !== ignores[file]) {
    throw Error(file + ' różni się od reguł z scripts/publication.mjs.');
  }
  if (text.includes('\0')) throw Error(file + ' — niedozwolona zawartość binarna.');
  text = text.replace(/\\u00([a-f\d]{2})|\\x([a-f\d]{2})|%([a-f\d]{2})/gi,
    (_, u, x, p) => String.fromCharCode(parseInt(u ?? x ?? p, 16)));
  if (identifier.test(text)) throw Error(file + ' — identyfikator ślepego testu.');
  // Odrzucaj dane spraw nawet w nowo przypiętych plikach. Współrzędne są
  // dopuszczone tylko w geometrii technicznej o sprawdzanym osobno schemacie.
  if (/["'](?:ent_ll|rec_ll|t0_date|entry_place|rec_place|found_by_family|global_benchmark|backtest_cases|historical_cases|sprawy|cases|period|person|rec_km|obs_dx)["']\s*:/iu.test(text) ||
      /(?:^|[,;])(?:data_wejscia|miejsce_odnalezienia|data_odnalezienia|zrodlo_serwis)(?=[,;])/mi.test(text)) {
    throw Error(file + ' — pole rekordu indywidualnego.');
  }
  if (file.startsWith('dist/assets/vendor/') && digest) return;
  if (digest && (file === 'dist/assets/data/operations.js' || file === 'dist/assets/data/wisla-sentinel2.js' ||
      file === 'dist/assets/validation-geography.js' || file.startsWith('dist/downloads/wisla-pulapki-') ||
      file.startsWith('tests/engine-') || file.startsWith('dist/assets/rsar-engine'))) return;
  if (file === 'scripts/validation-geography.py') text = text.replace(/\+proj=laea \+lat_0[=]50 \+lon_0[=]20 \+ellps=GRS80/, '');
  if (file === 'tests/worker.test.mjs') text = text.replace(/lon:\s"21\.0208"|lat:\s"52\.2472"/g, '');
  if (file === 'dist/downloads/walidacja-historyczna.csv' && digest) return;
  if (fields.test(text) || mobile.test(text) || email.test(text) || coordinates.test(text) || pair.test(text)) {
    throw Error(file + ' — możliwe dane jednostkowe lub współrzędne.');
  }
}

// Kontrola obejmuje również pliki nieśledzone i ignorowane przez Cloudflare.
// Odrzucamy dowiązania, katalogi spoza wykazu oraz pliki specjalne.
function scan(folder) {
  if (!lstatSync(join(root, folder)).isDirectory() || ![...files].some(f => f.startsWith(folder + '/'))) {
    throw Error('Niedozwolony katalog lub dowiązanie w dist/.');
  }
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    const file = folder + '/' + entry.name;
    if (entry.isDirectory()) scan(file);
    else {
      requirePublic(file);
      if (!entry.isFile()) throw Error(file + ' — dozwolone są wyłącznie zwykłe pliki.');
      inspect(file, readFileSync(join(root, file)));
    }
  }
}

test('dist/ zawiera wyłącznie sprawdzone zasoby, bez rekordów nowego testu', () => {
  scan('dist');
  for (const file of Object.keys(hashes)) {
    assert.ok(existsSync(join(root, file)), file + ' — brak zatwierdzonego pliku.');
  }
});

test('publiczne pliki projektu i reguły wykluczeń pozostają bezpieczne', () => {
  for (const file of files) {
    requirePublic(file);
    if (file.startsWith('dist/')) continue;
    let path = root;
    for (const part of file.split('/')) {
      path = join(path, part);
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (!stat) break;
      if (stat.isSymbolicLink()) throw Error(file + ' — niedozwolone dowiązanie.');
      if (path === join(root, file)) {
        if (!stat.isFile()) throw Error(file + ' — niedozwolony typ pliku.');
        inspect(file, readFileSync(path));
      }
    }
  }
  for (const file of Object.keys(ignores)) assert.ok(existsSync(join(root, file)), 'Brak ' + file);
});

// git ls-files --stage + cat-file dają faktyczne bajty commitu także wtedy,
// gdy ktoś po git add poprawił jedynie kopię w katalogu roboczym.
function git(args, input) {
  const result = spawnSync('git', args, { cwd: root, input, maxBuffer: 32 << 20 });
  if (result.status !== 0) throw Error('Nie można wykonać git ' + args[0] + '.');
  return result.stdout;
}
function scanIndex(run) {
  const entries = run(['ls-files', '--stage', '-z']).toString().split('\0').filter(Boolean).map(line => {
    const match = /^100(?:644|755) ([0-9a-f]+) 0\t(.+)$/s.exec(line);
    if (!match) throw Error('Indeks zawiera dowiązanie, submoduł lub nierozwiązany konflikt.');
    requirePublic(match[2]);
    return { oid: match[1], file: match[2] };
  });
  const result = run(['cat-file', '--batch'], entries.map(e => e.oid + '\n').join(''));
  let start = 0;
  for (const { oid, file } of entries) {
    const lf = result.indexOf(10, start);
    const [id, type, size] = result.toString('ascii', start, lf).split(' ');
    if (id !== oid || type !== 'blob' || !/^\d+$/.test(size)) throw Error('Nie można odczytać indeksu.');
    inspect(file, result.subarray(lf + 1, lf + 1 + Number(size)));
    start = lf + 2 + Number(size);
  }
  assert.equal(start, result.length);
}

const noGit = !existsSync(join(root, '.git')) && 'bez repozytorium Git';
test('indeks Git zawiera tylko dozwolone ścieżki i treści', { skip: noGit }, () => scanIndex(git));

test('skan indeksu odrzuca zablokowaną ścieżkę przed odczytem i wykrywa rekord nawet po zmianie kopii roboczej', () => {
  const oid = 'a'.repeat(40);
  const staged = (path, body) => ([command]) => {
    if (command === 'ls-files') return Buffer.from('100644 ' + oid + ' 0\t' + path + '\0');
    assert.ok(body, 'Odczyt spoza wykazu');
    return Buffer.from(oid + ' blob ' + Buffer.byteLength(body) + '\n' + body + '\n');
  };
  assert.throws(() => scanIndex(staged('dist/odczyt1.json')), /poza wykazem/);
  scanIndex(staged('dist/index.html', '<p>Wynik zbiorczy</p>'));
  assert.throws(() => scanIndex(staged('dist/index.html', 'E' + '127')), /identyfikator/);
});

test('strażnik odrzuca przykładowe wycieki, w tym kopie pod bezpieczną nazwą', () => {
  for (const file of ['odczyt1.json', 'odczyt2.json', 'sprawy_nowe.json', 'zebrane_fala1/a', 'arkusz.XLSX', 'model-pipeline/rsar22/nowe/a']) {
    assert.ok(forbidden('dist/' + file));
    assert.throws(() => requirePublic('dist/' + file));
  }
  const check = s => inspect('dist/index.html', Buffer.from(s));
  for (let i = 1; i <= 140; i++) {
    const id = 'E' + String(i).padStart(3, '0');
    assert.throws(() => check(JSON.stringify({ id })), /identyfikator/);
  }
  for (const sample of [
    { ['lat']: 48, ['lon']: 14 }, { ['coordinates']: [16, 49] }, { nazwisko: '?' },
    [51 + 0.1234, 17 + 0.1234], [17 + 0.1234, 51 + 0.1234],
  ]) assert.throws(() => check(JSON.stringify(sample)), /jednostkowe/);
  for (const key of ["t0_date", "ent_ll", "obs_dx", "historical_cases"]) {
    assert.throws(() => check(JSON.stringify({ [key]: "?" })), /indywidualnego/);
  }
  assert.throws(() => inspect('dist/assets/data/validation.json', Buffer.from('{}')), /zmieniono/);
});
