# River-SAR

[Serwis](https://riversar.org/) · [Atlas](https://riversar.org/mapy/) · [Teledetekcja Wisły](https://riversar.org/wisla/) · [Implementacja badawcza](https://github.com/piotrpytlarz/riversar) · [Metody i parametry](METHODOLOGY.md) · [Wyniki zbiorcze](dist/assets/data/validation.json) · [Cytowanie](CITATION.cff) · [English Executive Summary](#english-executive-summary)

**Jeśli po dobie poszukiwania nadal trwają, jak daleko od miejsca wejścia do wody może dojść do odnalezienia?** River-SAR wyznacza odcinki wzdłuż koryta rzeki. W najnowszym ślepym teście odcinek przewidziany dla połowy odnalezień objął **51,1%** z nich. Zgodnie z regułą zapisaną przed testem kalkulator nadal korzysta z **River-SAR 2.0**.

> Model opracowano na sprawach zakończonych odnalezieniem. Nie szacuje szansy odnalezienia osoby, jej aktualnej pozycji ani bezpieczeństwa wejścia do wody. Żaden wynik nie wyklucza odcinka rzeki. Decyzje operacyjne należą do służb prowadzących poszukiwania.

## English Executive Summary

River-SAR estimates the distribution of downstream distance from water entry to eventual recovery in temperate rivers. The operational forecast accounts for **how long the search has remained open**. A separate retrospective mode uses a known recovery time. Both depend on a sample of recovered cases, so the model cannot estimate the probability of recovery.

A blind evaluation across seven countries included 137 previously unseen cases on 76 rivers. The prespecified one-day analysis included **91 cases on 48 rivers**. For River-SAR 2.0, weighted coverage at the 50th, 75th and 90th percentiles was **51.1%, 80.3% and 93.2%**. Each river-bootstrap interval included its nominal level. Candidate 2.2e had a higher mean continuous ranked probability score (CRPS), with an inconclusive paired difference of +0.271 km (95% interval −0.351 to +1.034). Its median coverage was further from 50%, so **2.0 remains the default**.

In the small reservoir subgroup (10 cases), mean CRPS fell from 2.260 to 0.720 km with 2.2e. The estimate is descriptive. Only [aggregate statistics](dist/assets/data/validation.json) are released for the new evaluation to protect privacy and preserve the holdout. The [methods](METHODOLOGY.md) include all model parameters, scoring rules and integrity digests.

## Co zwraca kalkulator

- **W dół rzeki** podaje odcinki od wejścia do kwantyli q50, q75 i q90 dla spraw nadal otwartych po zadanym czasie. Przykładowo q75 wyznacza granicę, do której model przewiduje trzy czwarte późniejszych odnalezień.
- **W górę rzeki** szacuje odległość do możliwego miejsca wejścia przy założeniu jednakowego prawdopodobieństwa początkowego na kilometr koryta. Ta hipoteza wymaga osobnej weryfikacji.
- **Na zbiorniku zaporowym** typowy zasięg może być znacznie krótszy. Kalkulator 2.0 modeluje rzekę płynącą. W ślepym teście poprawkę zbiornikową uwzględniał kandydat 2.2e.

Silnik 2.0 łączy rozkład lokalny z szerokim. Waga drugiego rośnie wraz z iloczynem czasu i temperatury, a jego zasięg zależy od przepływu. Ograniczenie prędkości i przegrody modyfikują rozkład. W sprawie otwartej silnik uśrednia możliwe wyniki po czasach późniejszych od chwili prognozy. [Pełne równania i przykład wywołania](METHODOLOGY.md) pozwalają sprawdzić obliczenia bez sieci.

## Cztery etapy walidacji

| Etap i data | Próba i wniosek | SHA-256 |
| --- | --- | --- |
| I · 24–25.12.2026 | 2.0 dopasowano na 112 sprawach z 33 rzek. Pierwsza kontrola objęła 109 spraw. Po dobie (77 spraw) q50 objął 38,2% odnalezień (95% CI 26,8–48,1%). Przy znanym czasie model spełnił kryteria kalibracji i wyprzedził 1.7. Nie wykazano przewagi nad punktem odniesienia uwzględniającym czas. | `a48d8f97…` |
| II · 25.12.2026 | 2.1 wprowadzała nachylenie κ = 0,126 i dwa składniki rozkładu czasu. Ślepy test na 148 nowych sprawach (106 po dobie) nie uzasadnił zmiany wersji. | `faa1ad8b…` |
| III · 26–27.12.2026 | Po ponownym odczycie źródeł 205 spraw z Polski i 136 zagranicznych utworzyło `global_341` (135 rzek). Odkładanie całych rzek i test czasowy pomogły wybrać wariant 2.2e z siedmiu kandydatów. | `81edfe49…` |
| IV · 27.12.2026 | W kolejnym ślepym teście 137 spraw z 7 krajów sprawdzono 2.2e względem 2.0. Wersja 2.0 pozostała w kalkulatorze. | `99781154…` (wynik) |

**478 dwukrotnie sprawdzonych spraw** to 341 spraw bazy i 137 nowych. Część wcześniejszych zbiorów weszła do bazy, więc liczebności czterech etapów nie sumują się. Trzy pierwsze skróty oznaczają zamrożenia protokołów i plików. Czwarty identyfikuje wynik ostatniego badania. [Metodologia](METHODOLOGY.md) zawiera pełne skróty i opis ich weryfikacji.

## Ślepy test w siedmiu krajach

Cały test objął 137 spraw na 76 rzekach. Po dobie nadal trwało **91 spraw na 48 rzekach**. Tylko ta podgrupa odpowiada na główne pytanie (P1). Wartości w nawiasach są 95-procentowymi przedziałami z 10 000 losowań całych rzek.

| Miara po dobie | River-SAR 2.0 | River-SAR 2.2e |
| --- | ---: | ---: |
| Do q50 · cel 50% | 51,1% (39,4–62,5%) | 43,2% (31,5–57,7%) |
| Do q75 · cel 75% | 80,3% (72,1–87,8%) | 54,5% (43,5–65,9%) |
| Do q90 · cel 90% | 93,2% (87,3–97,7%) | 87,1% (80,1–95,1%) |
| CRPS [km] | 5,602 | 5,873 |
| Log [bit] | 3,053 | 3,098 |

Dla CRPS i Log niższa wartość oznacza lepszą prognozę. Różnice 2.2e − 2.0 wynoszą +0,271 km (−0,351 do +1,034) i +0,045 bit (−0,099 do +0,161). Oba przedziały obejmują zero. Obie wersje spełniły kryterium q50. O wyborze 2.0 zdecydowała mniejsza odległość od 50% (1,1 wobec 6,8 punktu procentowego) przy niższym średnim CRPS.

### Porównanie obszarów

Pierwsza kolumna liczbowa obejmuje cały test. Kolejne wyniki dotyczą wyłącznie spraw trwających ponad dobę. W parach pierwsza jest **2.0**, druga **2.2e**.

| Obszar | Sprawy | Ponad dobę | Mediana [km] | Do q50 [%] | CRPS [km] | Log [bit] |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Czechy | 23 | 15 | 1,00 | 53,3 / 53,3 | 2,875 / 2,439 | 2,902 / 2,793 |
| Słowacja | 18 | 15 | 1,00 | 66,7 / 53,3 | 3,908 / 3,905 | 2,979 / 2,974 |
| Węgry | 20 | 16 | 4,78 | 42,9 / 28,6 | 9,190 / 10,757 | 3,169 / 3,378 |
| Austria | 20 | 14 | 3,31 | 50,0 / 35,7 | 10,677 / 11,649 | 3,196 / 3,288 |
| Wschodnie Niemcy | 15 | 12 | 0,30 | 66,7 / 66,7 | 2,839 / 2,376 | 3,132 / 2,929 |
| Litwa | 18 | 9 | 5,19 | 29,4 / 29,4 | 5,349 / 5,493 | 3,089 / 3,296 |
| Rumunia | 23 | 10 | 5,63 | 36,8 / 26,3 | 3,528 / 3,450 | 2,895 / 3,114 |

Wiersze krajowe mają charakter opisowy. Próby są małe, a sprawy ze wspólnego zdarzenia dzielą wagę. Wschodnie Niemcy obejmują Berlin, Brandenburgię, Saksonię, Saksonię-Anhalt, Turyngię i Meklemburgię-Pomorze Przednie. **Polska** na mapie stanowi oddzielną bazę porównawczą (205 spraw na 59 rzekach, 140 spraw po dobie). Jej wyniki pochodzą z walidacji z odkładaniem całych rzek.

### Dlaczego rodzaj akwenu ma znaczenie

Wśród 81 spraw na rzekach płynących średni CRPS wyniósł 6,030 km dla 2.0 i 6,534 km dla 2.2e. W 10 sprawach zbiornikowych wynik zmienił się z 2,260 na 0,720 km (**spadek o 68%**), przy medianie obserwowanej odległości 0,30 km. Mnożnik 0,135 w 2.2e dotyczy parametru zasięgu szerokiego. Ręczne mnożenie wyniku kalkulatora 2.0 przez tę wartość byłoby błędem.

## Uruchomienie lokalne

Potrzebne są Git, Node.js 22.19 lub nowszy i npm. W katalogu głównym klonu wykonaj kolejno poniższe polecenia. Drugie polecenie włącza [kontrolę przed zatwierdzeniem zmian](.githooks/pre-commit) w tym klonie.

```sh
npm ci
git config --local core.hooksPath .githooks
npm run check
npm test
npm run dev
```

Otwórz adres podany przez [Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/workers/) (zwykle [localhost:8787](http://localhost:8787/)). Sprawdź również [stan Workera](http://localhost:8787/api/health), [odczyty hydrologiczne](http://localhost:8787/api/imgw-hydro) i [atlas](http://localhost:8787/mapy/). Dane bieżące wymagają połączenia z IMGW-PIB. Do testów publicznych i uruchomienia serwisu wystarczą pliki z repozytorium.

| Element | Funkcja |
| --- | --- |
| [`dist/assets/rsar-engine.js`](dist/assets/rsar-engine.js) | Zamrożony silnik 2.0, dostępny w przeglądarce i Node.js. Obliczenia są deterministyczne. |
| [`dist/index.html`](dist/index.html), [`dist/assets/model-page.js`](dist/assets/model-page.js) | Interfejs kalkulatora, walidacja i zbiorcze wyniki historyczne. |
| [`dist/assets/validation-map.js`](dist/assets/validation-map.js) | Interaktywna mapa ośmiu obszarów. Statystyki pochodzą z [publicznej kopii agregatów](dist/assets/data/validation.json). |
| [`src/index.ts`](src/index.ts), [`dist/mapy/`](dist/mapy/index.html) | Obsługa żądań w Cloudflare Workers, dane IMGW-PIB, atlas i zasoby statyczne. |
| [`dist/wisla/`](dist/wisla/index.html), [`dist/assets/wisla.js`](dist/assets/wisla.js) | Studium hydro-geomorfologiczne Wisły (km 515,6–558,6) z 210 scen Sentinel-2 (2023–2026), batymetria progów wynurzenia 10 m, audyt trwałości 93 pułapek korytowych oraz taktyczny planer alokacji wysiłku łodzi co 100 m (Koopman). |
| [`dist/sw.js`](dist/sw.js) | Pamięć lokalna zasobów serwisu. |
| [`tests/`](tests/) | Testy silników, Workera oraz [kontrola prywatności](tests/repo-privacy.test.mjs). |

### Wdrożenie na Cloudflare Workers

1. Publiczne podglądy i adres techniczny pozostają wyłączone. Zastosuj nazwę istniejącego Workera przez `npm run deploy -- --name NAZWA_WORKERA --keep-vars`. Zanim to zrobisz, sprawdź `name`, `routes` i powiązanie `ASSETS` w [`wrangler.jsonc`](wrangler.jsonc). Przy wdrożeniu własnej kopii nadaj Workerowi odrębną nazwę i usuń domeny projektu lub zastąp je własnymi.
2. Zaloguj się poleceniem `npx wrangler login` i potwierdź docelowe konto przez `npx wrangler whoami`. Nie zapisuj danych uwierzytelniających w repozytorium.
3. Uruchom `npm run check` i `npm test`. Sprawdź pakiet lokalnie poleceniem `npx wrangler deploy --dry-run`.
4. Po potwierdzeniu celu opublikuj Workera i statyczne zasoby poleceniem z punktu 1. Po wdrożeniu sprawdź stan API i oba kierunki kalkulatora. Skrypt `predeploy` ponownie sprawdza typy i uruchamia testy. [GitHub Actions](.github/workflows/ci.yml) wykonuje wyłącznie kontrole jakości.

## Prywatność i odtwarzalność

Publikujemy wyłącznie [agregaty nowego ślepego testu](dist/assets/data/validation.json). Wstrzymanie udostępnienia 137 rekordów chroni prywatność osób i rodzin oraz wartość kontrolną zbioru. Obejmuje także współrzędne, źródła jednostkowe, wejścia i prognozy dla poszczególnych spraw. Nie dodawaj ich do zgłoszeń, logów CI ani zrzutów ekranu.

[Atlas](dist/mapy/index.html) porównuje kraje testu i osobną bazę polską. W [pliku publicznym](dist/assets/data/validation.json) zastąpiliśmy niewielkie dodatnie liczby spraw na zbiornikach w krajach oznaczeniem „<5” i pominęliśmy skrajną odległość. Wartości dla innych grup odnoszą się do całych prób. Nie podajemy wyników poszczególnych spraw. Pełnego testu nie da się odtworzyć z agregatów.

[Wyniki historyczne CSV](dist/downloads/walidacja-historyczna.csv) przedstawiają pokrycie po kolejnych okresach od wejścia do wody. Każdy wiersz opisuje etap, wersję i horyzont obejmujący co najmniej 10 spraw. Dla II etapu po dobie użyto liczebności 106 z opublikowanego wyniku analizy. Surowe tabele, studium i dawne mapy zdarzeń wycofano. Ich oryginały oraz manifesty pozostały w lokalnym archiwum. Współrzędne w pliku operacyjnym dotyczą mostów, osi rzek i budowli wodnych. Eksport GPX powstaje w przeglądarce z prognozy dla wybranego mostu.

`.gitignore` ogranicza listę plików w Git, a `dist/.assetsignore` określa zakres publikacji zasobów. **Przed wysłaniem zmian** uruchom `npm run test:privacy`. Strażnik sprawdza ścieżki, wzorce rekordów i ustalone skróty danych w katalogu `dist/` oraz w indeksie Git. CI uruchamia się dopiero po wysłaniu zmian do GitHub. Kontrola automatyczna nie gwarantuje wykrycia każdej informacji identyfikującej osobę.

Nowy plik publiczny wymaga ręcznego przeglądu. Po sprawdzeniu treści i praw do publikacji dodaj jego ścieżkę do [`scripts/publication.mjs`](scripts/publication.mjs), a dla danych także zatwierdzony SHA-256. Uruchom `node scripts/publication.mjs --write`, aby odświeżyć obie listy. Przejrzyj `git diff --cached --stat` i treść zmian. Nie aktualizuj skrótu zamrożonego pliku w odpowiedzi na błąd testu.

W pełnym, prywatnym archiwum `npm run test:local` uruchamia dodatkowe kontrole historyczne. [Instrukcja weryfikacji trzech zamrożeń](METHODOLOGY.md#kontrola-prywatnego-archiwum) wyjaśnia, które kontrole wymagają lokalnych danych.

## Licencja i cytowanie

Kod własny River-SAR jest udostępniony na [licencji MIT](LICENSE). Licencja kodu nie obejmuje danych źródłowych ani materiałów innych autorów.

- Krój [Source Sans 3](dist/assets/vendor/source-sans-LICENSE.txt) na SIL Open Font License 1.1.
- Granice i rzeki mapy walidacji pochodzą z [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) (domena publiczna), w skali 1 : 10 000 000. [Skrypt przygotowania geometrii](scripts/validation-geography.py) łączy [jednostki administracyjne](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) i upraszcza [sieć rzeczną](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-rivers-lake-centerlines/) w azymutalnym odwzorowaniu równopolowym Lamberta. To mapa przeglądowa.
- Osie koryt, przegrody i inne pochodne bazy geometrii OpenStreetMap są udostępniane na [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Źródłem danych o stanie wody, przepływie i temperaturze jest [Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy](https://danepubliczne.imgw.pl/). Dane IMGW-PIB zostały przetworzone.
- Warunki historyczne opracowano z wykorzystaniem [ERA5, Copernicus Climate Change Service](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels) i [GloFAS, Copernicus Emergency Management Service](https://ewds.climate.copernicus.eu/datasets/cems-glofas-historical). Za interpretację danych odpowiada projekt River-SAR.

Przy cytowaniu użyj [`CITATION.cff`](CITATION.cff). W analizie podaj także wersję silnika, tryb, czas od wejścia, zakres geograficzny i skrót SHA-256 odpowiedniego badania.
