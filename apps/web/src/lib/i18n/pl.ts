import type { Dict } from './types';

const markets: Record<string, string> = {
  home_win: 'Wygrana gospodarzy (1)', away_win: 'Wygrana gości (2)', draw: 'Remis (X)',
  home_or_draw: 'Gospodarze lub remis (1X)', away_or_draw: 'Goście lub remis (X2)', home_or_away: 'Gospodarze lub goście (12)',
  over_1_5: 'Powyżej 1,5 gola', over_2_5: 'Powyżej 2,5 gola', over_3_5: 'Powyżej 3,5 gola', under_2_5: 'Poniżej 2,5 gola', under_3_5: 'Poniżej 3,5 gola',
  btts_yes: 'Obie drużyny strzelą', btts_no: 'Obie drużyny nie strzelą',
  home_over_0_5: 'Gospodarze: powyżej 0,5 gola', home_over_1_5: 'Gospodarze: powyżej 1,5 gola', away_over_0_5: 'Goście: powyżej 0,5 gola', away_over_1_5: 'Goście: powyżej 1,5 gola',
  ht_over_0_5: '1. połowa: powyżej 0,5 gola', ht_over_1_5: '1. połowa: powyżej 1,5 gola',
  corners_over_7_5: 'Powyżej 7,5 rożnych', corners_over_8_5: 'Powyżej 8,5 rożnych', corners_over_9_5: 'Powyżej 9,5 rożnych', corners_over_10_5: 'Powyżej 10,5 rożnych', corners_over_11_5: 'Powyżej 11,5 rożnych',
  ht_corners_over_3_5: '1. połowa: powyżej 3,5 rożnych', ht_corners_over_4_5: '1. połowa: powyżej 4,5 rożnych', ht_corners_over_5_5: '1. połowa: powyżej 5,5 rożnych',
};

export const pl: Dict = {
  lang: 'pl', htmlLang: 'pl', hreflang: 'pl', locale: 'pl-PL', tz: 'Europe/Warsaw', langName: 'Polski',
  leagueSlug: 'ekstraklasa-106', leagueName: 'Ekstraklasa', cups: { ucl: 'Liga Mistrzów', uel: 'Liga Europy' },
  ui: {
    login: 'Zaloguj się', register: 'Zarejestruj się', confidence: 'pewność {n}%', more: 'Więcej typów piłkarskich', faq: 'Najczęstsze pytania',
    tzNote: 'Godziny w czasie polskim.',
    empty: 'Typy na tej stronie są w przygotowaniu. Zajrzyj tu za chwilę.',
    emptyLeague: 'W ciągu najbliższych siedmiu dni nie ma meczów ligi {league} z typem, co jest normalne w przerwie w kalendarzu. Typy pojawią się, gdy tylko mecze trafią do terminarza.',
    strongest: 'Najmocniejsze typy na najbliższe dni', weekMatches: 'Typy na ten tydzień', table: 'Tabela',
    tableHead: ['#', 'Drużyna', 'M', 'Z', 'R', 'P', 'Br', 'Pkt'],
    howTo: { h: 'Jak korzystać z typów', p: 'Wyższa pewność oznacza, że model uważa dany wynik za bardziej prawdopodobny, a nie za pewny: typ na poziomie 75% i tak myli się mniej więcej raz na cztery razy. Otwórz mecz, aby zobaczyć formę, wcześniejsze spotkania i ostatnie wyniki obu drużyn, wybieraj raczej zakłady pojedyncze niż długie kupony i nigdy nie stawiaj więcej, niż możesz stracić.' },
    cardsNote: 'Weekendowe kupony pojawiają się mniej więcej trzy dni przed pierwszym gwizdkiem, gdy bukmacherzy publikują kursy. Jeśli powyżej nie widać żadnego, nic jeszcze nie spełnia warunków: wolimy nic nie pokazywać, niż uzupełniać kupon słabymi typami.',
    tagline: 'Statystyczne typy piłkarskie, analizy meczów i publiczna historia wyników, oparte na modelu goli Poissona z korektą Dixona-Colesa.',
    responsible: 'Zakłady bukmacherskie są dozwolone od 18. roku życia, a hazard wiąże się z ryzykiem uzależnienia. Żaden typ nie jest pewnikiem.',
    allPages: 'Wszystkie typy', languages: 'Języki', legal: 'Informacje prawne', legalNote: '(po angielsku)',
    trackRecord: 'Historia typów (po angielsku)', english: 'English', openMatch: 'Strona meczu (po angielsku)',
  },
  markets,
  pages: {
    hub: {
      slug: '', h1: 'Typy Bukmacherskie na Dziś i na Jutro',
      titles: ['Typy Bukmacherskie na Piłkę Nożną za Darmo', 'Typy Bukmacherskie za Darmo'],
      description: 'Darmowe typy bukmacherskie na dziś i na jutro: Ekstraklasa, Premier League, Liga Mistrzów i inne ligi, z oceną pewności i publiczną historią wyników.',
      intro: [
        'Premier Predictz codziennie publikuje darmowe typy piłkarskie na ligi i puchary z całego świata. Każdy typ wskazuje rynek, który model uważa za najbardziej prawdopodobny w danym meczu, na przykład wynik 1X2, liczbę goli, obie drużyny strzelą lub podwójną szansę, oraz ocenę pewności w procentach.',
        'Nie obiecujemy wygranych: żaden typ nie jest pewnikiem. Pokazujemy, jak działa model, a w publicznej historii także jego błędy.',
      ],
    },
    today: {
      slug: 'typy-dnia', h1: 'Typy Dnia: Typy na Dziś',
      titles: ['Typy Dnia: Typy na Dziś na Wszystkie Mecze', 'Typy Dnia: Typy na Dziś'],
      description: 'Typy dnia i typy na dziś za darmo: mecze z dzisiejszego dnia posortowane według pewności, z wynikiem, golami i obie drużyny strzelą, wyliczone modelem statystycznym.',
      intro: ['Dzisiejsze typy piłkarskie, od najmocniejszych do najsłabszych. Dla każdego meczu model wskazuje rynek o największym prawdopodobieństwie, na przykład wynik, liczbę goli, obie drużyny strzelą lub podwójną szansę, oraz to, jak bardzo jest go pewien.'],
    },
    tomorrow: {
      slug: 'typy-na-jutro', h1: 'Typy na Jutro',
      titles: ['Typy na Jutro: Wszystkie Mecze i Prognozy', 'Typy na Jutro'],
      description: 'Typy na jutro za darmo: jutrzejsze mecze posortowane według pewności, z wynikiem, golami i obie drużyny strzelą, wyliczone modelem statystycznym.',
      intro: ['Jutrzejsze typy piłkarskie, od najmocniejszych do najsłabszych, żebyś mógł spokojnie się przygotować. Aktualizujemy je, gdy pojawiają się nowe wyniki i składy.'],
    },
    acca: {
      slug: 'kupon-dnia', h1: 'Kupon Dnia: Kupon AKO na Weekend',
      titles: ['Kupon Dnia: Kupon AKO na Weekend za Darmo', 'Kupon Dnia na Weekend'],
      description: 'Kupon dnia i kupony AKO na weekend za darmo: dwa lub trzy mecze z najmocniejszych typów modelu, z kursem i szansą, że wszystkie wygrają.',
      intro: ['W każdy weekend publikujemy kupon na sobotę i niedzielę, złożony z dwóch lub trzech meczów wybranych z typów, które model ocenia najwyżej. Przy każdym kuponie zobaczysz łączny kurs, kurs i pewność każdego meczu oraz szansę, że wszystkie wygrają.'],
    },
    league: {
      slug: 'typy-na-ekstraklase', h1: 'Typy na Ekstraklasę',
      titles: ['Typy na Ekstraklasę: Mecze na Ten Tydzień', 'Typy na Ekstraklasę'],
      description: 'Typy na Ekstraklasę za darmo: wszystkie mecze z najbliższych siedmiu dni z wynikiem, golami i obie drużyny strzelą, plus aktualna tabela.',
      intro: ['Ekstraklasa to liga wyrównana, w której trudno o oczywiste rozstrzygnięcia. Model ocenia każdy zespół w ramach samej Ekstraklasy, więc widać, gdzie faworyt jest wyraźnie mocniejszy, a gdzie mecz jest otwarty. Poniżej typy na każdy mecz tygodnia.'],
    },
    ucl: {
      slug: 'typy-na-lige-mistrzow', h1: 'Typy na Ligę Mistrzów',
      titles: ['Typy na Ligę Mistrzów: Mecze i Analizy', 'Typy na Ligę Mistrzów'],
      description: 'Typy na Ligę Mistrzów za darmo: mecze z najbliższych siedmiu dni z wynikiem, golami i obie drużyny strzelą oraz pewnością każdego typu.',
      intro: ['W Lidze Mistrzów spotykają się kluby z różnych lig, więc mecz trudniej ocenić. Patrz na pewność każdego typu, a na stronie meczu na formę i wcześniejsze spotkania obu drużyn.'],
    },
    uel: {
      slug: 'typy-na-lige-europy', h1: 'Typy na Ligę Europy',
      titles: ['Typy na Ligę Europy: Mecze i Analizy', 'Typy na Ligę Europy'],
      description: 'Typy na Ligę Europy za darmo: mecze z najbliższych siedmiu dni z wynikiem, golami i obie drużyny strzelą oraz pewnością każdego typu.',
      intro: ['W Lidze Europy duże kluby grają z zespołami z mniejszych lig. Korzystaj z tych typów razem z aktualną formą i wcześniejszymi spotkaniami ze strony każdego meczu.'],
    },
  },
  hubBlocks: [
    { h: 'Jak powstają nasze typy piłkarskie', p: 'Model jest ten sam dla każdego meczu. Mierzy, ile goli każda drużyna strzela i traci w swojej lidze, nadaje większą wagę świeżym wynikom, dolicza przewagę własnego boiska i za pomocą modelu Poissona z korektą Dixona-Colesa buduje tabelę dokładnych wyników. Z niej wynika prawdopodobieństwo każdego rynku: wyniku, liczby goli i obie drużyny strzelą.' },
    { h: '1X2, powyżej i poniżej, obie drużyny strzelą, podwójna szansa', p: 'Zakład 1X2 dotyczy wyniku po 90 minutach: 1 to wygrana gospodarzy, X remis, 2 wygrana gości. Powyżej 2,5 gola wygrywa, gdy padną co najmniej trzy gole, poniżej 2,5 gola, gdy padną najwyżej dwa. Obie drużyny strzelą wygrywa, gdy każdy zespół strzeli przynajmniej raz. Podwójna szansa obejmuje dwa z trzech wyników: 1X, X2 lub 12.' },
    { h: 'Typy według ligi i dnia', p: 'Każde rozgrywki i każdy dzień mają własną stronę: typy na dziś i na jutro, Ekstraklasa, Liga Mistrzów i Liga Europy albo kupon na weekend.' },
    { h: 'Typ to nie gwarantowana wygrana', p: 'Żadna strona nie może zagwarantować wygranej. Typ wskazuje wynik prawdopodobny, a nie pewny. Graj tylko za tyle, ile możesz stracić, i przestań, gdy gra przestaje być zabawą.' },
  ],
  accaBlocks: [
    { h: 'Jak działa kupon AKO', p: 'Kupon AKO łączy kilka typów w jeden zakład. Kursy się mnożą, więc wygrana szybko rośnie, ale każdy mecz musi być trafiony: jeden błąd i cały zakład przegrywa. Trzy mecze po kursie 1,50 dają razem 3,38, ale jeśli każdy ma dwie szanse na trzy, wszystkie trzy wygrywają razem tylko w około 30% przypadków.' },
    { h: 'Jak wybieramy kupony', p: 'Kupon zawiera tylko typy o pewności 60% lub wyższej, przy kursach od 1,40, po jednym typie na mecz i wszystkie tego samego rodzaju, na przykład powyżej 1,5 gola albo obie drużyny strzelą. Kupony powstają z typów modelu według tych zasad, a redakcja może je zmienić lub ukryć. Kursy są najlepszymi dostępnymi w chwili publikacji i się zmieniają: sprawdź je przed postawieniem zakładu.' },
    { h: 'Mniejsze ryzyko', p: 'Krótkie kupony wygrywają znacznie częściej niż długie, a zakłady pojedyncze jeszcze częściej. Żaden typ nie jest gwarantowany: graj tylko za tyle, ile możesz stracić. Od 18 lat.' },
  ],
  faq: [
    { q: 'Czy typy Premier Predictz są darmowe?', a: 'Tak. Codzienne typy, forma drużyn, wcześniejsze spotkania i tabele są darmowe. Premier Predictz Pro to dobrowolna subskrypcja z dodatkowymi narzędziami.' },
    { q: 'Jak liczone są typy piłkarskie?', a: 'Model statystyczny mierzy gole strzelone i stracone przez każdą drużynę w jej lidze, nadaje większą wagę świeżym meczom i dolicza przewagę własnego boiska. Za pomocą modelu Poissona i korekty Dixona-Colesa wylicza prawdopodobieństwo każdego dokładnego wyniku, a z niego każdego rynku.' },
    { q: 'Jaki typ jest najpewniejszy?', a: 'Żaden typ nie jest pewny. Zakłady o wyższym prawdopodobieństwie, takie jak powyżej 1,5 gola czy podwójna szansa, wygrywają częściej, ale płacą mniej. Pokazana pewność to prawdopodobieństwo, jakie model przypisuje wynikowi.' },
    { q: 'Co znaczy obie drużyny strzelą?', a: 'Obie drużyny strzelą (BTTS) wygrywa, gdy każdy zespół zdobędzie co najmniej jednego gola, niezależnie od wyniku: 1:1, 2:1 i 3:2 wygrywają, 1:0 i 0:0 przegrywają.' },
    { q: 'Co znaczy powyżej i poniżej gola?', a: 'Powyżej 2,5 gola wygrywa, gdy padną trzy lub więcej goli, poniżej 2,5 gola, gdy padną dwa lub mniej. Połówka eliminuje zwrot stawki: każdy zakład wygrywa albo przegrywa.' },
  ],
  treble: {
    title: 'Weekendowe Kupony', titleWithDoubles: 'Weekendowe Kupony Podwójne i Potrójne', satSun: 'Sob i Nd',
    days: { Saturday: 'Sobota', Sunday: 'Niedziela' }, kickOff: 'Początek {date} o {time}', multiple: 'Potrójny', double: 'Podwójny', headline: 'Kupon {kind}: {market}',
    chanceBoth: 'Szansa, że oba wygrają: {pct}%. ', chanceAll: 'Szansa, że wszystkie trzy wygrają: {pct}%. ',
    lossDouble: 'Kupon podwójny przegrywa, gdy przegra którykolwiek mecz. Kursy są najlepszymi dostępnymi i się zmieniają; od 18 lat, graj odpowiedzialnie.',
    lossTreble: 'Kupon potrójny przegrywa, gdy przegra którykolwiek mecz. Kursy są najlepszymi dostępnymi i się zmieniają; od 18 lat, graj odpowiedzialnie.',
    families: { 'BTTS': 'Obie strzelą', 'BTTS No': 'Obie nie strzelą', 'Over 1.5 Goals': 'Powyżej 1,5 gola', 'Over 2.5 Goals': 'Powyżej 2,5 gola', 'Over 3.5 Goals': 'Powyżej 3,5 gola', 'Under 2.5 Goals': 'Poniżej 2,5 gola', 'Under 3.5 Goals': 'Poniżej 3,5 gola', 'Double Chance': 'Podwójna szansa', 'Win': 'Wygrana', 'Mixed': 'Mieszany' },
    markets, confidence: 'pewność {n}%', locale: 'pl-PL',
  },
};
