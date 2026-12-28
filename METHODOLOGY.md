# Metodologia River-SAR

**Stan na 27 grudnia 2026 r.** · [Wyniki i opis serwisu](README.md) · [Silnik 2.0](dist/assets/rsar-engine.js) · [Agregaty walidacji](dist/assets/data/validation.json)

## 1. Wielkość prognozowana

Niech $X$ oznacza odległość w dół rzeki od wejścia do miejsca **późniejszego odnalezienia** (km po osi koryta), a $T$ czas do odnalezienia (doby). Badanie obejmuje wyłącznie sprawy zakończone odnalezieniem. Wszystkie rozkłady są warunkowe względem tego faktu.

| Pytanie | Rozkład | Warunek oceny |
| --- | --- | --- |
| Po $h$ dobach nadal trwają poszukiwania. Jak daleko mogą się zakończyć? | $P(X\le x\mid T>h)$ | Tylko sprawy z $T>h$. Prognoza nie zna przyszłego $T$. |
| W chwili wejścia czas do odnalezienia jest nieznany. | $P(X\le x)$ | Wszystkie kwalifikujące się sprawy, $h=0$. |
| Znamy już czas odnalezienia $t$. Jaka jest typowa odległość? | $P(X\le x\mid T=t)$ | Ocena retrospektywna `czas_znany`. |

Rozkłady zależą też od temperatury wody $T_w$ (°C), przepływu $Q$ (m³/s) i przegród. Wersja 2.2e rozróżnia rodzaj akwenu w miejscu wejścia. Model nie wylicza bieżącego położenia, prawdopodobieństwa przeżycia ani szansy, że w ogóle nastąpi odnalezienie. Obserwacje łączą transport w wodzie z wpływem poszukiwań i sposobu zgłaszania znalezisk.

## 2. Rozkład odległości przy znanym czasie

Wszystkie logarytmy w modelu są naturalne. Do wzorów podstawia się wartości liczbowe w podanych jednostkach. $\Phi$ i $\phi$ oznaczają dystrybuantę oraz gęstość standardowego rozkładu normalnego. Dla $x\le0$ każda dystrybuanta odległości wynosi zero.

### Dwa składniki

Pierwszy opisuje odnalezienia w pobliżu miejsca wejścia. Dla $x>0$ i $\ell=\ln x$ ma postać

$$
F_L(x)=\Phi\left(\frac{\ell-\mu_L}{\sigma_L}\right).
$$

W drugim składniku logarytm odległości powstaje przez dodanie niezależnego szumu normalnego o odchyleniu $\tau$ do zmiennej jednostajnej na $[A,B]$. Oznaczmy $A=\ln a$ i niech $I_z$ wynosi 1 dla wejścia do stojącej wody sztucznego zbiornika zaporowego, a 0 w pozostałych przypadkach. W wersji 2.0 zawsze $\delta_{zb}=0$.

$$
B=\max\left(A+0.5,\ \ln b_0+\beta\ln\frac{\max(Q,0.5)}{300}+I_z\delta_{zb}\right).
$$

Po scałkowaniu względem rozkładu jednostajnego, dla $H(u)=u\Phi(u)+\phi(u)$, otrzymujemy

$$
F_S(x)=\frac{\tau}{B-A}
\left[H\left(\frac{\ell-A}{\tau}\right)-H\left(\frac{\ell-B}{\tau}\right)\right].
$$

Granica $b=\exp B$ określa skalę szerokiej składowej przed rozmyciem. Odnalezienia dalej niż $b$ pozostają możliwe. W 2.2e przy wejściu do zbiornika $\delta_{zb}=-2{,}005982$ (95% CI od −3,401 do −0,863), czyli $\exp(\delta_{zb})\approx0{,}135$. Jeśli dolne ograniczenie $A+0{,}5$ nie jest aktywne, **w obrębie 2.2e** wartość $b$ jest wtedy około 7,4 razy mniejsza niż przy takim samym przepływie w rzece. Nie można tak przeskalować kwantyli wersji 2.0. Wszystkie parametry kandydata zostały dopasowane ponownie.

### Udział składowej szerokiej

Suma stopniodób w modelu jest przybliżona przez iloczyn czasu i jednej temperatury. Dla $t_*=\max(t,10^{-4})$ oraz $D=t_*\max(T_w,1)$ stosujemy

$$
w(t,T_w)=w_0+[\max(w_0,w_1)-w_0]\Phi\left(\frac{\ln D-\ln\theta}{s}\right),
$$

$$
F_0(x\mid t)=[1-w(t,T_w)]F_L(x)+w(t,T_w)F_S(x).
$$

Przy $D=\theta$ udział składowej szerokiej jest w połowie drogi między wartościami granicznymi. Parametr $\theta$ opisuje zmianę udziału statystycznego. Nie wyznacza chwili wypłynięcia konkretnej osoby.

### Ograniczenie prędkości i przegrody

Przyjmujemy $u_{\max}=2$ m/s. Współczynnik 86,4 przelicza m/s na km/dobę. W ocenie i interfejsie $\Delta t=1$ doba ze względu na niedokładność zapisu czasu. W bezpośrednim wywołaniu API należy jawnie przekazać `timeSlackDays: 1`, gdyż domyślny zapas wynosi zero.

$$
m(t)=86.4\,u_{\max}(t_*+\Delta t),\qquad
G_t(x)=\frac{F_0(\min(x,m(t))\mid t)}{F_0(m(t)\mid t)}.
$$

Dla przegrody $j$ odległej o $d_j>0$ parametr $r_j$ oznacza prawdopodobieństwo zatrzymania pod warunkiem dotarcia. Przyjmujemy 0,85 dla zapory i 0,15 dla jazu. Dla odległości co najmniej równej odległości przegrody zmienia się część rozkładu pozostająca dalej w dół rzeki.

$$
F_t(x)=1-[1-G_t(x)]\prod_{j:\,d_j\le x}(1-r_j).
$$

Dla uporządkowanych przegród masa zatrzymana przy $j$ wynosi $r_j[1-G_t(d_j)]\prod_{k<j}(1-r_k)$. Skoki dystrybuanty pozwalają kilku kwantylom wypaść w jednym punkcie. Wartości $r_j$ wybrano na podstawie małej liczby potwierdzonych przejść i zatrzymań. Zapora w dół rzeki oraz wejście do stojącej wody zbiornika to dwa różne efekty.

## 3. Czas nieznany i sprawa otwarta

Oba modele wykorzystują pojedynczy rozkład czasu

$$
\ln T\sim\mathcal N(\mu_T,\sigma_T^2),\qquad
\mu_T=a_0+a_1(T_w-12).
$$

Dla $h>0$ oznaczmy $z_h=(\ln h-\mu_T)/\sigma_T$, a dla $h=0$ przyjmijmy $z_h=-\infty$. Dystrybuanta w sprawie otwartej wynosi

$$
F^{(h)}(x)=
\frac{\int_{z_h}^{\infty}F_{\exp(\mu_T+\sigma_T z)}(x)\phi(z)\,dz}
{1-\Phi(z_h)}.
$$

Po dobie bez wyniku uśredniamy zatem po **wszystkich późniejszych czasach**. Wstawienie $t=1$ do $F_t$ odpowiadałoby innemu pytaniu. Ponieważ czynniki przegród nie zależą od czasu, można zastosować je raz, po uśrednieniu $G_t$.

Implementacja używa 241 węzłów o znormalizowanych wagach. Przy $z_h\le-6$ są one równomiernie rozstawione na $[-6,6]$, z wagami proporcjonalnymi do $\exp(-z^2/2)$. W pozostałych przypadkach zakres to $[z_h,\max(6,z_h+2)]$, a wagi są proporcjonalne do $\exp(-(z^2-z_h^2)/2)$ z połową wagi na obu końcach. Dodatnie czasy w logarytmie mają dolny próg $10^{-4}$ doby.

Kwantyl $q_p=\inf\{x:F(x)\ge p\}$ silnik 2.0 wyznacza przez 80 kroków bisekcji w skali logarytmicznej, w przedziale od $10^{-4}$ do 20 000 km. Dla prognozy po dobie q50 oznacza odległość od wejścia do mediany rozkładu. Centralny przedział 50% biegnie natomiast od q25 do q75.

### Tryb w górę rzeki

Niech $u$ będzie odległością powyżej znaleziska, a $U$ długością rozpatrywanego odcinka. Przy jednostajnym rozkładzie początkowym na kilometr prawdopodobieństwo przejścia przez wszystkie przegrody między miejscem wejścia i znaleziskiem zmniejsza wagę dalszych odcinków. Dla swobodnej dystrybuanty $G$ przy znanym lub uśrednionym czasie oraz odległości przegród $d_j^\uparrow$ mierzonych od znaleziska mamy

$$
M(u)=\int_0^{\min(u,U)}\prod_{j:\,d_j^\uparrow<v}(1-r_j)\,dG(v),
\qquad F_{\uparrow}(u)=\frac{M(u)}{M(U)}.
$$

Funkcja `backward` sumuje przyrosty $G$ pomiędzy kolejnymi przegrodami. Pominięcie `maxUpKm` odpowiada brakowi granicy w górę rzeki. Gdy wiadomo, że wejście mogło nastąpić tylko w kilku miejscach, założenie o jednakowej szansie na kilometr jest słabe. Ocena dla znanego czasu testuje rozkład odległości w dół rzeki. Wnioskowanie o miejscu wejścia wymaga oddzielnej walidacji.

## 4. Parametry i dopasowanie

W tabeli zachowano zapis dziesiętny z kodu. Dziesięć parametrów odległości w 2.0 i jedenaście w 2.2e uzupełniają trzy osobno estymowane parametry czasu.

| Parametr | Klucz | 2.0 | 2.2e |
| --- | --- | ---: | ---: |
| $\mu_L$ | `muL` | -1.801636 | -0.938706 |
| $\sigma_L$ | `sL` | 0.628373 | 1.084390 |
| $w_0$ | `w0` | 0.162049 | 0.075872 |
| $w_1$ | `w1` | 0.992318 | 0.838828 |
| $\theta$ [°C·d] | `theta` | 17.705167 | 36.954227 |
| $s$ | `s` | 0.222908 | 0.327943 |
| $a$ [km] | `a_km` | 0.323616 | 0.566236 |
| $b_0$ [km] | `b0_km` | 55.297127 | 37.227578 |
| $\beta$ | `beta` | 0.500939 | 0.287340 |
| $\tau$ | `tau` | 0.530955 | 0.596980 |
| $\delta_{zb}$ | `delta_zb` | 0 (stała) | -2.005982 |
| $a_0$ | `a0` | 1.701992 | 1.432621 |
| $a_1$ | `a1` | -0.195294 | -0.093067 |
| $\sigma_T$ | `sT` | 1.606606 | 1.176217 |

Zapisane odległości ograniczono od dołu do 0,05 km, a czasy do 0,02 doby. Wagi $\omega_i$ rozdzielają jednostkową wagę zdarzenia między sprawy z tej samej rzeki i dnia wejścia. W obu wersjach parametry odległości estymowano metodą L-BFGS-B z ograniczeniami i kilkoma punktami startowymi. Funkcje celu są różne.

**River-SAR 2.0.** Na 112 sprawach uczących z 33 rzek minimalizowano ujemny ważony logarytm wiarygodności gęstości względem $\ell=\ln x$. Na tym etapie nie stosowano przegród ani ograniczenia prędkości. Dla udziału $w$ odpowiedniego dla danej obserwacji

$$
g(\ell)=(1-w)\frac{\phi((\ell-\mu_L)/\sigma_L)}{\sigma_L}
+w\frac{\Phi((\ell-A)/\tau)-\Phi((\ell-B)/\tau)}{B-A},
$$

$$
J_{2.0}=-\sum_i\omega_i\ln[g_i(\ln x_i)+10^{-300}]+R.
$$

**River-SAR 2.2e.** Dla 341 spraw z 135 rzek (suma wag 335) wykorzystano prawdopodobieństwo przedziału $(x_i/1{,}2,\ 1{,}2x_i]$. Dystrybuanta $F_{t_i}$ zawiera już przegrody, ograniczenie prędkości i poprawkę zbiornikową.

$$
J_{2.2e}=-\sum_i\omega_i\ln\left[\max\left(10^{-12},
F_{t_i}(1.2x_i)-F_{t_i}(x_i/1.2)\right)\right]+R+
\frac12\left(\frac{\delta_{zb}}{1.5}\right)^2.
$$

Wspólna kara ogranicza skrajne rozwiązania optymalizatora. Dla $\operatorname{logit}(v)=\ln(v/(1-v))$ ma postać

$$
2R=\left(\frac{\ln(\sigma_L/0.8)}{1.5}\right)^2+
\left(\frac{\beta}{2}\right)^2+
\left(\frac{\ln(s/0.4)}{1.5}\right)^2+
\sum_{j=0}^1\left(\frac{\operatorname{logit}(w_j)}4\right)^2.
$$

W modelu czasu zastosowano ważone najmniejsze kwadraty regresji $\ln T$ względem stałej i $T_w-12$. Wariancję reszt obliczono, dzieląc ważoną sumę ich kwadratów przez $\sum_i\omega_i-2$.

### Wybór kandydata

Pierwszy zbiór kontrolny 2.0 miał 109 spraw. Wcześniejsze wersje 1.x wykorzystywały już ten materiał, co ogranicza niezależność pierwszej kontroli. W kolejnym, odrębnym teście na 148 sprawach nie przyjęto wersji 2.1 z nachyleniem $\kappa=0{,}126$ i dwuskładnikowym modelem czasu.

Po audycie polskich źródeł powstał `global_341` (205 spraw z Polski i 136 zagranicznych z wcześniejszego testu, 26 spraw na zbiornikach). Dla nowo dopasowywanych wariantów porównano walidację z odłożeniem całej rzeki (LORO, *leave one river out*) oraz odłożeniem późniejszych lat (uczenie 2005–2021, ocena 2022–2026). W LORO każda rzeka trafia raz do oceny, a jej sprawy są wtedy wyłączone z dopasowania kandydata. Wersja 2.0 pozostaje zamrożonym punktem porównania.

| Wariant | Zmiana | Decyzja |
| --- | --- | --- |
| 2.2a | Ponowne dopasowanie architektury 2.0 z wiarygodnością przedziałową | Wariant odniesienia |
| 2.2b–d | Zastąpienie przedziału dla odległości umownych przez $P(X\le d)$ | Odrzucono. Mediana lokalna spadła do około 70 m. |
| 2.2e | Dodanie $\delta_{zb}$ przy $\kappa=0$ | Wybrano do nowego ślepego testu. |
| 2.2f–g | Nachylenie rozkładu szerokiego bez poprawki i z poprawką zbiornikową | Odrzucono. W 2.2g przedział 95% dla $\kappa$ wyniósł od −0,365 do +0,643. |

Po dobie w LORO dla 2.2e średni CRPS wyniósł 5,606 km w całej bazie (237 spraw), 4,917 km w Polsce (140) i 0,276 km na zbiornikach. W polskiej części bazy q50 wersji 2.0 obejmował 60,3% odnalezień. W podgrupie zbiorników było to 83,3%. Te obserwacje służyły wyborowi kandydata i wymagają sprawdzenia na nowym materiale.

## 5. Ślepy test w siedmiu krajach

### Źródła i rozdzielenie etapów

1. **Po zamrożeniu protokołu** zbierano lokalne komunikaty służb i doniesienia prasowe w językach narodowych. Zapytania pomijały słowa oznaczające kierunek i odległość. Wymagano miejsca i dnia wejścia oraz późniejszego odnalezienia możliwego do zlokalizowania lub opisania liczbowo. Dla tego samego dnia wymagano obu godzin i czasu przekraczającego sześć godzin.
2. **Usuwanie powtórzeń** obejmowało wcześniejsze zbiory oraz duplikaty w nowych partiach. Przy różnicy dat do trzech dni wystarczała zgodność rzeki lub odległość do 30 km. Przy przybliżonej dacie sprawdzano także okno do 31 dni i 40 km.
3. **Drugi odczyt** wykonywał niezależny przebieg modelu językowego na podstawie źródeł, bez współrzędnych i odległości z pierwszego odczytu. Zgodność bez sporu wyniosła 89,3%. Rozbieżności oceniał trzeci przebieg. Nierozstrzygnięty spór wyłącznie o odległość nie usuwał automatycznie sprawy, ponieważ mogłoby to selektywnie wykluczać krótkie przemieszczenia. Powtórzenie odczytu nie usuwa błędów wspólnych źródeł.
4. **Odległość i czas.** Dla precyzyjnie określonych miejsc wykorzystano odległość po osi koryta. Przy mniej dokładnym położeniu pierwszeństwo miała wiarygodna odległość ze źródła, następnie mapa. Progi rozdzielczości odległości z mapy wynosiły odpowiednio 0,05, 0,30 i 1 km dla punktu, okolicy i miejscowości. Bez dokładnych godzin stosowano różnicę dat w pełnych dobach. Zapis $T=1$ wyklucza sprawę z P1.
5. **Wejścia do modelu** ustalono przed prognozowaniem. Temperaturę szacowano z 15-dniowego okna ERA5 kończącego się w dniu wejścia, a przepływ z typowego przepływu rzeki i jego anomalii GloFAS w dniu wejścia. Uwzględniono przegrody z map i rodzaj akwenu wyłącznie w miejscu wejścia. Naturalne jeziora bezodpływowe pozostawały poza zakresem. Bieżące pomiary IMGW-PIB w kalkulatorze stanowią inny sposób dostarczenia warunków.
6. **Reguła zatrzymania** dopuszczała drugą falę zbierania tylko przy mniej niż 80 sprawach z $T>1$ po drugim odczycie. Decyzję podejmowano przed oceną. Przy prognozach otwartych sprawdzano niezależność wyniku od później poznanego czasu odnalezienia. Skrót prognoz zapisano przed otwarciem wyników.

Zebrano 137 spraw (suma wag 133) na 76 rzekach. Po dobie pozostało 91 spraw na 48 rzekach. Grupy krajowe i typy akwenów są analizami opisowymi. Tabela w [README](README.md) rozdziela ślepy test od polskiej bazy kalibracyjnej.

### Od warunków historycznych do wejść modelu

Z [archiwum pogodowego Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) korzystano w celu oszacowania temperatury wody. Niech $v_j$ oznacza kolejną dostępną średnią dobową temperaturę powietrza na wysokości 2 m w 15-dniowym oknie. Dla $m$ dostępnych dni przyjmujemy

$$
e_1=v_1,\qquad e_j=0.22v_j+0.78e_{j-1},\qquad
T_w=0.8+\frac{25.2}{1+\exp(0.145(13.6-e_m))}.
$$

Wynik zaokrąglano do 0,01 °C. Brak danych we wszystkich dniach uniemożliwia taki szacunek. Z [Open-Meteo Flood API](https://open-meteo.com/en/docs/flood-api) pobierano przepływy w dziewięciu pobliskich punktach od 240 dni przed wejściem do dnia wejścia włącznie. Wybierano komórkę z największą sumą przepływów w tym okresie. Przez $g$ oznaczmy ostatnią dostępną wartość dodatnią, a przez $g_{50}$ środkową wartość uporządkowanego szeregu dodatnich przepływów (wyższą z dwóch przy parzystej długości). Typowy przepływ rzeki $\bar Q$ mnożono przez względną anomalię

$$
Q=\bar Q\cdot\min(4.5,\max(0.25,g/g_{50})).
$$

Mnożnik zaokrąglano do trzech miejsc po przecinku. Przy mniej niż 10 dodatnich wartościach, braku anomalii lub $g_{50}\le0{,}05$ m³/s przyjmowano mnożnik 1. Przy braku publikowanego przepływu typowego rolę $\bar Q$ mogła pełnić mediana z GloFAS. Reanalizy historyczne dostarczają przybliżeń dla dnia wejścia. Ich dokładność i moment dostępności różnią się od odczytów operacyjnych.

### Miary jakości

Niech $y_i$ oznacza obserwowaną odległość, a $F_i$ indywidualną prognozę. Pokrycie od wejścia do kwantyla jest ważoną częstością

$$
C_p=\frac{\sum_i\omega_i\,\mathbf{1}\{y_i\le q_{i,p}\}}{\sum_i\omega_i}.
$$

W trybie otwartym porównujemy $C_p$ z poziomami 50%, 75% i 90%. W trybie znanego czasu sprawdzamy centralne, domknięte przedziały 50%, 80% i 90%, odpowiednio q25–q75, q10–q90 i q05–q95.

**CRPS** (*continuous ranked probability score*) mierzy różnicę pomiędzy całą dystrybuantą prognozy i skokiem w punkcie obserwacji.

$$
\operatorname{CRPS}(F_i,y_i)=
\int_0^\infty [F_i(x)-\mathbf{1}\{x\ge y_i\}]^2\,dx.
$$

Wartość w kilometrach wyznacza metoda trapezów na siatce złożonej z zera i 900 punktów równomiernie rozmieszczonych w skali logarytmicznej od 0,005 do 4000 km. Wspólny dla wszystkich metod ogon całki ponad 4000 km jest pomijany.

**Log** to ujemny logarytm prawdopodobieństwa przedziału $(a,b]$ zawierającego $y_i$. Jedenaście przedziałów oddzielają progi 0,25, 0,5, 1, 2, 4, 8, 16, 32, 64 i 128 km.

$$
\operatorname{Log}(F_i,y_i)=-\log_2\left(\max(10^{-9},F_i(b)-F_i(a))\right).
$$

Obie miary uśredniamy z wagami zdarzeń. Niższa wartość jest korzystniejsza. Punkt odniesienia „bez modelu” to ważona dystrybuanta empiryczna ze zbioru uczącego uzupełniona udziałem $1/(n+1)$ rozkładu jednostajnego w skali logarytmicznej na dodatnim zakresie siatki, gdzie $n$ jest wielkością odpowiedniej próby uczącej. W pytaniu otwartym wykorzystuje się tylko sprawy z $T>h$ (co najmniej 10). Dla czasu znanego wybiera się grupę do 20 °C·d albo powyżej tego progu.

### Niepewność i reguła wdrożenia

Bootstrap zachowuje zależność między obserwacjami na tej samej rzece. W każdej z **10 000** replik losuje się ze zwracaniem tyle rzek, ile różnych nazw kanonicznych występuje w ocenianym podzbiorze. Każda wylosowana rzeka wnosi wszystkie swoje obserwacje z pierwotnymi wagami, również przy ponownym wylosowaniu. Liczy się średnie ważone i sparowane różnice wyników 2.2e − 2.0 na tych samych sprawach. Ziarno generatora `numpy.random.default_rng` wynosi `20261224`. Granice 95% wyznaczają percentyle 2,5 i 97,5 bez zaokrąglania przed decyzją. Są to osobne przedziały dla poszczególnych miar.

**P1** sprawdza, czy przedział dla $C_{0.50}$ kandydata po jednej dobie obejmuje 50%. Jeżeli cały przedział leży poniżej celu, odcinek jest zbyt krótki, a jeśli leży powyżej, jest zbyt długi. Kryterium **K1o** wymaga, by każdy z trzech przedziałów pokrycia zawierał swój poziom nominalny. Sama zgodność oznacza, że test nie wykazał rozbieżności.

Protokół `PROTOKOL22.md` (pkt 6) wymagał jednoczesnego spełnienia poniższych warunków zmiany wersji.

1. Co najmniej 80 spraw trwających ponad dobę na co najmniej 10 rzekach. Poniżej 30 spraw lub 10 rzek nie wydaje się werdyktu.
2. Zgodność P1 dla 2.2e.
3. Pokrycie q50 bliższe 50% niż dla 2.0 albo zgodność obu modeli w q50 przy niższym średnim CRPS kandydata.
4. Brak wykazanego pogorszenia 2.2e względem 2.0 w CRPS i Log.

**Warunek trzeci nie został spełniony.** W 2.0 otrzymano 51,1% wobec 43,2% w 2.2e, a ich CRPS wyniósł odpowiednio 5,602 i 5,873 km. Obie wersje spełniły kryterium q50. Tylko 2.0 spełniła całe K1o. Dla 2.2e CRPS był o 0,328 km niższy niż w empirycznym punkcie odniesienia (6,201 km). Przedział 95% dla różnicy wyniósł od −0,552 do −0,060 km. Przedziały bezpośrednich różnic CRPS i Log między silnikami obejmują zero.

### Wyniki poza P1

- **Rodzaj akwenu.** W 81 sprawach na płynącej rzece po dobie 2.0 uzyskała pokrycia 47,4%, 77,8% i 92,3%. W 10 sprawach zbiornikowych CRPS obniżył się z 2,260 do 0,720 km, a Log z 3,112 do 2,521 bit w 2.2e. Oba modele w tej podgrupie osiągnęły 80% do q50. Niższy CRPS nie zapewnia pełnej kalibracji. Porównanie całych wersji nie izoluje wpływu samej $\delta_{zb}$.
- **Znany czas, 137 spraw.** CRPS zmalał z 4,142 do 3,978 km, a Log z 3,049 do 2,873 bit. Pokrycia centralne 2.2e wyniosły 49,1%, 76,4% i 90,0%. Poniżej q05 znalazło się 5,3% odnalezień wobec 14,3% w 2.0.
- **Krótkie horyzonty.** Po 6 i 12 godzinach q50 w 2.2e objął odpowiednio 50,0% i 51,1%. Po 6 godzinach ΔLog wyniosło −0,095 bit (95% CI od −0,182 do −0,013). CRPS był liczbowo wyższy dla 2.2e przy obu horyzontach. W [pliku statystyk](dist/assets/data/validation.json) udostępniono wyniki od 0,25 do 7 dób. Podzbiory kolejnych horyzontów częściowo się pokrywają.
- **Hipoteza dla 2.3.** W Polsce, Czechach, Słowacji i wschodnich Niemczech mediana odległości po dobie mieściła się w zakresie 0,30–1,29 km. W Austrii, na Węgrzech, Litwie i w Rumunii było to 3,31–5,63 km. Warto sprawdzić, czy wraz z przepływem powinien maleć próg $\theta(Q)$, od około 37 do około 18 °C·d. Kraje różnią się również liczbą zbiorników, dokładnością opisów i strukturą źródeł. Porównanie geograficzne samo nie ustala przyczyny. Nowa funkcja wymaga zamrożenia i oddzielnego testu.

## 6. Integralność, ochrona danych i odtworzenie

Przed otwarciem wyników zapisywano SHA-256 każdego objętego protokołem pliku. Dla kolejnych wersji archiwum obliczano **skrót manifestu** z posortowanych według ścieżek wierszy `ścieżka spacja skrót LF` zakodowanych w UTF-8. Pole `skrot` w `ZAMROZENIE*.json` dotyczy tej listy. Zwykłe obliczenie sumy kontrolnej całego dokumentu JSON da inny wynik. Zapis skrótów umożliwia wykrycie zmian względem tego samego punktu odniesienia. Sam skrót nie dowodzi terminu rejestracji, jakości odczytów ani niezależności próby.

| Obiekt | SHA-256 |
| --- | --- |
| Zamrożenie 2.0 | `a48d8f977151e4098c1b2b921de2a8d34a81610779520d794fbec3988b1c2b07` |
| Zamrożenie 2.1 | `faa1ad8baaa596bf236fb518de39a9f9d841394185de5d9d628efec784fc1ec4` |
| Zamrożenie 2.2e | `81edfe49bc2320698b7fda31c1cac235a3efee9ace08cfd4c53d2dfc876200f9` |
| Silnik publiczny 2.0 | `0e9ef1a8cf955ee97e99148402f5827775b83e36ad600b8e4cecf6ce436edf52` |
| Protokół 2.2 | `b0b8fff3575a5474c75458847fb77aff7822957c20e592bef15906a1f48f84b3` |
| Parametry 2.2e | `3e0ec7657640512febc1199b5df2b714f1ca490cc2a40138d92e69f20d09f8b2` |
| Zamknięcie próby zagranicznej | `e06b6ff89cd7eeb8253c72ae58150361fad8a38b57002839e1e36a98dc0f1f3c` |
| Dane wejściowe | `02544570441fb1e7385db7d49b33e372ce4c72101b25eabba2696e4e487775e2` |
| Prognozy | `7bebffdf17ffa7b213b2117fc4c6ce72a9d0f446dc36f2e3d656cb5a2a8fe34a` |
| Pełny wynik ślepego testu | `99781154d9a7036028d74b0029bbef882a66ba78faf2a0c78ac8013f66a81010` |

Ostatni skrót dotyczy wyniku w archiwum. Publiczny JSON jest odrębnym wyciągiem statystycznym. Publikacja agregatów zachowuje wartość kontrolną testu i ogranicza ryzyko identyfikacji osób. Nie udostępniamy indywidualnych lokalizacji, odczytów źródeł ani tabel par obserwacja–prognoza z tego testu.

### Publiczne zestawienia po anonimizacji

Oryginalny eksport statystyk z 27.12.2026 ma SHA-256 `6689b915e171b837ad3e8cc7d4ce663d18b6cb6dbed45f19ce2ea5a8f9e678e2`. Pochodny [plik publiczny](dist/assets/data/validation.json) nie podaje maksimum dystansu i zastępuje wartości od 1 do 4 w krajowych liczebnościach spraw zbiornikowych tekstem „<5”. Parametry, oceny i mianowniki analizy głównej pozostają bez zmian. [Wykaz publikacyjny](scripts/publication.mjs) zawiera odrębne sumy plików pochodnych.

W [zestawieniu historycznym](dist/downloads/walidacja-historyczna.csv) podajemy ważony odsetek odnalezień do danego kwantyla wśród spraw nadal otwartych po wskazanym czasie. Pomijamy wiersze z mniej niż dziesięcioma sprawami. To próg publikacji zestawień historycznych, bez gwarancji anonimowości. Dla I etapu, przy znanym czasie, spełniono K1 i K3. Nie wykazano przewagi w K2 nad odniesieniem znającym czas. Dla II etapu po dobie wynik dotyczy 106 spraw na 70 rzekach.

### Przykład bez sieci

Z katalogu głównego publicznego repozytorium można sprawdzić silnik i wykonać prognozę dla hipotetycznych warunków bez danych o osobach.

```sh
shasum -a 256 dist/assets/rsar-engine.js
node -e '
  const engine = require("./dist/assets/rsar-engine.js");
  const { q } = engine.forecast({
    tDays: null, notFoundDays: 1, twC: 15, qM3s: 300,
    timeSlackDays: 1, barriers: []
  });
  console.log([q.med, q.q75, q.q90].map(x => x.toFixed(3)));
'
```

Oczekiwane odległości wynoszą 3,668 km, 14,255 km i 33,816 km. W przeglądarce odpowiada temu funkcja `RSAR.engine.forecast`. Do zapytania retrospektywnego podaj `tDays` i pomiń `notFoundDays`.

### Kontrola prywatnego archiwum

Publiczne `npm test` i `npm run check` nie wymagają prywatnych plików. W pełnym środowisku badawczym `npm run test:local` dodatkowo porównuje parametry silników z archiwum. Sprawdzenie trzech zamrożeń wymaga oddzielnych skryptów.

```sh
python3 model-pipeline/rsar2/zamrozenie.py sprawdz
python3 model-pipeline/rsar21/zamrozenie21.py sprawdz
python3 model-pipeline/rsar22/zamrozenie22.py sprawdz
```

Tryb `sprawdz` wymaga dostępu do bajtów plików wymienionych w odpowiadającym mu manifeście, w tym prywatnych plików uczących. Porównuje skróty i spójność listy. Nie przelicza badania. Kontroli tej nie wykonuje publiczny workflow CI. Nigdy nie uzupełniaj publicznego klonu prywatnymi danymi w celu uruchomienia tych poleceń.
