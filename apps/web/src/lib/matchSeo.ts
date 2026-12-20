import { fitTitle, SITE } from './site';
import { matchPath } from './matchPath';
import type { Match } from './types';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const cut = (s: string, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

/**
 * Where the match is played, as a Place with the stadium name and city. Search engines want a location on every event, so when the
 * provider named no ground the page uses the home club's usual one (filled in by the API), and only then the country of the competition.
 */
export function matchLocation(m: Match) {
  const v = m.venue, country = m.league.country ?? undefined;
  const name = v?.name || v?.city || country || m.league.name;
  return {
    '@type': 'Place', name,
    address: { '@type': 'PostalAddress', ...(v?.city ? { addressLocality: v.city } : {}), ...(country ? { addressCountry: country } : {}) },
  };
}

/** Title, description and structured data for one match page. Each is specific to the match, never the home page's. */
export function matchSeo(m: Match) {
  const name = `${m.home.name} vs ${m.away.name}`;
  const date = day(m.kickoffAt);
  const short = date.replace(/ \d{4}$/, '');
  const title = fitTitle(
    `${name} Prediction, H2H & Tips – ${date}`, `${name} Prediction & Tips – ${date}`, `${name} Prediction & Tips – ${short}`,
    `${name} Prediction – ${short}`, `${name} Prediction & Tips`, `${name} Prediction`);
  const tip = m.tip;
  const played = m.status === 'ended' && m.homeScore != null && m.awayScore != null;
  const description = cut(
    played
      ? `${m.home.name} ${m.homeScore}-${m.awayScore} ${m.away.name} (${m.league.name}, ${date}). ${tip ? `Our pre-match tip was ${tip.label}${tip.outcome === 'won' ? ', and it won' : tip.outcome === 'lost' ? ', and it lost' : ''}. ` : ''}See the form, head-to-head and the model’s numbers.`
      : tip
      ? `${name} prediction for ${date} (${m.league.name}): our tip is ${tip.label} at ${tip.confidence}% confidence. Form, head-to-head, expected goals and odds.`
      : `${name} (${m.league.name}, ${date}): form, head-to-head and the model’s chances for the result, goals and both teams to score.`);
  const path = matchPath(m);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'SportsEvent', name, description, sport: 'Football',
    startDate: m.kickoffAt, url: `${SITE.url}${path}`,
    eventStatus: m.clock === 'Postponed' ? 'https://schema.org/EventPostponed' : 'https://schema.org/EventScheduled',
    homeTeam: { '@type': 'SportsTeam', name: m.home.name }, awayTeam: { '@type': 'SportsTeam', name: m.away.name },
    location: matchLocation(m),
  };
  return { title, description, path, name, date, jsonLd };
}
