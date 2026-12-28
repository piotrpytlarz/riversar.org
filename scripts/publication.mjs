// Jedna lista plików do publikacji. Dodając ścieżkę, sprawdź jej zawartość,
// uruchom node scripts/publication.mjs --write i przejrzyj zmiany obu list.
// Skrótów danych nie aktualizujemy automatycznie.
import { writeFileSync } from 'node:fs';

export const hashes = {
  'dist/assets/rsar-engine.js': '0e9ef1a8cf955ee97e99148402f5827775b83e36ad600b8e4cecf6ce436edf52',
  'dist/assets/rsar-engine-2.1.js': '1ae1662c675a8c526fda5a4d8ec6abacc8d3c544e102f6d20c387840ba5ec522',
  'dist/assets/vendor/source-sans-3-latin-ext-wght-normal.woff2': '35969afcce12c0697726a2d798fa3a1c55ba60204d9fb83e52b4ddadf29fd3d2',
  'dist/assets/vendor/source-sans-3-latin-wght-normal.woff2': '6fc321ded114833bc7ce646a66b56b48e2ff113f914ccb221ae28d514da82ab5',
  'dist/assets/vendor/source-sans-LICENSE.txt': 'ed86f375d70bd39238d13b2ba5bd3bed20b3fe4847fa1356a63f380d2b26a8a5',
  'dist/assets/validation-geography.js': '8ab7e2b448982c256b3a46137d2b409027964a2d8f450f54e30db48ca5340680',
  'tests/engine-2.1-wzorzec.json': '1736618984a92089417fa5d48966790595409891e30c4e6842102b5021252972',
  'tests/engine-wzorzec.json': '6c4ad85cb83168ac0f40d47b7de04a1190c2b209c1fc9c90228070a165d27b3d',
  'dist/assets/data/operations.js': 'b3359f6f7f07d4d29e500137d5ca734ba6856c2a122a8e4646392d01d7d4843f',
  'dist/assets/data/history.js': '243366afb2d3177568064e519974c2e3a085d3ffa1b5e42e2438ace5c34abedb',
  'dist/assets/data/validation.json': '17ff898721b9f766094f6aa1661a9bbab1ea56684212b7b8ed37c9bb57488a9c',
  'dist/assets/data/wisla-sentinel2.js': '6b006048fbed19a8cd74d910fe7f641568b7ce3680609866d1d3f727220c7150',
  'dist/assets/maps/wisla-pulapki-20230529-0603.png': 'f4fac6f29b5a4ab80cb0968a295ad865a36aef63881f74da94a1b4773edc4f10',
  'dist/assets/maps/wisla-batymetria-prog-cm.png': '9d3b65edcc60a4332d53a061606bf0a3b0afd6b1822ac658fc4f758a0e6d1122',
  'dist/assets/maps/wisla-czestosc-zalania-210.png': '67b86fd612cc28aa03be7dda72d31f1fbeff738a301dc80e0b810cce048391b5',
  'dist/downloads/walidacja-historyczna.csv': '92c830604f9fb602157c8fcaae3d6ea81f4e6443c147e794ec9fdaf0533b71bd',
  'dist/downloads/wisla-pulapki-2023-2026.csv': 'ffd2755f34732d6b0b8352e9c62440d030c5c49c5a9a898945f8cf18f57c19fc',
  'dist/downloads/wisla-pulapki-2023-2026.geojson': '416c12349a6a8adfd789198a7c8f82ed9ce024eb8159336dc02a67ef46560795',
  'dist/downloads/wisla-pulapki-sar.gpx': '2c00575318541427122a147654909c30ec2b2cedf69c600d49ef19e13fc2222a',
};

export const files = new Set([
  ...Object.keys(hashes),
  '.gitattributes', '.gitignore', '.githooks/pre-commit', '.github/workflows/ci.yml',
  'README.md', 'METHODOLOGY.md', 'CITATION.cff', 'LICENSE',
  'package.json', 'package-lock.json', 'wrangler.jsonc', 'tsconfig.json', 'worker-configuration.d.ts',
  'src/index.ts',
  'scripts/publication.mjs', 'scripts/validation-geography.py',
  'tests/engine.test.mjs', 'tests/engine-2.1.test.mjs',
  'tests/site-data.test.mjs', 'tests/worker.test.mjs',
  'tests/validation.test.mjs', 'tests/repo-privacy.test.mjs',
  'dist/.assetsignore', 'dist/index.html', 'dist/404.html', 'dist/manifest.webmanifest',
  'dist/robots.txt', 'dist/sw.js', 'dist/mapy/index.html', 'dist/wisla/index.html',
  'dist/assets/base.css', 'dist/assets/rsar-core.js', 'dist/assets/model-page.js',
  'dist/assets/atlas.js', 'dist/assets/atlas.css', 'dist/assets/wisla.js', 'dist/assets/wisla.css',
  'dist/assets/validation.js',
  'dist/assets/validation-map.js', 'dist/assets/validation-map.css',
]);

// W każdym dozwolonym katalogu ponownie wyklucz wszystkie pliki.
// Otwórz wyłącznie konkretne ścieżki, żadnych wyjątków typu „wszystkie pliki JS”.
function allowOnly(paths) {
  const rules = new Set(['/*']);
  for (const file of paths.sort()) {
    let dir = '';
    for (const part of file.split('/').slice(0, -1)) {
      dir += '/' + part;
      rules.add('!' + dir + '/');
      rules.add(dir + '/*');
    }
    rules.add('!/' + file);
  }
  return '# Generowane przez node scripts/publication.mjs --write\n' + [...rules].join('\n') + '\n';
}

const neverPublish = `
# Te wykluczenia zachowujemy również przy rozbudowie listy.
.local-only/
prompty/
model-pipeline/
model-pipeline/rsar22/nowe/
model-pipeline/rsar22/sprawy_*
model-pipeline/rsar22/wejscia_*
model-pipeline/rsar22/pobrane/
model-pipeline/rsar21/nowe/
model-pipeline/rsar-polska/
model-pipeline/*.json
sprawy_nowe.json
wejscia_nowe.json
prognozy_nowe.json
wynik_nowe.json
odczyt1.json
odczyt2.json
zebrane_fala1/
dane-sentinel2-wisla-2023-2026/
output/
outputs/
odczyt2-125/
odzyskiwanie-odrzuconych/
polska-odczyt2/
_archiwum/
tmp/
wnioski/
studio-jobs/
research-articles/
generated_images/
*_utoniecia.json
podkarpackie.json
*.xlsx
*.xls
*.pdf
.env*
.dev.vars*
.wrangler/
node_modules/
.DS_Store
.claude/
`;

export const assets = [...files].filter(f => f.startsWith('dist/') && ![
  'dist/.assetsignore', 'dist/assets/rsar-engine-2.1.js',
].includes(f)).map(f => f.slice(5));

export const ignores = {
  '.gitignore': allowOnly([...files]) + neverPublish,
  'dist/.assetsignore': allowOnly(assets) + neverPublish + `
# Archiwalny silnik jest potrzebny tylko do testów i zamrożenia.
assets/rsar-engine-2.1.js

# Archiwum pozostaje poza zbiorem publicznym.
sprawa/
assets/data/case-*
assets/data/model.js
assets/data/river-*
assets/data/backtest.js
assets/data/nowy-test.js
assets/sim-data.js
downloads/river-sar-*.gpx
downloads/river-sar-*.geojson
downloads/river-sar-*.csv
`,
};

if (import.meta.main && process.argv[2] === '--write') {
  for (const [file, contents] of Object.entries(ignores)) {
    writeFileSync(new URL('../' + file, import.meta.url), contents);
  }
}
