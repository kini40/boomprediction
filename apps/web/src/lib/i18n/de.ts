import type { Dict } from './types';

const markets: Record<string, string> = {
  home_win: 'Heimsieg (1)', away_win: 'Auswärtssieg (2)', draw: 'Unentschieden (X)',
  home_or_draw: 'Heimsieg oder Unentschieden (1X)', away_or_draw: 'Auswärtssieg oder Unentschieden (X2)', home_or_away: 'Heim- oder Auswärtssieg (12)',
  over_1_5: 'Über 1,5 Tore', over_2_5: 'Über 2,5 Tore', over_3_5: 'Über 3,5 Tore', under_2_5: 'Unter 2,5 Tore', under_3_5: 'Unter 3,5 Tore',
  btts_yes: 'Beide Teams treffen', btts_no: 'Nicht beide Teams treffen',
  home_over_0_5: 'Heimteam: über 0,5 Tore', home_over_1_5: 'Heimteam: über 1,5 Tore', away_over_0_5: 'Auswärtsteam: über 0,5 Tore', away_over_1_5: 'Auswärtsteam: über 1,5 Tore',
  ht_over_0_5: '1. Halbzeit: über 0,5 Tore', ht_over_1_5: '1. Halbzeit: über 1,5 Tore',
  corners_over_7_5: 'Über 7,5 Ecken', corners_over_8_5: 'Über 8,5 Ecken', corners_over_9_5: 'Über 9,5 Ecken', corners_over_10_5: 'Über 10,5 Ecken', corners_over_11_5: 'Über 11,5 Ecken',
  ht_corners_over_3_5: '1. Halbzeit: über 3,5 Ecken', ht_corners_over_4_5: '1. Halbzeit: über 4,5 Ecken', ht_corners_over_5_5: '1. Halbzeit: über 5,5 Ecken',
};

export const de: Dict = {
  lang: 'de', htmlLang: 'de', hreflang: 'de', locale: 'de-DE', tz: 'Europe/Berlin', langName: 'Deutsch',
  leagueSlug: 'bundesliga', leagueName: 'Bundesliga', cups: { ucl: 'Champions League', uel: 'Europa League' },
  ui: {
    login: 'Anmelden', register: 'Registrieren', confidence: 'Konfidenz {n} %', more: 'Weitere Fußball Tipps', faq: 'Häufige Fragen',
    tzNote: 'Alle Zeiten in deutscher Zeit.',
    empty: 'Die Tipps für diese Seite werden gerade vorbereitet. Bitte schauen Sie gleich noch einmal vorbei.',
    emptyLeague: 'In den nächsten sieben Tagen gibt es keine {league}-Spiele mit Tipp, was in einer Spielpause normal ist. Die Tipps erscheinen, sobald die Spiele angesetzt sind.',
    strongest: 'Die stärksten Tipps der nächsten Tage', weekMatches: 'Tipps der Woche', table: 'Tabelle',
    tableHead: ['#', 'Verein', 'Sp', 'S', 'U', 'N', 'Diff', 'Pkt'],
    howTo: { h: 'So nutzen Sie die Tipps', p: 'Eine höhere Konfidenz heißt, dass das Modell den Ausgang für wahrscheinlicher hält, nicht dass er sicher ist: Ein Tipp mit 75 % geht trotzdem etwa jedes vierte Mal daneben. Öffnen Sie das Spiel, um Form, direkte Duelle und letzte Ergebnisse beider Teams zu sehen, setzen Sie lieber Einzelwetten als lange Kombis und setzen Sie nie mehr, als Sie verlieren können.' },
    cardsNote: 'Die Wochenend-Kombis erscheinen etwa drei Tage vor dem Anstoß, wenn die Buchmacher ihre Quoten veröffentlichen. Wird oben keine angezeigt, erfüllt noch keine die Bedingungen: Wir zeigen lieber nichts, als eine Kombi mit schwachen Tipps aufzufüllen.',
    tagline: 'Statistische Fußball Tipps, Spielanalysen und eine öffentliche Bilanz aller Ergebnisse, berechnet mit einem Poisson-Toremodell mit Dixon-Coles-Korrektur.',
    responsible: 'Glücksspiel kann süchtig machen. Teilnahme erst ab 18 Jahren. Kein Tipp ist eine Gewissheit.',
    allPages: 'Alle Tipps', languages: 'Sprachen', legal: 'Rechtliches', legalNote: '(auf Englisch)',
    trackRecord: 'Bilanz aller Tipps (auf Englisch)', english: 'English', openMatch: 'Spielseite (auf Englisch)',
  },
  markets,
  pages: {
    hub: {
      slug: '', h1: 'Fußball Tipps und Prognosen für Heute und Morgen',
      titles: ['Fußball Tipps und Prognosen kostenlos', 'Fußball Tipps kostenlos'],
      description: 'Kostenlose Fußball Tipps und Prognosen für heute und morgen: Bundesliga, Premier League, Champions League und mehr, mit Konfidenz und öffentlicher Bilanz.',
      intro: [
        'Premier Predictz veröffentlicht jeden Tag kostenlose Fußball Tipps für Ligen und Pokale aus aller Welt. Jeder Tipp nennt den Markt, den das Modell für das Spiel für am wahrscheinlichsten hält, etwa Spielausgang 1X2, Über/Unter-Tore, Beide Teams treffen oder Doppelte Chance, dazu eine Konfidenz in Prozent.',
        'Wir versprechen keine Gewinne: Kein Tipp ist eine Gewissheit. Wir zeigen, wie das Modell arbeitet, und in der öffentlichen Bilanz auch seine Fehler.',
      ],
    },
    today: {
      slug: 'wett-tipps-heute', h1: 'Wett Tipps Heute',
      titles: ['Wett Tipps Heute: Alle Spiele und Prognosen', 'Wett Tipps Heute'],
      description: 'Wett Tipps heute kostenlos: die Fußballspiele des Tages nach Konfidenz sortiert, mit Ausgang, Toren und Beide Teams treffen, berechnet von einem Statistikmodell.',
      intro: ['Die Fußball Tipps von heute, vom stärksten zum schwächsten. Zu jedem Spiel nennt das Modell den Markt mit der höchsten Wahrscheinlichkeit, etwa Spielausgang, Über/Unter-Tore, Beide Teams treffen oder Doppelte Chance, und wie sicher es sich dabei ist.'],
    },
    tomorrow: {
      slug: 'fussball-tipps-morgen', h1: 'Fußball Tipps Morgen',
      titles: ['Fußball Tipps Morgen: Alle Spiele und Prognosen', 'Fußball Tipps Morgen'],
      description: 'Fußball Tipps für morgen kostenlos: die Spiele von morgen nach Konfidenz sortiert, mit Ausgang, Toren und Beide Teams treffen, berechnet von einem Statistikmodell.',
      intro: ['Die Fußball Tipps von morgen, vom stärksten zum schwächsten, damit Sie in Ruhe planen können. Sie werden aktualisiert, sobald neue Ergebnisse und Aufstellungen vorliegen.'],
    },
    acca: {
      slug: 'kombiwette-tipps', h1: 'Kombiwette Tipps: Zweier- und Dreierkombi am Wochenende',
      titles: ['Kombiwette Tipps: Zweier- und Dreierkombi', 'Kombiwette Tipps kostenlos'],
      description: 'Kombiwette Tipps kostenlos: Zweier- und Dreierkombis fürs Wochenende aus den stärksten Tipps des Modells, mit Quote und Wahrscheinlichkeit, dass alle gewinnen.',
      intro: ['Jedes Wochenende veröffentlichen wir für Samstag und Sonntag eine Kombi mit zwei oder drei Spielen, zusammengestellt aus den Tipps, die das Modell am stärksten bewertet. Zu jeder Kombi sehen Sie die Gesamtquote, Quote und Konfidenz jedes Spiels und die Wahrscheinlichkeit, dass alle gewinnen.'],
    },
    league: {
      slug: 'bundesliga-tipps', h1: 'Bundesliga Tipps und Prognose',
      titles: ['Bundesliga Tipps und Prognose: Spiele der Woche', 'Bundesliga Tipps und Prognose'],
      description: 'Bundesliga Tipps und Prognose kostenlos: alle Spiele der nächsten sieben Tage mit Ausgang, Toren und Beide Teams treffen, dazu die aktuelle Tabelle.',
      intro: ['Die Bundesliga ist für viele Tore bekannt, deshalb passen Tipps auf Über 1,5 und Über 2,5 Tore oft gut. Jede Bundesliga Prognose wird aus Heim- und Auswärtsform berechnet und gewichtet jüngere Ergebnisse stärker. Unten stehen die Tipps zu jedem Spiel der Woche.'],
    },
    ucl: {
      slug: 'champions-league-tipps', h1: 'Champions League Tipps',
      titles: ['Champions League Tipps: Spiele und Analysen', 'Champions League Tipps'],
      description: 'Champions League Tipps kostenlos: die Spiele der nächsten sieben Tage mit Ausgang, Toren und Beide Teams treffen und der Konfidenz jedes Tipps.',
      intro: ['In der Champions League treffen Klubs aus verschiedenen Ligen aufeinander, was ein Spiel schwerer einschätzbar macht. Achten Sie auf die Konfidenz jedes Tipps und auf Form und direkte Duelle beider Teams auf der Spielseite.'],
    },
    uel: {
      slug: 'europa-league-tipps', h1: 'Europa League Tipps',
      titles: ['Europa League Tipps: Spiele und Analysen', 'Europa League Tipps'],
      description: 'Europa League Tipps kostenlos: die Spiele der nächsten sieben Tage mit Ausgang, Toren und Beide Teams treffen und der Konfidenz jedes Tipps.',
      intro: ['In der Europa League treffen große Klubs auf Teams aus kleineren Ligen. Nutzen Sie diese Tipps zusammen mit der aktuellen Form und den direkten Duellen auf der Spielseite.'],
    },
  },
  hubBlocks: [
    { h: 'So entstehen unsere Fußball Tipps', p: 'Das Modell ist für jedes Spiel dasselbe. Es misst, wie viele Tore jedes Team in seiner eigenen Liga schießt und kassiert, gewichtet jüngere Ergebnisse stärker, berücksichtigt den Heimvorteil und baut mit einem Poisson-Modell mit Dixon-Coles-Korrektur eine Tabelle aller genauen Ergebnisse auf. Daraus ergibt sich die Wahrscheinlichkeit jedes Marktes: Spielausgang, Über/Unter-Tore und Beide Teams treffen.' },
    { h: '1X2, Über/Unter, Beide Teams treffen und Doppelte Chance', p: 'Die 1X2-Wette tippt den Ausgang nach 90 Minuten: 1 Heimsieg, X Unentschieden, 2 Auswärtssieg. Über 2,5 Tore gewinnt, wenn mindestens drei Tore fallen, Unter 2,5 bei höchstens zwei. Beide Teams treffen gewinnt, wenn jede Mannschaft mindestens einmal trifft. Die Doppelte Chance deckt zwei von drei Ausgängen ab: 1X, X2 oder 12.' },
    { h: 'Tipps nach Liga und Tag', p: 'Jeder Wettbewerb und jeder Tag hat seine eigene Seite: die Tipps für heute und morgen, die Bundesliga, die Champions League und die Europa League oder die Wochenend-Kombi.' },
    { h: 'Ein Tipp ist kein garantierter Gewinn', p: 'Keine Seite kann einen Gewinn garantieren. Ein Tipp nennt einen wahrscheinlichen, keinen sicheren Ausgang. Spielen Sie nur mit Geld, dessen Verlust Sie verkraften, und hören Sie auf, wenn Glücksspiel keinen Spaß mehr macht.' },
  ],
  accaBlocks: [
    { h: 'So funktioniert eine Kombiwette', p: 'Eine Kombiwette verbindet mehrere Tipps zu einer Wette. Die Quoten werden multipliziert, der Gewinn wächst also schnell, aber jedes Spiel muss gewinnen: Ein Fehler, und die ganze Wette ist verloren. Drei Spiele mit Quote 1,50 zahlen insgesamt 3,38, doch wenn jedes zu zwei Dritteln gelingt, gewinnen alle drei zusammen nur etwa 30 % der Zeit.' },
    { h: 'So wählen wir unsere Kombis', p: 'Eine Kombi verwendet nur Tipps mit einer Konfidenz von 60 % oder mehr, bei Quoten ab 1,40, mit einem Tipp pro Spiel und nur einer Wettart, zum Beispiel Über 1,5 Tore oder Beide Teams treffen. Die Kombis werden nach diesen Regeln aus den Tipps des Modells gebaut, unsere Redaktion kann sie ändern oder ausblenden. Die Quoten sind die besten zum Zeitpunkt der Erstellung und ändern sich: Prüfen Sie sie vor dem Wetten.' },
    { h: 'Weniger Risiko', p: 'Kurze Kombis gewinnen viel öfter als lange, Einzelwetten noch öfter. Kein Tipp ist garantiert: Setzen Sie nur, was Sie verlieren können. Ab 18 Jahren.' },
  ],
  faq: [
    { q: 'Sind die Tipps von Premier Predictz kostenlos?', a: 'Ja. Die Tipps des Tages, die Form der Teams, direkte Duelle und Tabellen sind kostenlos lesbar. Premier Predictz Pro ist ein freiwilliges Abo mit zusätzlichen Werkzeugen.' },
    { q: 'Wie werden die Fußball Prognosen berechnet?', a: 'Ein Statistikmodell misst die erzielten und kassierten Tore jedes Teams in seiner Liga, gewichtet jüngere Spiele stärker und berücksichtigt den Heimvorteil. Mit einem Poisson-Modell und der Dixon-Coles-Korrektur ergibt sich daraus die Wahrscheinlichkeit jedes genauen Ergebnisses und damit jedes Marktes.' },
    { q: 'Welcher Tipp ist am sichersten?', a: 'Kein Tipp ist sicher. Wetten mit höherer Wahrscheinlichkeit, etwa Über 1,5 Tore oder die Doppelte Chance, gewinnen öfter, zahlen aber weniger. Die angezeigte Konfidenz ist die Wahrscheinlichkeit, die das Modell dem Ausgang gibt.' },
    { q: 'Was bedeutet Beide Teams treffen?', a: 'Beide Teams treffen (BTTS) gewinnt, wenn jede Mannschaft mindestens ein Tor erzielt, egal wie das Spiel ausgeht: 1:1, 2:1 und 3:2 gewinnen, 1:0 und 0:0 verlieren.' },
    { q: 'Was bedeuten Über und Unter bei Toren?', a: 'Über 2,5 Tore gewinnt, wenn drei oder mehr Tore fallen, Unter 2,5 bei zwei oder weniger. Die 0,5 verhindert eine Rückzahlung: Jede Wette gewinnt oder verliert.' },
  ],
  treble: {
    title: 'Wochenend-Kombis', titleWithDoubles: 'Zweier- und Dreierkombis am Wochenende', satSun: 'Sa und So',
    days: { Saturday: 'Samstag', Sunday: 'Sonntag' }, kickOff: 'Anstoß {date} um {time} Uhr', multiple: 'Dreierkombi', double: 'Zweierkombi', headline: '{kind}: {market}',
    chanceBoth: 'Wahrscheinlichkeit, dass beide gewinnen: {pct} %. ', chanceAll: 'Wahrscheinlichkeit, dass alle drei gewinnen: {pct} %. ',
    lossDouble: 'Eine Zweierkombi verliert, wenn ein Spiel verliert. Die Quoten sind die besten verfügbaren und ändern sich; ab 18 Jahren, spielen Sie verantwortungsvoll.',
    lossTreble: 'Eine Dreierkombi verliert, wenn ein Spiel verliert. Die Quoten sind die besten verfügbaren und ändern sich; ab 18 Jahren, spielen Sie verantwortungsvoll.',
    families: { 'BTTS': 'Beide treffen', 'BTTS No': 'Nicht beide treffen', 'Over 1.5 Goals': 'Über 1,5 Tore', 'Over 2.5 Goals': 'Über 2,5 Tore', 'Over 3.5 Goals': 'Über 3,5 Tore', 'Under 2.5 Goals': 'Unter 2,5 Tore', 'Under 3.5 Goals': 'Unter 3,5 Tore', 'Double Chance': 'Doppelte Chance', 'Win': 'Sieg', 'Mixed': 'Gemischt' },
    markets, confidence: 'Konfidenz {n} %', locale: 'de-DE',
  },
};
