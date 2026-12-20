import type { Dict } from './types';

const markets: Record<string, string> = {
  home_win: 'Victoire domicile (1)', away_win: 'Victoire extérieur (2)', draw: 'Match nul (N)',
  home_or_draw: 'Domicile ou nul (1N)', away_or_draw: 'Extérieur ou nul (N2)', home_or_away: 'Domicile ou extérieur (12)',
  over_1_5: 'Plus de 1,5 but', over_2_5: 'Plus de 2,5 buts', over_3_5: 'Plus de 3,5 buts', under_2_5: 'Moins de 2,5 buts', under_3_5: 'Moins de 3,5 buts',
  btts_yes: 'Les deux équipes marquent', btts_no: 'Les deux équipes ne marquent pas',
  home_over_0_5: 'Domicile : plus de 0,5 but', home_over_1_5: 'Domicile : plus de 1,5 but', away_over_0_5: 'Extérieur : plus de 0,5 but', away_over_1_5: 'Extérieur : plus de 1,5 but',
  ht_over_0_5: '1re mi-temps : plus de 0,5 but', ht_over_1_5: '1re mi-temps : plus de 1,5 but',
  corners_over_7_5: 'Plus de 7,5 corners', corners_over_8_5: 'Plus de 8,5 corners', corners_over_9_5: 'Plus de 9,5 corners', corners_over_10_5: 'Plus de 10,5 corners', corners_over_11_5: 'Plus de 11,5 corners',
  ht_corners_over_3_5: '1re mi-temps : plus de 3,5 corners', ht_corners_over_4_5: '1re mi-temps : plus de 4,5 corners', ht_corners_over_5_5: '1re mi-temps : plus de 5,5 corners',
};

export const fr: Dict = {
  lang: 'fr', htmlLang: 'fr', hreflang: 'fr', locale: 'fr-FR', tz: 'Europe/Paris', langName: 'Français',
  leagueSlug: 'ligue1', leagueName: 'Ligue 1', cups: { ucl: 'Ligue des champions', uel: 'Ligue Europa' },
  ui: {
    login: 'Connexion', register: 'Inscription', confidence: 'confiance {n} %', more: 'Autres pronostics foot', faq: 'Questions fréquentes',
    tzNote: 'Horaires de Paris.',
    empty: 'Les pronostics de cette page sont en cours de préparation. Revenez dans quelques instants.',
    emptyLeague: 'Aucun match de {league} avec pronostic dans les sept prochains jours, ce qui est normal pendant une pause du calendrier. Les pronostics apparaissent dès que les matchs sont programmés.',
    strongest: 'Les pronostics les plus solides des prochains jours', weekMatches: 'Pronostics de la semaine', table: 'Classement',
    tableHead: ['#', 'Équipe', 'J', 'G', 'N', 'P', 'Diff', 'Pts'],
    howTo: { h: 'Comment utiliser ces pronostics', p: 'Une confiance plus élevée signifie que le modèle juge ce résultat plus probable, pas qu’il est certain : un pronostic à 75 % se trompe quand même environ une fois sur quatre. Ouvrez le match pour voir la forme, les confrontations directes et les derniers résultats des deux équipes, préférez les paris simples aux gros combinés et ne misez jamais plus que ce que vous pouvez perdre.' },
    cardsNote: 'Les combinés du week-end apparaissent environ trois jours avant le coup d’envoi, lorsque les bookmakers publient leurs cotes. Si aucun n’est affiché ci-dessus, aucun ne remplit encore les conditions : nous préférons ne rien montrer plutôt que de remplir un combiné avec des pronostics faibles.',
    tagline: 'Pronostics foot statistiques, analyses de matchs et un historique public des résultats, fondés sur un modèle de buts de Poisson avec correction de Dixon-Coles.',
    responsible: 'Jouer comporte des risques : endettement, isolement, dépendance. Réservé aux personnes majeures. Aucun pronostic n’est une certitude.',
    allPages: 'Tous les pronostics', languages: 'Langues', legal: 'Informations légales', legalNote: '(en anglais)',
    trackRecord: 'Historique des pronostics (en anglais)', english: 'English', openMatch: 'Fiche du match (en anglais)',
  },
  markets,
  pages: {
    hub: {
      slug: '', h1: 'Pronostic Foot du Jour et de Demain',
      titles: ['Pronostic Foot Gratuit avec Statistiques', 'Pronostic Foot Gratuit'],
      description: 'Pronostic foot gratuit pour aujourd’hui et demain : Ligue 1, Premier League, Ligue des champions et plus, avec indice de confiance et historique public.',
      intro: [
        'Premier Predictz publie chaque jour des pronostics foot gratuits pour les championnats et coupes du monde entier. Chaque pronostic indique le marché que le modèle juge le plus probable pour le match, comme le résultat 1N2, plus ou moins de buts, les deux équipes marquent ou la double chance, avec un indice de confiance.',
        'Nous ne promettons aucun gain : aucun pronostic n’est une certitude. Nous montrons comment le modèle travaille et, dans l’historique public, ses erreurs aussi.',
      ],
    },
    today: {
      slug: 'pronostic-foot-aujourdhui', h1: 'Pronostic Foot Aujourd’hui',
      titles: ['Pronostic Foot Aujourd’hui : Tous les Matchs', 'Pronostic Foot Aujourd’hui'],
      description: 'Pronostic foot aujourd’hui gratuit : les matchs du jour classés par confiance, avec résultat, buts et les deux équipes marquent, calculés par un modèle statistique.',
      intro: ['Les pronostics foot du jour, du plus solide au plus fragile. Pour chaque match, le modèle indique le marché le plus probable, comme le résultat, plus ou moins de buts, les deux équipes marquent ou la double chance, et son degré de confiance.'],
    },
    tomorrow: {
      slug: 'pronostic-foot-demain', h1: 'Pronostic Foot Demain',
      titles: ['Pronostic Foot Demain : Tous les Matchs', 'Pronostic Foot Demain'],
      description: 'Pronostic foot demain gratuit : les matchs de demain classés par confiance, avec résultat, buts et les deux équipes marquent, calculés par un modèle statistique.',
      intro: ['Les pronostics foot de demain, du plus solide au plus fragile, pour préparer vos paris sans stress. Ils sont mis à jour quand de nouveaux résultats et les compositions d’équipe arrivent.'],
    },
    acca: {
      slug: 'pronostic-foot-combine', h1: 'Pronostic Foot Combiné : Double et Triple du Week-end',
      titles: ['Pronostic Combiné Foot : Double et Triple', 'Pronostic Combiné Foot'],
      description: 'Pronostic combiné foot gratuit : doubles et triples du week-end bâtis sur les pronostics les plus solides du modèle, avec la cote et la probabilité de tout gagner.',
      intro: ['Chaque week-end, nous publions un combiné (double ou triple) pour le samedi et le dimanche, bâti sur les pronostics que le modèle juge les plus solides. Pour chacun, vous voyez la cote totale, le prix et la confiance de chaque match, et la probabilité que tous soient gagnants.'],
    },
    league: {
      slug: 'pronostic-ligue-1', h1: 'Pronostic Ligue 1',
      titles: ['Pronostic Ligue 1 : Matchs de la Semaine', 'Pronostic Ligue 1'],
      description: 'Pronostic Ligue 1 gratuit : tous les matchs des sept prochains jours avec résultat, buts et les deux équipes marquent, plus le classement à jour.',
      intro: ['La Ligue 1 compte quelques grands clubs et beaucoup d’équipes proches les unes des autres. Le modèle les note toutes à l’intérieur de la Ligue 1 elle-même : vous voyez où le favori est nettement plus fort et où le match est ouvert. Voici les pronostics de chaque match de la semaine.'],
    },
    ucl: {
      slug: 'pronostic-ligue-des-champions', h1: 'Pronostic Ligue des Champions',
      titles: ['Pronostic Ligue des Champions : Matchs et Analyses', 'Pronostic Ligue des Champions'],
      description: 'Pronostic Ligue des champions gratuit : les matchs des sept prochains jours avec résultat, buts et les deux équipes marquent et la confiance de chaque pronostic.',
      intro: ['La Ligue des champions réunit des clubs de championnats différents, ce qui rend un match plus difficile à lire. Regardez la confiance de chaque pronostic et, sur la fiche du match, la forme et les confrontations directes des deux équipes.'],
    },
    uel: {
      slug: 'pronostic-ligue-europa', h1: 'Pronostic Ligue Europa',
      titles: ['Pronostic Ligue Europa : Matchs et Analyses', 'Pronostic Ligue Europa'],
      description: 'Pronostic Ligue Europa gratuit : les matchs des sept prochains jours avec résultat, buts et les deux équipes marquent et la confiance de chaque pronostic.',
      intro: ['La Ligue Europa mêle grands clubs et équipes de championnats plus modestes. Utilisez ces pronostics avec la forme récente et les confrontations directes de chaque fiche de match.'],
    },
  },
  hubBlocks: [
    { h: 'Comment sont calculés nos pronostics foot', p: 'Le modèle est le même pour chaque match. Il mesure combien de buts chaque équipe marque et encaisse dans son propre championnat, donne plus de poids aux résultats récents, ajoute l’avantage du terrain et construit une grille des scores exacts avec un modèle de Poisson corrigé par Dixon-Coles. De cette grille se déduit la probabilité de chaque marché : résultat, plus ou moins de buts, les deux équipes marquent.' },
    { h: '1N2, plus ou moins de buts, les deux équipes marquent, double chance', p: 'Le 1N2 est le résultat à la fin du match : 1 victoire à domicile, N match nul, 2 victoire à l’extérieur. Plus de 2,5 buts gagne si le match compte au moins trois buts, moins de 2,5 buts s’il en compte deux ou moins. Les deux équipes marquent (BTTS) gagne si chaque équipe marque au moins une fois. La double chance couvre deux résultats sur trois : 1N, N2 ou 12.' },
    { h: 'Pronostics par championnat et par jour', p: 'Chaque compétition et chaque jour a sa page : pronostics d’aujourd’hui et de demain, Ligue 1, Ligue des champions, Ligue Europa, ou le combiné du week-end.' },
    { h: 'Un pronostic n’est pas un gain garanti', p: 'Aucun site ne peut garantir un gain. Un pronostic désigne un résultat probable, pas certain. Ne jouez que ce que vous pouvez vous permettre de perdre et arrêtez si le jeu cesse d’être un plaisir.' },
  ],
  accaBlocks: [
    { h: 'Comment fonctionne un combiné', p: 'Un combiné réunit plusieurs sélections en un seul pari. Les cotes se multiplient, donc le gain grandit vite, mais tous les matchs doivent être gagnants : une seule erreur et le pari est perdu. Trois matchs à la cote de 1,50 rapportent 3,38 au total, mais si chacun a deux chances sur trois de réussir, les trois ensemble ne gagnent qu’environ 30 % du temps.' },
    { h: 'Comment nous choisissons les combinés', p: 'Un combiné n’utilise que des pronostics notés à 60 % ou plus, à des cotes de 1,40 ou plus, avec un seul pari par match et tous du même type, par exemple plus de 1,5 but ou les deux équipes marquent. Les combinés sont bâtis à partir des pronostics du modèle selon ces règles, et notre rédaction peut les modifier ou les retirer. Les cotes sont les meilleures disponibles au moment de la publication et elles bougent : vérifiez-les avant de jouer.' },
    { h: 'Moins de risque', p: 'Les combinés courts gagnent beaucoup plus souvent que les longs, et les paris simples plus souvent encore. Aucun pronostic n’est garanti : ne jouez que ce que vous pouvez perdre. Réservé aux personnes majeures.' },
  ],
  faq: [
    { q: 'Les pronostics de Premier Predictz sont-ils gratuits ?', a: 'Oui. Les pronostics du jour, la forme des équipes, les confrontations directes et les classements sont gratuits. Premier Predictz Pro est un abonnement facultatif avec des outils en plus.' },
    { q: 'Comment sont calculés les pronostics foot ?', a: 'Un modèle statistique mesure les buts marqués et encaissés par chaque équipe dans son championnat, donne plus de poids aux matchs récents et ajoute l’avantage du terrain. Avec un modèle de Poisson et la correction de Dixon-Coles, il en déduit la probabilité de chaque score exact puis de chaque marché.' },
    { q: 'Quel est le pronostic foot le plus sûr ?', a: 'Aucun pronostic n’est sûr. Les paris les plus probables, comme plus de 1,5 but ou la double chance, gagnent plus souvent mais rapportent moins. L’indice de confiance affiché est la probabilité que le modèle attribue au résultat.' },
    { q: 'Que signifie « les deux équipes marquent » ?', a: 'Les deux équipes marquent (BTTS) gagne si chaque équipe inscrit au moins un but, quel que soit le résultat : 1-1, 2-1 et 3-2 gagnent, 1-0 et 0-0 perdent.' },
    { q: 'Que signifient plus et moins de buts ?', a: 'Plus de 2,5 buts gagne si le match compte trois buts ou plus, moins de 2,5 buts s’il en compte deux ou moins. Le 0,5 évite le remboursement : chaque pari gagne ou perd.' },
  ],
  treble: {
    title: 'Combinés du Week-end', titleWithDoubles: 'Doubles et Triples du Week-end', satSun: 'Sam et Dim',
    days: { Saturday: 'Samedi', Sunday: 'Dimanche' }, kickOff: 'Coup d’envoi {date} à {time}', multiple: 'Triple', double: 'Double', headline: '{kind} : {market}',
    chanceBoth: 'Probabilité que les deux gagnent : {pct} %. ', chanceAll: 'Probabilité que les trois gagnent : {pct} %. ',
    lossDouble: 'Un double est perdu si un match est perdu. Les cotes sont les meilleures disponibles et elles bougent ; réservé aux personnes majeures, jouez avec modération.',
    lossTreble: 'Un triple est perdu si un match est perdu. Les cotes sont les meilleures disponibles et elles bougent ; réservé aux personnes majeures, jouez avec modération.',
    families: { 'BTTS': 'Les deux marquent', 'BTTS No': 'Une équipe ne marque pas', 'Over 1.5 Goals': 'Plus de 1,5 but', 'Over 2.5 Goals': 'Plus de 2,5 buts', 'Over 3.5 Goals': 'Plus de 3,5 buts', 'Under 2.5 Goals': 'Moins de 2,5 buts', 'Under 3.5 Goals': 'Moins de 3,5 buts', 'Double Chance': 'Double chance', 'Win': 'Victoire', 'Mixed': 'Mixte' },
    markets, confidence: 'confiance {n} %', locale: 'fr-FR',
  },
};
