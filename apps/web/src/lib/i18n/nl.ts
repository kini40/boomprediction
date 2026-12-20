import type { Dict } from './types';

const markets: Record<string, string> = {
  home_win: 'Thuiswinst (1)', away_win: 'Uitwinst (2)', draw: 'Gelijkspel (X)',
  home_or_draw: 'Thuis of gelijk (1X)', away_or_draw: 'Uit of gelijk (X2)', home_or_away: 'Thuis of uit (12)',
  over_1_5: 'Meer dan 1,5 doelpunt', over_2_5: 'Meer dan 2,5 doelpunten', over_3_5: 'Meer dan 3,5 doelpunten', under_2_5: 'Minder dan 2,5 doelpunten', under_3_5: 'Minder dan 3,5 doelpunten',
  btts_yes: 'Beide teams scoren', btts_no: 'Beide teams scoren niet',
  home_over_0_5: 'Thuisteam: meer dan 0,5 doelpunt', home_over_1_5: 'Thuisteam: meer dan 1,5 doelpunt', away_over_0_5: 'Uitteam: meer dan 0,5 doelpunt', away_over_1_5: 'Uitteam: meer dan 1,5 doelpunt',
  ht_over_0_5: '1e helft: meer dan 0,5 doelpunt', ht_over_1_5: '1e helft: meer dan 1,5 doelpunt',
  corners_over_7_5: 'Meer dan 7,5 hoekschoppen', corners_over_8_5: 'Meer dan 8,5 hoekschoppen', corners_over_9_5: 'Meer dan 9,5 hoekschoppen', corners_over_10_5: 'Meer dan 10,5 hoekschoppen', corners_over_11_5: 'Meer dan 11,5 hoekschoppen',
  ht_corners_over_3_5: '1e helft: meer dan 3,5 hoekschoppen', ht_corners_over_4_5: '1e helft: meer dan 4,5 hoekschoppen', ht_corners_over_5_5: '1e helft: meer dan 5,5 hoekschoppen',
};

export const nl: Dict = {
  lang: 'nl', htmlLang: 'nl', hreflang: 'nl', locale: 'nl-NL', tz: 'Europe/Amsterdam', langName: 'Nederlands',
  leagueSlug: 'eredivisie-88', leagueName: 'Eredivisie', cups: { ucl: 'Champions League', uel: 'Europa League' },
  ui: {
    login: 'Inloggen', register: 'Registreren', confidence: 'zekerheid {n}%', more: 'Meer voetbaltips', faq: 'Veelgestelde vragen',
    tzNote: 'Alle tijden in Nederlandse tijd.',
    empty: 'De voorspellingen voor deze pagina worden voorbereid. Kom over enkele minuten terug.',
    emptyLeague: 'De komende zeven dagen zijn er geen wedstrijden uit de {league} met een voorspelling, wat normaal is tijdens een onderbreking van het programma. De voorspellingen verschijnen zodra de wedstrijden zijn ingepland.',
    strongest: 'De sterkste voorspellingen van de komende dagen', weekMatches: 'Voorspellingen van deze week', table: 'Stand',
    tableHead: ['#', 'Team', 'G', 'W', 'GL', 'V', 'DS', 'Ptn'],
    howTo: { h: 'Zo gebruik je deze voorspellingen', p: 'Een hogere zekerheid betekent dat het model de uitkomst waarschijnlijker vindt, niet dat die zeker is: een voorspelling van 75% komt ook ongeveer één op de vier keer niet uit. Open de wedstrijd voor de vorm, onderlinge duels en laatste resultaten van beide teams, kies liever enkelvoudige weddenschappen dan lange combinaties en zet nooit meer in dan je kunt missen.' },
    cardsNote: 'De combinaties voor het weekend verschijnen ongeveer drie dagen voor de aftrap, zodra bookmakers hun koersen publiceren. Als hierboven niets staat, voldoet er nog geen enkele: we laten liever niets zien dan een combinatie op te vullen met zwakke voorspellingen.',
    tagline: 'Statistische voetbalvoorspellingen, wedstrijdanalyses en een openbare lijst van alle resultaten, berekend met een Poisson-doelpuntenmodel met Dixon-Coles-correctie.',
    responsible: 'Gokken kan verslavend zijn. Alleen voor personen van 18 jaar en ouder. Geen enkele voorspelling is een zekerheid.',
    allPages: 'Alle voorspellingen', languages: 'Talen', legal: 'Juridische informatie', legalNote: '(in het Engels)',
    trackRecord: 'Overzicht van alle voorspellingen (in het Engels)', english: 'English', openMatch: 'Wedstrijdpagina (in het Engels)',
  },
  markets,
  pages: {
    hub: {
      slug: '', h1: 'Voetbal Voorspellingen voor Vandaag en Morgen',
      titles: ['Voetbal Voorspellingen Gratis met Statistieken', 'Voetbal Voorspellingen Gratis'],
      description: 'Gratis voetbal voorspellingen voor vandaag en morgen: Eredivisie, Premier League, Champions League en meer, met zekerheid en openbaar resultatenoverzicht.',
      intro: [
        'Premier Predictz publiceert elke dag gratis voetbalvoorspellingen voor competities en bekers wereldwijd. Elke voorspelling noemt de markt die het model het meest waarschijnlijk vindt, zoals de uitslag 1X2, meer of minder doelpunten, beide teams scoren of dubbele kans, met een zekerheidsindicatie.',
        'We beloven geen winst: geen enkele voorspelling is een zekerheid. We laten zien hoe het model werkt en in het openbare overzicht ook waar het fout zat.',
      ],
    },
    today: {
      slug: 'voetbal-voorspellingen-vandaag', h1: 'Voetbal Voorspellingen Vandaag',
      titles: ['Voetbal Voorspellingen Vandaag: Alle Wedstrijden', 'Voetbal Voorspellingen Vandaag'],
      description: 'Voetbal voorspellingen vandaag gratis: alle wedstrijden van vandaag op zekerheid gesorteerd, met uitslag, doelpunten en beide teams scoren.',
      intro: ['De voetbalvoorspellingen van vandaag, van sterkste naar zwakste. Bij elke wedstrijd noemt het model de markt met de grootste kans, zoals de uitslag, meer of minder doelpunten, beide teams scoren of dubbele kans, en hoe zeker het daarvan is.'],
    },
    tomorrow: {
      slug: 'voetbal-voorspellingen-morgen', h1: 'Voetbal Voorspellingen Morgen',
      titles: ['Voetbal Voorspellingen Morgen: Alle Wedstrijden', 'Voetbal Voorspellingen Morgen'],
      description: 'Voetbal voorspellingen morgen gratis: alle wedstrijden van morgen op zekerheid gesorteerd, met uitslag, doelpunten en beide teams scoren.',
      intro: ['De voetbalvoorspellingen van morgen, van sterkste naar zwakste, zodat je rustig kunt voorbereiden. Ze worden bijgewerkt zodra nieuwe resultaten en opstellingen binnenkomen.'],
    },
    acca: {
      slug: 'voetbal-combinatie-tips', h1: 'Voetbal Combinatie Tips: Dubbel en Drievoudig in het Weekend',
      titles: ['Voetbal Combinatie Tips: Dubbel en Drievoudig', 'Voetbal Combinatie Tips Gratis'],
      description: 'Voetbal combinatie tips gratis: dubbele en drievoudige combinaties voor het weekend uit de sterkste voorspellingen, met koers en kans dat alles uitkomt.',
      intro: ['Elk weekend publiceren we een combinatie (dubbel of drievoudig) voor zaterdag en zondag, samengesteld uit de voorspellingen die het model het hoogst waardeert. Bij elke combinatie zie je de totale koers, de koers en zekerheid van elke wedstrijd en de kans dat alles uitkomt.'],
    },
    league: {
      slug: 'eredivisie-voorspellingen', h1: 'Eredivisie Voorspellingen',
      titles: ['Eredivisie Voorspellingen: Wedstrijden van de Week', 'Eredivisie Voorspellingen'],
      description: 'Eredivisie voorspellingen gratis: alle wedstrijden van de komende zeven dagen met uitslag, doelpunten en beide teams scoren, plus de actuele stand.',
      intro: ['De Eredivisie staat bekend om veel doelpunten, dus voorspellingen op meer dan 1,5 en meer dan 2,5 doelpunten passen er vaak goed. Het model beoordeelt elk team binnen de Eredivisie zelf, zodat je ziet waar de favoriet duidelijk sterker is en waar de wedstrijd open ligt. Hieronder de voorspellingen voor elke wedstrijd van de week.'],
    },
    ucl: {
      slug: 'champions-league-voorspellingen', h1: 'Champions League Voorspellingen',
      titles: ['Champions League Voorspellingen: Wedstrijden en Analyse', 'Champions League Voorspellingen'],
      description: 'Champions League voorspellingen gratis: wedstrijden van de komende zeven dagen met uitslag, doelpunten en beide teams scoren en zekerheid per voorspelling.',
      intro: ['In de Champions League treffen clubs uit verschillende competities elkaar, wat een wedstrijd lastiger te beoordelen maakt. Kijk naar de zekerheid van elke voorspelling en, op de wedstrijdpagina, naar de vorm en onderlinge duels van beide teams.'],
    },
    uel: {
      slug: 'europa-league-voorspellingen', h1: 'Europa League Voorspellingen',
      titles: ['Europa League Voorspellingen: Wedstrijden en Analyse', 'Europa League Voorspellingen'],
      description: 'Europa League voorspellingen gratis: de wedstrijden van de komende zeven dagen met uitslag, doelpunten en beide teams scoren en de zekerheid van elke voorspelling.',
      intro: ['In de Europa League spelen grote clubs tegen teams uit kleinere competities. Gebruik deze voorspellingen samen met de actuele vorm en de onderlinge duels op de wedstrijdpagina.'],
    },
  },
  hubBlocks: [
    { h: 'Zo komen onze voetbalvoorspellingen tot stand', p: 'Het model is voor elke wedstrijd hetzelfde. Het meet hoeveel doelpunten elk team maakt en tegenkrijgt in de eigen competitie, geeft recente resultaten meer gewicht, telt het thuisvoordeel mee en bouwt met een Poisson-model met Dixon-Coles-correctie een tabel van exacte uitslagen. Daaruit volgt de kans op elke markt: uitslag, meer of minder doelpunten en beide teams scoren.' },
    { h: '1X2, meer of minder doelpunten, beide teams scoren en dubbele kans', p: 'Een 1X2-weddenschap gaat over de uitslag na 90 minuten: 1 thuiswinst, X gelijkspel, 2 uitwinst. Meer dan 2,5 doelpunten wint bij minstens drie doelpunten, minder dan 2,5 bij hooguit twee. Beide teams scoren wint als elk team minstens één keer scoort. Dubbele kans dekt twee van de drie uitkomsten: 1X, X2 of 12.' },
    { h: 'Voorspellingen per competitie en per dag', p: 'Elke competitie en elke dag heeft een eigen pagina: de voorspellingen van vandaag en morgen, de Eredivisie, de Champions League, de Europa League of de combinatie voor het weekend.' },
    { h: 'Een voorspelling is geen gegarandeerde winst', p: 'Geen enkele site kan winst garanderen. Een voorspelling wijst een waarschijnlijke uitkomst aan, geen zekere. Speel alleen met geld dat je kunt missen en stop zodra gokken geen plezier meer is.' },
  ],
  accaBlocks: [
    { h: 'Zo werkt een combinatieweddenschap', p: 'Een combinatie voegt meerdere selecties samen tot één weddenschap. De koersen worden vermenigvuldigd, dus de winst groeit snel, maar elke wedstrijd moet uitkomen: één misser en de hele weddenschap is verloren. Drie wedstrijden tegen koers 1,50 leveren samen 3,38 op, maar als elk twee kansen op drie heeft, komen alle drie samen maar ongeveer 30% van de tijd uit.' },
    { h: 'Zo kiezen we onze combinaties', p: 'Een combinatie gebruikt alleen voorspellingen met een zekerheid van 60% of hoger, bij koersen vanaf 1,40, met één selectie per wedstrijd en allemaal van hetzelfde type, bijvoorbeeld meer dan 1,5 doelpunt of beide teams scoren. De combinaties worden volgens deze regels uit de voorspellingen van het model gebouwd en onze redactie kan ze aanpassen of verbergen. De koersen zijn de beste op het moment van publicatie en veranderen: controleer ze voordat je inzet.' },
    { h: 'Minder risico', p: 'Korte combinaties komen veel vaker uit dan lange en enkelvoudige weddenschappen nog vaker. Geen enkele voorspelling is gegarandeerd: zet alleen in wat je kunt missen. Vanaf 18 jaar.' },
  ],
  faq: [
    { q: 'Zijn de voorspellingen van Premier Predictz gratis?', a: 'Ja. De voorspellingen van de dag, de vorm van teams, onderlinge duels en standen zijn gratis. Premier Predictz Pro is een optioneel abonnement met extra hulpmiddelen.' },
    { q: 'Hoe worden de voetbalvoorspellingen berekend?', a: 'Een statistisch model meet de gemaakte en tegengekregen doelpunten van elk team in de eigen competitie, geeft recente wedstrijden meer gewicht en telt het thuisvoordeel mee. Met een Poisson-model en de Dixon-Coles-correctie volgt daaruit de kans op elke exacte uitslag en dus op elke markt.' },
    { q: 'Welke voorspelling is het zekerst?', a: 'Geen enkele voorspelling is zeker. Weddenschappen met een hogere kans, zoals meer dan 1,5 doelpunt of dubbele kans, komen vaker uit maar betalen minder. De getoonde zekerheid is de kans die het model aan de uitkomst geeft.' },
    { q: 'Wat betekent beide teams scoren?', a: 'Beide teams scoren (BTTS) wint als elk team minstens één doelpunt maakt, ongeacht de uitslag: 1-1, 2-1 en 3-2 winnen, 1-0 en 0-0 verliezen.' },
    { q: 'Wat betekenen meer en minder doelpunten?', a: 'Meer dan 2,5 doelpunten wint bij drie of meer doelpunten, minder dan 2,5 bij twee of minder. De 0,5 voorkomt terugbetaling: elke weddenschap wint of verliest.' },
  ],
  treble: {
    title: 'Combinaties voor het Weekend', titleWithDoubles: 'Dubbele en Drievoudige Combinaties voor het Weekend', satSun: 'Za en Zo',
    days: { Saturday: 'Zaterdag', Sunday: 'Zondag' }, kickOff: 'Aftrap {date} om {time}', multiple: 'Drievoudig', double: 'Dubbel', headline: '{kind}: {market}',
    chanceBoth: 'Kans dat beide uitkomen: {pct}%. ', chanceAll: 'Kans dat alle drie uitkomen: {pct}%. ',
    lossDouble: 'Een dubbele combinatie verliest als één wedstrijd verliest. De koersen zijn de beste beschikbare en veranderen; vanaf 18 jaar, speel met mate.',
    lossTreble: 'Een drievoudige combinatie verliest als één wedstrijd verliest. De koersen zijn de beste beschikbare en veranderen; vanaf 18 jaar, speel met mate.',
    families: { 'BTTS': 'Beide scoren', 'BTTS No': 'Beide scoren niet', 'Over 1.5 Goals': 'Meer dan 1,5 doelpunt', 'Over 2.5 Goals': 'Meer dan 2,5 doelpunten', 'Over 3.5 Goals': 'Meer dan 3,5 doelpunten', 'Under 2.5 Goals': 'Minder dan 2,5 doelpunten', 'Under 3.5 Goals': 'Minder dan 3,5 doelpunten', 'Double Chance': 'Dubbele kans', 'Win': 'Winst', 'Mixed': 'Gemengd' },
    markets, confidence: 'zekerheid {n}%', locale: 'nl-NL',
  },
};
