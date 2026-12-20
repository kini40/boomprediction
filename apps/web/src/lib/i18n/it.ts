import type { Dict } from './types';

const markets: Record<string, string> = {
  home_win: 'Vittoria casa (1)', away_win: 'Vittoria trasferta (2)', draw: 'Pareggio (X)',
  home_or_draw: 'Casa o pareggio (1X)', away_or_draw: 'Trasferta o pareggio (X2)', home_or_away: 'Casa o trasferta (12)',
  over_1_5: 'Over 1.5 gol', over_2_5: 'Over 2.5 gol', over_3_5: 'Over 3.5 gol', under_2_5: 'Under 2.5 gol', under_3_5: 'Under 3.5 gol',
  btts_yes: 'Gol (entrambe segnano)', btts_no: 'No Gol (non segnano entrambe)',
  home_over_0_5: 'Casa: over 0.5 gol', home_over_1_5: 'Casa: over 1.5 gol', away_over_0_5: 'Trasferta: over 0.5 gol', away_over_1_5: 'Trasferta: over 1.5 gol',
  ht_over_0_5: 'Primo tempo: over 0.5 gol', ht_over_1_5: 'Primo tempo: over 1.5 gol',
  corners_over_7_5: 'Over 7.5 corner', corners_over_8_5: 'Over 8.5 corner', corners_over_9_5: 'Over 9.5 corner', corners_over_10_5: 'Over 10.5 corner', corners_over_11_5: 'Over 11.5 corner',
  ht_corners_over_3_5: 'Primo tempo: over 3.5 corner', ht_corners_over_4_5: 'Primo tempo: over 4.5 corner', ht_corners_over_5_5: 'Primo tempo: over 5.5 corner',
};

export const it: Dict = {
  lang: 'it', htmlLang: 'it', hreflang: 'it', locale: 'it-IT', tz: 'Europe/Rome', langName: 'Italiano',
  leagueSlug: 'seriea', leagueName: 'Serie A', cups: { ucl: 'Champions League', uel: 'Europa League' },
  ui: {
    login: 'Accedi', register: 'Registrati', confidence: 'affidabilità {n}%', more: 'Altri pronostici calcio', faq: 'Domande frequenti',
    tzNote: 'Orari in ora italiana.',
    empty: 'I pronostici per questa pagina sono in preparazione. Torna a controllare tra poco.',
    emptyLeague: 'Nei prossimi sette giorni non ci sono partite di {league} con un pronostico, cosa normale durante una pausa del calendario. I pronostici compaiono appena le partite sono in programma.',
    strongest: 'I pronostici più forti dei prossimi giorni', weekMatches: 'Pronostici della settimana', table: 'Classifica',
    tableHead: ['#', 'Squadra', 'G', 'V', 'N', 'P', 'DR', 'Pt'],
    howTo: { h: 'Come usare i pronostici', p: 'Un’affidabilità più alta significa che il modello considera quell’esito più probabile, non che sia certo: un pronostico al 75% perde comunque circa una volta su quattro. Apri la partita per vedere forma, scontri diretti e ultimi risultati delle due squadre, preferisci le singole alle multiple lunghe e non puntare mai più di quanto puoi permetterti di perdere.' },
    cardsNote: 'Le schedine del weekend compaiono circa tre giorni prima del calcio d’inizio, quando i bookmaker pubblicano le quote. Se qui sopra non ne vedi, nessuna ha ancora i requisiti: preferiamo non mostrare nulla piuttosto che riempire una schedina con pronostici deboli.',
    tagline: 'Pronostici calcio statistici, analisi delle partite e uno storico pubblico dei risultati, basati su un modello di gol Poisson con correzione Dixon-Coles.',
    responsible: 'Gioca responsabilmente. Il gioco è vietato ai minori di 18 anni e può causare dipendenza. Nessun pronostico è una certezza.',
    allPages: 'Tutti i pronostici', languages: 'Lingue', legal: 'Informazioni legali', legalNote: '(in inglese)',
    trackRecord: 'Storico dei pronostici (in inglese)', english: 'English', openMatch: 'Scheda della partita (in inglese)',
  },
  markets,
  pages: {
    hub: {
      slug: '', h1: 'Pronostici Calcio Oggi e Domani',
      titles: ['Pronostici Calcio Gratis con Statistiche', 'Pronostici Calcio Gratis'],
      description: 'Pronostici calcio gratis per oggi e domani: Serie A, Premier League, Champions League e altri campionati, con affidabilità e storico pubblico.',
      intro: [
        'Premier Predictz pubblica ogni giorno pronostici calcio gratuiti per i campionati e le coppe di tutto il mondo. Ogni pronostico indica il mercato che il modello considera più probabile per quella partita, come esito finale 1X2, Under/Over, Gol/NoGol o doppia chance, e una percentuale di affidabilità.',
        'Non promettiamo vincite: nessun pronostico è una certezza. Mostriamo come lavora il modello e, nello storico pubblico, anche gli errori.',
      ],
    },
    today: {
      slug: 'pronostici-calcio-oggi', h1: 'Pronostici Calcio Oggi',
      titles: ['Pronostici Calcio Oggi: Tutte le Partite', 'Pronostici Calcio Oggi'],
      description: 'Pronostici calcio oggi gratis: le partite del giorno in ordine di affidabilità, con esito, gol e Gol/NoGol calcolati da un modello statistico.',
      intro: ['I pronostici calcio di oggi, dal più forte al più debole. Per ogni partita il modello indica il mercato con la probabilità più alta, come esito finale, Under/Over, Gol/NoGol o doppia chance, e quanto è sicuro di quella scelta.'],
    },
    tomorrow: {
      slug: 'pronostici-calcio-domani', h1: 'Pronostici Calcio Domani',
      titles: ['Pronostici Calcio Domani: Tutte le Partite', 'Pronostici Calcio Domani'],
      description: 'Pronostici calcio domani gratis: le partite di domani in ordine di affidabilità, con esito, gol e Gol/NoGol calcolati da un modello statistico.',
      intro: ['I pronostici calcio di domani, dal più forte al più debole, per prepararti con calma. I pronostici vengono aggiornati quando arrivano nuovi risultati e le formazioni.'],
    },
    acca: {
      slug: 'schedina-oggi', h1: 'Schedina Calcio: Multipla e Doppia del Weekend',
      titles: ['Schedina Calcio: Multipla e Doppia Gratis', 'Schedina Calcio Gratis'],
      description: 'Schedina calcio gratis: doppie e multiple del weekend costruite dai pronostici più forti del modello, con quota e probabilità che vincano tutte.',
      intro: ['Ogni weekend pubblichiamo una multipla o una doppia per sabato e domenica, costruita con i pronostici che il modello giudica più forti. Per ogni schedina trovi la quota complessiva, il prezzo e l’affidabilità di ogni partita e la probabilità che vincano tutte.'],
    },
    league: {
      slug: 'pronostici-serie-a', h1: 'Pronostici Serie A',
      titles: ['Pronostici Serie A: Partite della Settimana', 'Pronostici Serie A'],
      description: 'Pronostici Serie A gratis: tutte le partite dei prossimi sette giorni con esito, gol e Gol/NoGol, più la classifica aggiornata.',
      intro: ['La Serie A è nota per partite tattiche e spesso a basso punteggio, ed è qui che la correzione Dixon-Coles del nostro modello aiuta di più: corregge la probabilità di risultati come 0-0, 1-0 e 1-1. Sotto trovi i pronostici di ogni partita della settimana.'],
    },
    ucl: {
      slug: 'pronostici-champions-league', h1: 'Pronostici Champions League',
      titles: ['Pronostici Champions League: Partite e Analisi', 'Pronostici Champions League'],
      description: 'Pronostici Champions League gratis: le partite dei prossimi sette giorni con esito, gol e Gol/NoGol e l’affidabilità di ogni pronostico.',
      intro: ['La Champions League mette di fronte squadre di campionati diversi, e questo rende una partita più difficile da leggere. Guarda l’affidabilità di ogni pronostico e, nella scheda della partita, forma e scontri diretti delle due squadre.'],
    },
    uel: {
      slug: 'pronostici-europa-league', h1: 'Pronostici Europa League',
      titles: ['Pronostici Europa League: Partite e Analisi', 'Pronostici Europa League'],
      description: 'Pronostici Europa League gratis: le partite dei prossimi sette giorni con esito, gol e Gol/NoGol e l’affidabilità di ogni pronostico.',
      intro: ['L’Europa League mescola grandi club e squadre di campionati più piccoli. Usa questi pronostici insieme a forma recente e scontri diretti che trovi nella scheda di ogni partita.'],
    },
  },
  hubBlocks: [
    { h: 'Come nascono i nostri pronostici calcio', p: 'Il modello è lo stesso per ogni partita. Misura quanti gol ogni squadra segna e subisce nel proprio campionato, dà più peso ai risultati recenti, aggiunge il fattore campo e costruisce una griglia dei risultati esatti con un modello di Poisson corretto con Dixon-Coles. Da quella griglia si ricava la probabilità di ogni mercato: esito finale, Under/Over e Gol/NoGol.' },
    { h: '1X2, Under/Over, Gol/NoGol e doppia chance', p: 'Il 1X2 è l’esito a fine partita: 1 vittoria della squadra di casa, X pareggio, 2 vittoria in trasferta. Over 2.5 vince se la partita ha almeno tre gol, Under 2.5 se ne ha al massimo due. Gol (GG) vince se segnano entrambe le squadre, No Gol (NG) se almeno una resta a secco. La doppia chance copre due esiti su tre: 1X, X2 oppure 12.' },
    { h: 'Pronostici per campionato e per giorno', p: 'Ogni competizione e ogni giorno ha la sua pagina: scegli tra i pronostici di oggi e di domani, la Serie A, la Champions League e l’Europa League, oppure la schedina del weekend.' },
    { h: 'Un pronostico non è una vincita garantita', p: 'Nessun sito può garantire una vincita. Un pronostico indica un esito probabile, non certo. Gioca solo ciò che puoi permetterti di perdere e fermati se il gioco smette di essere un divertimento.' },
  ],
  accaBlocks: [
    { h: 'Come funziona una multipla', p: 'Una multipla unisce più selezioni in un’unica giocata. Le quote si moltiplicano, quindi la vincita cresce in fretta, ma tutte le partite devono essere vincenti: basta un errore e perdi l’intera giocata. Tre partite a quota 1.50 pagano 3.38 in totale, ma se ognuna ha due probabilità su tre di riuscire, le tre insieme vincono solo il 30% delle volte circa.' },
    { h: 'Come scegliamo le schedine', p: 'Una schedina usa solo pronostici con affidabilità del 60% o più, a quote di 1.40 o superiori, con una sola partita per selezione e tutte dello stesso tipo di giocata, per esempio over 1.5 o Gol. Le schedine sono costruite dai pronostici del modello secondo queste regole e la redazione può modificarle o toglierle. Le quote sono le migliori disponibili al momento e cambiano: controllale prima di giocare.' },
    { h: 'Meno rischio', p: 'Le multiple corte vincono molto più spesso di quelle lunghe e le singole più ancora. Nessun pronostico è garantito: gioca solo ciò che puoi permetterti di perdere. Vietato ai minori di 18 anni.' },
  ],
  faq: [
    { q: 'I pronostici di Premier Predictz sono gratuiti?', a: 'Sì. I pronostici giornalieri, la forma delle squadre, gli scontri diretti e le classifiche si leggono gratis. Premier Predictz Pro è un abbonamento facoltativo con strumenti in più.' },
    { q: 'Come si calcolano i pronostici calcio?', a: 'Un modello statistico misura i gol segnati e subiti da ogni squadra nel proprio campionato, dà più peso alle partite recenti e aggiunge il fattore campo. Con un modello di Poisson e la correzione Dixon-Coles ricava la probabilità di ogni risultato esatto e, da lì, di ogni mercato.' },
    { q: 'Qual è il pronostico più sicuro?', a: 'Nessun pronostico è sicuro. Le giocate con probabilità più alta, come over 1.5 o la doppia chance, vincono più spesso ma pagano meno. L’affidabilità mostrata è la probabilità che il modello assegna all’esito.' },
    { q: 'Cosa significano Gol e No Gol?', a: 'Gol (GG) vince se entrambe le squadre segnano almeno una rete, qualunque sia il risultato: 1-1, 2-1 e 3-2 vincono, 1-0 e 0-0 perdono. No Gol (NG) vince quando almeno una squadra non segna.' },
    { q: 'Cosa significano Under e Over?', a: 'Over 2.5 vince se la partita ha tre o più gol in totale, Under 2.5 se ne ha due o meno. Il 0.5 evita il rimborso: ogni giocata vince o perde.' },
  ],
  treble: {
    title: 'Schedine del Weekend', titleWithDoubles: 'Doppie e Multiple del Weekend', satSun: 'Sab e Dom',
    days: { Saturday: 'Sabato', Sunday: 'Domenica' }, kickOff: 'Calcio d’inizio {date} alle {time}', multiple: 'Multipla', double: 'Doppia', headline: '{kind} {market}',
    chanceBoth: 'Probabilità che vincano entrambe: {pct}%. ', chanceAll: 'Probabilità che vincano tutte e tre: {pct}%. ',
    lossDouble: 'Una doppia perde se perde una partita. Le quote sono le migliori disponibili e cambiano; vietato ai minori di 18 anni, gioca responsabilmente.',
    lossTreble: 'Una tripla perde se perde una partita. Le quote sono le migliori disponibili e cambiano; vietato ai minori di 18 anni, gioca responsabilmente.',
    families: { 'BTTS': 'Gol', 'BTTS No': 'No Gol', 'Over 1.5 Goals': 'Over 1.5', 'Over 2.5 Goals': 'Over 2.5', 'Over 3.5 Goals': 'Over 3.5', 'Under 2.5 Goals': 'Under 2.5', 'Under 3.5 Goals': 'Under 3.5', 'Double Chance': 'Doppia chance', 'Win': 'Vittoria', 'Mixed': 'Mista' },
    markets, confidence: 'affidabilità {n}%', locale: 'it-IT',
  },
};
