import type { Dict } from './types';

const markets: Record<string, string> = {
  home_win: 'Victoria local (1)', away_win: 'Victoria visitante (2)', draw: 'Empate (X)',
  home_or_draw: 'Local o empate (1X)', away_or_draw: 'Visitante o empate (X2)', home_or_away: 'Local o visitante (12)',
  over_1_5: 'Más de 1,5 goles', over_2_5: 'Más de 2,5 goles', over_3_5: 'Más de 3,5 goles', under_2_5: 'Menos de 2,5 goles', under_3_5: 'Menos de 3,5 goles',
  btts_yes: 'Ambos equipos marcan', btts_no: 'No marcan ambos equipos',
  home_over_0_5: 'Local: más de 0,5 goles', home_over_1_5: 'Local: más de 1,5 goles', away_over_0_5: 'Visitante: más de 0,5 goles', away_over_1_5: 'Visitante: más de 1,5 goles',
  ht_over_0_5: '1.ª parte: más de 0,5 goles', ht_over_1_5: '1.ª parte: más de 1,5 goles',
  corners_over_7_5: 'Más de 7,5 córners', corners_over_8_5: 'Más de 8,5 córners', corners_over_9_5: 'Más de 9,5 córners', corners_over_10_5: 'Más de 10,5 córners', corners_over_11_5: 'Más de 11,5 córners',
  ht_corners_over_3_5: '1.ª parte: más de 3,5 córners', ht_corners_over_4_5: '1.ª parte: más de 4,5 córners', ht_corners_over_5_5: '1.ª parte: más de 5,5 córners',
};

export const es: Dict = {
  lang: 'es', htmlLang: 'es', hreflang: 'es', locale: 'es-ES', tz: 'Europe/Madrid', langName: 'Español',
  leagueSlug: 'laliga', leagueName: 'LaLiga', cups: { ucl: 'Champions League', uel: 'Europa League' },
  ui: {
    login: 'Iniciar sesión', register: 'Registrarse', confidence: 'confianza {n} %', more: 'Más pronósticos de fútbol', faq: 'Preguntas frecuentes',
    tzNote: 'Horario peninsular español.',
    empty: 'Los pronósticos de esta página se están preparando. Vuelve a mirar en unos minutos.',
    emptyLeague: 'No hay partidos de {league} con pronóstico en los próximos siete días, algo normal durante un parón del calendario. Los pronósticos aparecen en cuanto se programan los partidos.',
    strongest: 'Los pronósticos más sólidos de los próximos días', weekMatches: 'Pronósticos de la semana', table: 'Clasificación',
    tableHead: ['#', 'Equipo', 'PJ', 'G', 'E', 'P', 'DG', 'Pts'],
    howTo: { h: 'Cómo usar estos pronósticos', p: 'Una confianza más alta significa que el modelo considera ese resultado más probable, no que sea seguro: un pronóstico del 75 % falla igualmente una de cada cuatro veces. Abre el partido para ver la forma, los enfrentamientos directos y los últimos resultados de ambos equipos, prefiere las apuestas simples a las combinadas largas y no apuestes nunca más de lo que puedas permitirte perder.' },
    cardsNote: 'Las combinadas del fin de semana aparecen unos tres días antes del partido, cuando las casas de apuestas publican sus cuotas. Si arriba no se ve ninguna, es que todavía no hay ninguna que cumpla las condiciones: preferimos no mostrar nada antes que rellenar una combinada con pronósticos débiles.',
    tagline: 'Pronósticos de fútbol estadísticos, análisis de partidos y un historial público de resultados, calculados con un modelo de goles de Poisson con corrección de Dixon-Coles.',
    responsible: 'Jugar puede crear adicción. Solo para mayores de 18 años. Ningún pronóstico es una certeza.',
    allPages: 'Todos los pronósticos', languages: 'Idiomas', legal: 'Información legal', legalNote: '(en inglés)',
    trackRecord: 'Historial de pronósticos (en inglés)', english: 'English', openMatch: 'Página del partido (en inglés)',
  },
  markets,
  pages: {
    hub: {
      slug: '', h1: 'Pronósticos de Fútbol para Hoy y Mañana',
      titles: ['Pronósticos de Fútbol Gratis con Estadísticas', 'Pronósticos de Fútbol Gratis'],
      description: 'Pronósticos de fútbol gratis para hoy y mañana: LaLiga, Premier League, Champions League y más, con índice de confianza e historial público de resultados.',
      intro: [
        'Premier Predictz publica cada día pronósticos de fútbol gratuitos para ligas y copas de todo el mundo. Cada pronóstico indica el mercado que el modelo considera más probable en el partido, como el resultado 1X2, más o menos goles, ambos equipos marcan o la doble oportunidad, con un índice de confianza.',
        'No prometemos ganancias: ningún pronóstico es una certeza. Enseñamos cómo trabaja el modelo y, en el historial público, también sus fallos.',
      ],
    },
    today: {
      slug: 'pronosticos-futbol-hoy', h1: 'Pronósticos de Fútbol Hoy',
      titles: ['Pronósticos de Fútbol Hoy: Todos los Partidos', 'Pronósticos de Fútbol Hoy'],
      description: 'Pronósticos de fútbol hoy gratis: los partidos del día ordenados por confianza, con resultado, goles y ambos marcan, calculados por un modelo estadístico.',
      intro: ['Los pronósticos de fútbol de hoy, del más sólido al más débil. Para cada partido el modelo indica el mercado más probable, como el resultado, más o menos goles, ambos equipos marcan o la doble oportunidad, y lo seguro que está de esa elección.'],
    },
    tomorrow: {
      slug: 'pronosticos-futbol-manana', h1: 'Pronósticos de Fútbol Mañana',
      titles: ['Pronósticos de Fútbol Mañana: Todos los Partidos', 'Pronósticos de Fútbol Mañana'],
      description: 'Pronósticos de fútbol mañana gratis: los partidos de mañana ordenados por confianza, con resultado, goles y ambos marcan, calculados por un modelo estadístico.',
      intro: ['Los pronósticos de fútbol de mañana, del más sólido al más débil, para que puedas prepararte con calma. Se actualizan cuando llegan nuevos resultados y alineaciones.'],
    },
    acca: {
      slug: 'combinadas-futbol', h1: 'Combinadas de Fútbol: Doble y Triple del Fin de Semana',
      titles: ['Combinadas de Fútbol: Doble y Triple Gratis', 'Combinadas de Fútbol Gratis'],
      description: 'Combinadas de fútbol gratis: dobles y triples del fin de semana con los pronósticos más sólidos del modelo, con la cuota y la probabilidad de que ganen todos.',
      intro: ['Cada fin de semana publicamos una combinada (doble o triple) para el sábado y el domingo, formada con los pronósticos que el modelo valora más. De cada una ves la cuota total, la cuota y la confianza de cada partido y la probabilidad de que ganen todos.'],
    },
    league: {
      slug: 'pronosticos-laliga', h1: 'Pronósticos LaLiga',
      titles: ['Pronósticos LaLiga: Partidos de la Semana', 'Pronósticos LaLiga'],
      description: 'Pronósticos LaLiga gratis: todos los partidos de los próximos siete días con resultado, goles y ambos marcan, además de la clasificación actualizada.',
      intro: ['LaLiga tiene pocos equipos que dominen y muchos partidos cerrados. El modelo valora a cada equipo dentro de la propia LaLiga, así que ves dónde el favorito es claramente superior y dónde el partido está abierto. Estos son los pronósticos de cada partido de la semana.'],
    },
    ucl: {
      slug: 'pronosticos-champions-league', h1: 'Pronósticos Champions League',
      titles: ['Pronósticos Champions League: Partidos y Análisis', 'Pronósticos Champions League'],
      description: 'Pronósticos Champions League gratis: los partidos de los próximos siete días con resultado, goles y ambos marcan y la confianza de cada pronóstico.',
      intro: ['La Champions League reúne a clubes de ligas distintas, lo que hace más difícil leer un partido. Fíjate en la confianza de cada pronóstico y, en la página del partido, en la forma y los enfrentamientos directos de ambos equipos.'],
    },
    uel: {
      slug: 'pronosticos-europa-league', h1: 'Pronósticos Europa League',
      titles: ['Pronósticos Europa League: Partidos y Análisis', 'Pronósticos Europa League'],
      description: 'Pronósticos Europa League gratis: los partidos de los próximos siete días con resultado, goles y ambos marcan y la confianza de cada pronóstico.',
      intro: ['La Europa League mezcla clubes grandes con equipos de ligas más modestas. Usa estos pronósticos junto con la forma reciente y los enfrentamientos directos de cada página de partido.'],
    },
  },
  hubBlocks: [
    { h: 'Cómo se calculan nuestros pronósticos de fútbol', p: 'El modelo es el mismo para todos los partidos. Mide cuántos goles marca y encaja cada equipo en su propia liga, da más peso a los resultados recientes, suma la ventaja de jugar en casa y construye una tabla de resultados exactos con un modelo de Poisson corregido por Dixon-Coles. De esa tabla sale la probabilidad de cada mercado: resultado, más o menos goles y ambos marcan.' },
    { h: '1X2, más o menos goles, ambos marcan y doble oportunidad', p: 'La apuesta 1X2 es el resultado al final del partido: 1 victoria local, X empate, 2 victoria visitante. Más de 2,5 goles gana si hay al menos tres goles, menos de 2,5 si hay dos o menos. Ambos equipos marcan (BTTS) gana si cada equipo marca al menos una vez. La doble oportunidad cubre dos de los tres resultados: 1X, X2 o 12.' },
    { h: 'Pronósticos por liga y por día', p: 'Cada competición y cada día tiene su página: pronósticos de hoy y de mañana, LaLiga, Champions League, Europa League o la combinada del fin de semana.' },
    { h: 'Un pronóstico no es una ganancia garantizada', p: 'Ninguna web puede garantizar una ganancia. Un pronóstico señala un resultado probable, no seguro. Juega solo lo que puedas permitirte perder y para si el juego deja de ser una diversión.' },
  ],
  accaBlocks: [
    { h: 'Cómo funciona una combinada', p: 'Una combinada reúne varias selecciones en una sola apuesta. Las cuotas se multiplican, así que la ganancia crece rápido, pero todos los partidos deben acertar: un solo fallo y la apuesta se pierde. Tres partidos a cuota 1,50 pagan 3,38 en total, pero si cada uno tiene dos posibilidades entre tres, los tres juntos solo aciertan alrededor del 30 % de las veces.' },
    { h: 'Cómo elegimos las combinadas', p: 'Una combinada solo usa pronósticos con una confianza del 60 % o más, a cuotas de 1,40 o más, con una selección por partido y todas del mismo tipo, por ejemplo más de 1,5 goles o ambos equipos marcan. Las combinadas se construyen con los pronósticos del modelo según estas reglas y nuestra redacción puede modificarlas u ocultarlas. Las cuotas son las mejores disponibles en el momento de publicar y cambian: compruébalas antes de apostar.' },
    { h: 'Menos riesgo', p: 'Las combinadas cortas aciertan mucho más a menudo que las largas, y las apuestas simples todavía más. Ningún pronóstico está garantizado: juega solo lo que puedas perder. Solo para mayores de 18 años.' },
  ],
  faq: [
    { q: '¿Son gratis los pronósticos de Premier Predictz?', a: 'Sí. Los pronósticos del día, la forma de los equipos, los enfrentamientos directos y las clasificaciones son gratuitos. Premier Predictz Pro es una suscripción opcional con herramientas adicionales.' },
    { q: '¿Cómo se calculan los pronósticos de fútbol?', a: 'Un modelo estadístico mide los goles marcados y encajados por cada equipo en su liga, da más peso a los partidos recientes y suma la ventaja de jugar en casa. Con un modelo de Poisson y la corrección de Dixon-Coles calcula la probabilidad de cada resultado exacto y, a partir de ahí, de cada mercado.' },
    { q: '¿Cuál es el pronóstico más seguro?', a: 'Ningún pronóstico es seguro. Las apuestas más probables, como más de 1,5 goles o la doble oportunidad, aciertan más a menudo pero pagan menos. La confianza que se muestra es la probabilidad que el modelo asigna al resultado.' },
    { q: '¿Qué significa «ambos equipos marcan»?', a: 'Ambos equipos marcan (BTTS) gana si cada equipo anota al menos un gol, sea cual sea el resultado: 1-1, 2-1 y 3-2 ganan; 1-0 y 0-0 pierden.' },
    { q: '¿Qué significan más y menos goles?', a: 'Más de 2,5 goles gana si hay tres o más goles, menos de 2,5 si hay dos o menos. El 0,5 evita la devolución de la apuesta: cada apuesta gana o pierde.' },
  ],
  treble: {
    title: 'Combinadas del Fin de Semana', titleWithDoubles: 'Dobles y Triples del Fin de Semana', satSun: 'Sáb y Dom',
    days: { Saturday: 'Sábado', Sunday: 'Domingo' }, kickOff: 'Inicio el {date} a las {time}', multiple: 'Triple', double: 'Doble', headline: '{kind}: {market}',
    chanceBoth: 'Probabilidad de que ganen los dos: {pct} %. ', chanceAll: 'Probabilidad de que ganen los tres: {pct} %. ',
    lossDouble: 'Una doble se pierde si se pierde un partido. Las cuotas son las mejores disponibles y cambian; solo mayores de 18 años, juega con responsabilidad.',
    lossTreble: 'Una triple se pierde si se pierde un partido. Las cuotas son las mejores disponibles y cambian; solo mayores de 18 años, juega con responsabilidad.',
    families: { 'BTTS': 'Ambos marcan', 'BTTS No': 'No marcan ambos', 'Over 1.5 Goals': 'Más de 1,5 goles', 'Over 2.5 Goals': 'Más de 2,5 goles', 'Over 3.5 Goals': 'Más de 3,5 goles', 'Under 2.5 Goals': 'Menos de 2,5 goles', 'Under 3.5 Goals': 'Menos de 3,5 goles', 'Double Chance': 'Doble oportunidad', 'Win': 'Victoria', 'Mixed': 'Mixta' },
    markets, confidence: 'confianza {n} %', locale: 'es-ES',
  },
};
