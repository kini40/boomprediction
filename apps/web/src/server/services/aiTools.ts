import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { query, queryOne } from '../db';
import { fb, footballApiEnabled, requestsRemaining } from '../lib/footballApi';
import { MARKETS, MARKET_LABELS, type Market } from '../lib/markets';
import { getHeadToHead, getInsights, getTeamForm } from './insights';
import { buildAccumulator, MAX_LEGS, type Accumulator, type When } from './accumulatorBuilder';
import { accuracySnapshot, listMatches, type MatchDTO } from './matches';

/**
 * The assistant's research tools. Each one reads Premier Predictz' own data first (matches, the model's tips, tables, cached form),
 * and a few ask the football data provider for live detail (squad, injuries, season statistics, transfers). Results are
 * compact JSON: the assistant must quote them, never invent anything they do not contain.
 */

export interface PickCard { matchId: string; title: string; subtitle: string; label: string; confidence: number }
/** The accumulator the assistant last built for this answer, shown to the user as a slip they can send to their own. */
export interface SlipCard extends Accumulator { window: When }
export interface ToolContext { cards: Map<string, PickCard>; slip?: SlipCard }

// ---------------------------------------------------------------- helpers

/** Provider calls stop when this many requests are left today, so research can never starve the data sync. */
const LIVE_RESERVE = 400;
const liveOk = () => footballApiEnabled() && (requestsRemaining() ?? Infinity) >= LIVE_RESERVE;
const NO_LIVE = { available: false, note: 'Live provider data is not available right now (not configured, or today’s request budget is reserved for the sync).' };

const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 400) cache.delete(cache.keys().next().value!);
  return value;
}
const HOUR = 3_600_000;

const currentSeason = () => { const d = new Date(); return d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; };
const day = (iso: string) => iso.slice(0, 10);

interface TeamRef { ext: number; name: string; dbId: number | null; country?: string | null }
type Resolved = { team: TeamRef } | { result: object };

/** Finds one team by name: our own teams first (best known first), then the provider's search for any other club. */
async function resolveTeam(input: string): Promise<Resolved> {
  const q = input.trim();
  // Youth, women's and reserve sides only rank level with first teams when the question names one.
  const firstTeam = / (w|women|u[0-9]{2}|ii|b)$/i.test(q) ? 0 : 1;
  const rows = await query<{ id: number; ext_id: number; name: string; rank: number; minor: number; games: number }>(
    `SELECT t.id, t.ext_id, t.name,
            CASE WHEN lower(t.name) = lower(?1) THEN 0 WHEN instr(lower(t.name), lower(?1)) = 1 OR lower(coalesce(t.short_name, '')) = lower(?1) THEN 1 ELSE 2 END AS rank,
            (?2 AND (t.name GLOB '* W' OR t.name GLOB '* U[0-9][0-9]' OR t.name GLOB '* II' OR t.name GLOB '* B')) AS minor,
            (SELECT count(*) FROM matches m WHERE m.home_team_id = t.id OR m.away_team_id = t.id) AS games
       FROM teams t
      WHERE t.sport = 'football' AND t.ext_id IS NOT NULL AND (instr(lower(t.name), lower(?1)) > 0 OR lower(coalesce(t.short_name, '')) = lower(?1))
      ORDER BY rank, minor, games DESC, length(t.name) LIMIT 6`, [q, firstTeam]);
  if (rows.length) {
    const best = rows[0];
    const rivals = rows.filter((r) => r.rank === best.rank && r.minor === best.minor);
    if (best.rank > 0 && rivals.length > 1) {
      return { result: { ambiguous: true, note: 'Several teams match. Ask the user which one, or retry with the exact name.', candidates: rivals.map((r) => r.name) } };
    }
    return { team: { ext: best.ext_id, name: best.name, dbId: best.id } };
  }
  if (liveOk() && /^[\p{L}\p{N} .'-]{3,}$/u.test(q)) {
    const found = await cached(`search:${q.toLowerCase()}`, 24 * HOUR, () => fb('/teams', { search: q.replace(/[^\p{L}\p{N} ]/gu, ' ').trim() }));
    const list = found.slice(0, 5).map((f: any) => ({ ext: f.team.id as number, name: f.team.name as string, country: f.team.country as string | null }));
    if (list.length === 1) return { team: { ext: list[0].ext, name: list[0].name, dbId: null, country: list[0].country } };
    if (list.length > 1) {
      const exact = list.filter((l) => l.name.toLowerCase() === q.toLowerCase());
      if (exact.length === 1) return { team: { ext: exact[0].ext, name: exact[0].name, dbId: null, country: exact[0].country } };
      return { result: { ambiguous: true, note: 'Several teams match. Ask the user which one.', candidates: list.map((l) => `${l.name} (${l.country ?? '?'})`) } };
    }
  }
  return { result: { found: false, note: `No team called "${q}" was found.` } };
}

const teamIn = z.object({ team: z.string().trim().min(2).max(60) });
const withTeam = (fn: (t: TeamRef, ctx: ToolContext) => Promise<unknown>) => async (raw: unknown, ctx: ToolContext) => {
  const r = await resolveTeam(teamIn.parse(raw).team);
  return 'team' in r ? fn(r.team, ctx) : r.result;
};

const matchLine = (m: MatchDTO) => ({
  matchId: m.id, league: m.league.name, kickoff: m.kickoffAt, status: m.status,
  match: `${m.home.name} vs ${m.away.name}`,
  score: m.homeScore != null ? `${m.homeScore}-${m.awayScore}` : undefined,
  tip: m.tip ? {
    label: m.tip.label, confidence: m.tip.confidence, outcome: m.status === 'ended' ? m.tip.outcome : undefined,
    bestPrice: m.tip.odds?.price, bookmaker: m.tip.odds?.bookmaker, bookmakersImpliedPct: m.tip.odds ? Math.round(m.tip.odds.implied) : undefined,
    modelEdgePts: m.tip.odds ? Math.round(m.tip.odds.edge) : undefined,
  } : null,
});

function addCard(ctx: ToolContext, m: MatchDTO) {
  if (!m.tip || m.status === 'ended' || ctx.cards.size >= 3 || ctx.cards.has(m.id)) return;
  ctx.cards.set(m.id, { matchId: m.id, title: m.home.name, subtitle: `vs. ${m.away.name} · ${m.league.name}`, label: m.tip.label, confidence: m.tip.confidence });
}

// ---------------------------------------------------------------- provider detail (cached)

async function profile(ext: number) {
  return cached(`profile:${ext}`, 24 * HOUR, async () => {
    const [info] = await fb('/teams', { id: ext });
    const coaches = await fb('/coachs', { team: ext }).catch(() => [] as any[]);
    const coach = coaches.find((c: any) => c.career?.some((x: any) => x.team?.id === ext && !x.end)) ?? null;
    return {
      name: info?.team?.name, country: info?.team?.country, founded: info?.team?.founded, national: info?.team?.national,
      stadium: info?.venue ? { name: info.venue.name, city: info.venue.city, capacity: info.venue.capacity, surface: info.venue.surface } : null,
      coach: coach ? { name: coach.name, nationality: coach.nationality, age: coach.age } : null,
    };
  });
}

/** The league (provider id + season) a team mostly plays in: the one with most of its matches here, else the provider's current one. */
async function teamLeague(t: TeamRef): Promise<{ league: number; season: number; name: string } | null> {
  if (t.dbId) {
    const r = await queryOne<{ ext_id: number; season: number; name: string }>(
      `SELECT l.ext_id, l.season, l.name FROM matches m JOIN leagues l ON l.id = m.league_id
        WHERE (m.home_team_id = ?1 OR m.away_team_id = ?1) AND l.ext_id IS NOT NULL AND l.season IS NOT NULL
        GROUP BY l.id ORDER BY count(*) DESC, max(m.kickoff_at) DESC LIMIT 1`, [t.dbId]);
    if (r) return { league: r.ext_id, season: r.season, name: r.name };
  }
  if (!liveOk()) return null;
  const found = await cached(`leagues:${t.ext}`, 24 * HOUR, () => fb('/leagues', { team: t.ext, current: 'true' }));
  const l = found.find((x: any) => x.league?.type === 'League') ?? found[0];
  const season = l?.seasons?.find((s: any) => s.current)?.year ?? currentSeason();
  return l ? { league: l.league.id, season, name: l.league.name } : null;
}

// ---------------------------------------------------------------- tools

type Executor = (input: unknown, ctx: ToolContext) => Promise<unknown>;
const EXECUTORS: Record<string, Executor> = {
  team_overview: withTeam(async (t, ctx) => {
    const [prof, form, standing, upcoming, scorers] = await Promise.all([
      liveOk() ? profile(t.ext).catch(() => null) : Promise.resolve(null),
      getTeamForm(t.ext, t.name),
      t.dbId ? queryOne(
        `SELECT l.name AS league, s.played, s.won, s.drawn, s.lost, s.goals_for, s.goals_against, s.points,
                (SELECT count(*) + 1 FROM standings o WHERE o.league_id = s.league_id
                   AND (o.points, o.goals_for - o.goals_against, o.goals_for) > (s.points, s.goals_for - s.goals_against, s.goals_for)) AS position
           FROM standings s JOIN leagues l ON l.id = s.league_id WHERE s.team_id = ? ORDER BY l.is_top5 DESC LIMIT 1`, [t.dbId]) : Promise.resolve(null),
      t.dbId ? listMatches({ teamId: t.dbId, status: 'upcoming,live', hasTip: true, limit: 5 }) : Promise.resolve({ items: [] as MatchDTO[], total: 0 }),
      t.dbId ? query(`SELECT player_name, goals, assists FROM scorers WHERE team_id = ? ORDER BY goals DESC LIMIT 3`, [t.dbId]) : Promise.resolve([]),
    ]);
    upcoming.items.forEach((m) => addCard(ctx, m));
    return {
      team: t.name,
      profile: prof ?? (liveOk() ? undefined : NO_LIVE),
      leagueTable: standing ? { league: standing.league, position: standing.position, played: standing.played, won: standing.won, drawn: standing.drawn, lost: standing.lost, goalsFor: standing.goals_for, goalsAgainst: standing.goals_against, points: standing.points } : null,
      form: form.complete ? { last5: form.form.last5.join(''), played: form.form.played, wins: form.form.wins, draws: form.form.draws, losses: form.form.losses, goalsForAvg: form.form.goalsForAvg, goalsAgainstAvg: form.form.goalsAgainstAvg, over25InLast: form.form.over25, bttsInLast: form.form.btts, cleanSheets: form.form.cleanSheets, restDays: form.form.restDays } : 'not available yet',
      topScorersInLeague: scorers.map((s: any) => `${s.player_name} (${s.goals} goals, ${s.assists} assists)`),
      upcomingMatches: upcoming.items.map(matchLine),
    };
  }),

  team_form: withTeam(async (t) => {
    const f = await getTeamForm(t.ext, t.name);
    if (!f.complete) return { team: t.name, available: false, note: 'This team’s recent games could not be loaded right now.' };
    return {
      team: t.name,
      summary: { ...f.form, last5: f.form.last5.join('') },
      recentGames: f.recent.map((r) => ({ date: day(r.playedAt), competition: r.league, venue: r.atHome ? 'home' : 'away', opponent: r.atHome ? r.away.name : r.home.name, score: `${r.hg}-${r.ag}`, result: r.result })),
    };
  }),

  team_stats: withTeam(async (t) => {
    if (!liveOk()) return NO_LIVE;
    const lg = await teamLeague(t);
    if (!lg) return { team: t.name, available: false, note: 'Could not work out which league this team plays in.' };
    const raw: any = await cached(`stats:${t.ext}:${lg.league}:${lg.season}`, 6 * HOUR, async () => {
      const r: any = await fb('/teams/statistics', { league: lg.league, season: lg.season, team: t.ext });
      return Array.isArray(r) ? r[0] : r;
    });
    if (!raw?.fixtures) return { team: t.name, available: false, note: 'No season statistics from the provider.' };
    const g = raw.goals;
    return {
      team: t.name, competition: lg.name, season: lg.season, form: raw.form?.slice(-10),
      played: raw.fixtures.played, wins: raw.fixtures.wins, draws: raw.fixtures.draws, losses: raw.fixtures.loses,
      goalsFor: { total: g?.for?.total, perGame: g?.for?.average }, goalsAgainst: { total: g?.against?.total, perGame: g?.against?.average },
      cleanSheets: raw.clean_sheet, failedToScore: raw.failed_to_score,
      biggest: { homeWin: raw.biggest?.wins?.home, awayWin: raw.biggest?.wins?.away, homeLoss: raw.biggest?.loses?.home, awayLoss: raw.biggest?.loses?.away, winStreak: raw.biggest?.streak?.wins },
      penalties: raw.penalty ? { scored: raw.penalty.scored?.total, missed: raw.penalty.missed?.total } : undefined,
    };
  }),

  team_squad: withTeam(async (t) => {
    if (!liveOk()) return NO_LIVE;
    const squad: any = await cached(`squad:${t.ext}`, 12 * HOUR, async () => (await fb('/players/squads', { team: t.ext }))[0]);
    if (!squad?.players?.length) return { team: t.name, available: false, note: 'No squad list from the provider.' };
    const by: Record<string, string[]> = {};
    for (const p of squad.players) (by[p.position ?? 'Other'] ??= []).push(`${p.name}${p.number ? ` #${p.number}` : ''}${p.age ? ` (${p.age})` : ''}`);
    return { team: t.name, squad: by };
  }),

  team_injuries: withTeam(async (t) => {
    if (!liveOk()) return NO_LIVE;
    const rows: any[] = await cached(`inj:${t.ext}`, HOUR, () => fb('/injuries', { team: t.ext, season: currentSeason() }));
    const since = Date.now() - 2 * 86_400_000;
    const now = rows.filter((r) => new Date(r.fixture?.date).getTime() >= since);
    const seen = new Set<number>(), out: object[] = [];
    for (const r of now.sort((a, b) => +new Date(a.fixture.date) - +new Date(b.fixture.date))) {
      if (seen.has(r.player.id)) continue;
      seen.add(r.player.id);
      out.push({ player: r.player.name, status: r.player.type, reason: r.player.reason, forMatchOn: day(r.fixture.date) });
    }
    return { team: t.name, unavailableOrDoubtful: out.slice(0, 25), note: out.length ? 'From the data provider; check the club for late news.' : 'No injuries or suspensions listed for upcoming matches.' };
  }),

  team_transfers: withTeam(async (t) => {
    if (!liveOk()) return NO_LIVE;
    const rows: any[] = await cached(`transfers:${t.ext}`, 12 * HOUR, () => fb('/transfers', { team: t.ext }));
    const cutoff = Date.now() - 365 * 86_400_000, list: object[] = [];
    for (const r of rows) for (const x of r.transfers ?? []) {
      if (new Date(x.date).getTime() < cutoff) continue;
      list.push({ date: x.date, player: r.player?.name, direction: x.teams?.in?.id === t.ext ? 'in' : 'out', from: x.teams?.out?.name, to: x.teams?.in?.name, type: x.type });
    }
    list.sort((a: any, b: any) => (a.date < b.date ? 1 : -1));
    return { team: t.name, transfersLast12Months: list.slice(0, 20) };
  }),

  team_fixtures: withTeam(async (t, ctx) => {
    if (!t.dbId) return { team: t.name, note: 'Premier Predictz does not track this team’s matches.' };
    const [next, last] = await Promise.all([
      listMatches({ teamId: t.dbId, status: 'upcoming,live', order: 'feed', limit: 6 }),
      listMatches({ teamId: t.dbId, status: 'ended', order: 'recent', limit: 5 }),
    ]);
    next.items.forEach((m) => addCard(ctx, m));
    return { team: t.name, upcoming: next.items.map(matchLine), recentWithOurTips: last.items.map(matchLine) };
  }),

  head_to_head: async (raw) => {
    const { team_a, team_b } = z.object({ team_a: z.string().trim().min(2).max(60), team_b: z.string().trim().min(2).max(60) }).parse(raw);
    const [a, b] = await Promise.all([resolveTeam(team_a), resolveTeam(team_b)]);
    if (!('team' in a)) return a.result;
    if (!('team' in b)) return b.result;
    const h = await getHeadToHead(a.team.ext, b.team.ext);
    return {
      teamA: a.team.name, teamB: b.team.name,
      meetings: h.summary.meetings, teamAWins: h.summary.homeWins, draws: h.summary.draws, teamBWins: h.summary.awayWins,
      goalsPerMatch: h.summary.goalsPerMatch, bttsPct: h.summary.bttsPct, over25Pct: h.summary.over25Pct,
      lastMeetings: h.meetings.map((r) => ({ date: day(r.playedAt), competition: r.league, match: `${r.home.name} ${r.hg}-${r.ag} ${r.away.name}` })),
    };
  },

  league_info: async (raw) => {
    const { league } = z.object({ league: z.string().trim().min(2).max(60) }).parse(raw);
    const l = await queryOne<{ id: number; slug: string; name: string; country: string | null }>(
      `SELECT id, slug, name, country FROM leagues WHERE sport = 'football' AND (slug = lower(?1) OR instr(lower(name), lower(?1)) > 0)
        ORDER BY (lower(name) = lower(?1)) DESC, is_top5 DESC, length(name) LIMIT 1`, [league]);
    if (!l) return { found: false, note: `No competition called "${league}" is tracked.` };
    const [table, scorers, fixtures] = await Promise.all([
      query(`SELECT t.name AS club, s.played, s.won, s.drawn, s.lost, s.goals_for, s.goals_against, s.points
               FROM standings s JOIN teams t ON t.id = s.team_id WHERE s.league_id = ?
              ORDER BY s.points DESC, (s.goals_for - s.goals_against) DESC, s.goals_for DESC, t.name LIMIT 20`, [l.id]),
      query(`SELECT sc.player_name, t.name AS club, sc.goals, sc.assists FROM scorers sc JOIN teams t ON t.id = sc.team_id
              WHERE sc.league_id = ? ORDER BY sc.goals DESC, sc.assists DESC LIMIT 10`, [l.id]),
      listMatches({ leagueSlug: l.slug, status: 'upcoming,live', hasTip: true, order: 'feed', limit: 6 }),
    ]);
    return {
      league: l.name, country: l.country,
      table: table.length ? table.map((r: any, i: number) => `${i + 1}. ${r.club} P${r.played} W${r.won} D${r.drawn} L${r.lost} GD${r.goals_for - r.goals_against} Pts${r.points}`) : 'no table stored for this competition',
      topScorers: scorers.map((r: any, i: number) => `${i + 1}. ${r.player_name} (${r.club}) ${r.goals} goals, ${r.assists} assists`),
      nextMatches: fixtures.items.map(matchLine),
    };
  },

  match_prediction: async (raw, ctx) => {
    const { home, away, match_id } = z.object({
      home: z.string().trim().min(2).max(60).optional(), away: z.string().trim().min(2).max(60).optional(), match_id: z.string().uuid().optional(),
    }).parse(raw);
    let m: MatchDTO | undefined;
    if (match_id) m = (await listMatches({ ids: [match_id], limit: 1 })).items[0];
    else if (home) {
      const h = await resolveTeam(home);
      if (!('team' in h)) return h.result;
      let opp: number | null = null;
      if (away) {
        const a = await resolveTeam(away);
        if (!('team' in a)) return a.result;
        opp = a.team.dbId;
      }
      if (!h.team.dbId) return { note: 'Premier Predictz does not track this team’s matches.' };
      const next = await listMatches({ teamId: h.team.dbId, status: 'upcoming,live', order: 'feed', limit: 20 });
      m = next.items.find((x) => !opp || x.home.id === opp || x.away.id === opp);
    }
    if (!m) return { found: false, note: 'No upcoming match found for that. Try the team name on its own to see its next fixtures.' };
    addCard(ctx, m);
    const ins = await getInsights(m.id).catch(() => null);
    return {
      ...matchLine(m),
      markets: m.markets.map((x) => ({ market: x.label, confidence: x.confidence, selectedTip: x.selected, bestPrice: x.odds?.price, bookmaker: x.odds?.bookmaker, bookmakersImpliedPct: x.odds ? Math.round(x.odds.implied) : undefined, modelEdgePts: x.odds ? Math.round(x.odds.edge) : undefined })),
      preview: ins?.preview ?? undefined,
      headToHead: ins?.h2h ? { meetings: ins.h2h.summary.meetings, homeWins: ins.h2h.summary.homeWins, draws: ins.h2h.summary.draws, awayWins: ins.h2h.summary.awayWins } : undefined,
    };
  },

  best_picks: async (raw, ctx) => {
    const a = z.object({
      market: z.string().trim().max(40).optional(), min_confidence: z.number().int().min(1).max(99).optional(),
      league: z.string().trim().max(60).optional(), limit: z.number().int().min(1).max(10).optional(),
    }).parse(raw);
    const wanted = a.market ? MARKETS.find((k) => k === a.market || MARKET_LABELS[k].toLowerCase().includes(a.market!.toLowerCase().replace(/[_-]/g, ' '))) as Market | undefined : undefined;
    if (a.market && !wanted) return { note: `Unknown market "${a.market}". Markets: ${MARKETS.map((k) => MARKET_LABELS[k]).join(', ')}.` };
    let slug: string | undefined;
    if (a.league) {
      slug = (await queryOne<{ slug: string }>('SELECT slug FROM leagues WHERE slug = lower(?1) OR instr(lower(name), lower(?1)) > 0 ORDER BY is_top5 DESC, length(name) LIMIT 1', [a.league]))?.slug;
      if (!slug) return { found: false, note: `No competition called "${a.league}" is tracked.` };
    }
    const pool = (await listMatches({ status: 'upcoming,live', hasTip: true, order: 'picks', leagueSlug: slug, limit: 300 })).items;
    const rows = pool.map((m) => {
      const mk = wanted ? m.markets.find((x) => x.market === wanted) : m.markets.find((x) => x.selected);
      return mk ? { m, mk } : null;
    }).filter((r): r is { m: MatchDTO; mk: MatchDTO['markets'][number] } => !!r && r.mk.confidence >= (a.min_confidence ?? 1));
    // With no market the list keeps the app's own pick ranking (strongest edge over the market's usual frequency first);
    // for a chosen market, plain confidence is the natural order.
    if (wanted) rows.sort((x, y) => y.mk.confidence - x.mk.confidence);
    rows.splice(a.limit ?? 5);
    rows.forEach((r) => addCard(ctx, r.m));
    return {
      market: wanted ? MARKET_LABELS[wanted] : 'each match’s selected tip',
      picks: rows.map((r) => ({ ...matchLine(r.m), market: r.mk.label, confidence: r.mk.confidence, bestPrice: r.mk.odds?.price, modelEdgePts: r.mk.odds ? Math.round(r.mk.odds.edge) : undefined })),
    };
  },

  track_record: async () => accuracySnapshot(),

  build_accumulator: async (raw, ctx) => {
    const a = z.object({
      target_odds: z.number().min(1.5).max(500).optional(),
      legs: z.number().int().min(1).max(MAX_LEGS).optional(),
      max_legs: z.number().int().min(1).max(MAX_LEGS).optional(),
      when: z.enum(['today', 'tomorrow', 'weekend', 'next_3_days', 'next_7_days']).optional(),
      league: z.string().trim().max(60).optional(),
      market: z.string().trim().max(40).optional(),
      min_confidence: z.number().int().min(50).max(95).optional(),
      exclude_match_ids: z.array(z.string().max(60)).max(40).optional(),
    }).parse(raw);
    if (!a.target_odds && !a.legs) return { built: false, note: 'Say either the combined odds to reach (target_odds) or how many selections (legs).' };
    const market = a.market ? MARKETS.find((k) => k === a.market || MARKET_LABELS[k].toLowerCase().includes(a.market!.toLowerCase().replace(/[_-]/g, ' '))) : undefined;
    if (a.market && !market) return { built: false, note: `Unknown market "${a.market}". Markets: ${MARKETS.map((k) => MARKET_LABELS[k]).join(', ')}.` };
    let leagueSlug: string | undefined;
    if (a.league) {
      leagueSlug = (await queryOne<{ slug: string }>('SELECT slug FROM leagues WHERE slug = lower(?1) OR instr(lower(name), lower(?1)) > 0 ORDER BY is_top5 DESC, length(name) LIMIT 1', [a.league]))?.slug;
      if (!leagueSlug) return { built: false, note: `No competition called "${a.league}" is tracked.` };
    }
    const r = await buildAccumulator({
      targetOdds: a.target_odds, legs: a.legs, maxLegs: a.max_legs, when: a.when, leagueSlug, market,
      minConfidence: a.min_confidence, excludeMatchIds: a.exclude_match_ids,
    });
    if (!r.accumulator) {
      return { built: false, window: r.window, matchesWithTips: r.considered,
        note: 'No set of priced picks fits that. Offer the user a wider window (tomorrow, the weekend, the next 7 days), lower odds, or fewer selections.' };
    }
    const acc = r.accumulator;
    ctx.slip = { ...acc, window: r.window };
    return {
      built: true, reachedTarget: acc.reached, targetOdds: acc.target ?? undefined, window: r.window, matchesWithTips: r.considered,
      combinedOdds: acc.odds, modelChancePct: acc.chance, bookmakersChancePct: acc.bookmakersChance,
      selections: acc.legs.map((l) => ({
        matchId: l.matchId, match: `${l.home} vs ${l.away}`, league: l.league, kickoff: l.kickoffAt, pick: l.label,
        modelConfidencePct: l.confidence, bestPrice: l.price, bookmaker: l.bookmaker, bookmakersChancePct: l.bookmakersPct,
        notes: r.notes.find((n) => n.matchId === l.matchId),
      })),
      note: acc.reached ? undefined : `These picks cannot reach the target; ${acc.odds} is the highest combined price available. Say so plainly.`,
    };
  },
};

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  { name: 'build_accumulator', description: 'Builds an accumulator for the user from Premier Predictz\' priced picks: one selection per match, chosen for the best chance that all of them come in. Use it whenever the user asks you to pick, build or give them an accumulator, "N odds" (combined odds to reach, target_odds) or N games (legs). The tool chooses the games and works out the combined price; you then research them (injuries, form, news) and explain each one. Call it again with exclude_match_ids to swap a game your research found a problem with. Leave `when` out unless the user named a day.',
    input_schema: { type: 'object', properties: {
      target_odds: { type: 'number', description: 'Combined odds to reach, e.g. 5 for "give me 5 odds".' },
      legs: { type: 'integer', description: 'An exact number of selections, e.g. 4 for "pick 4 games". With target_odds too, fixes how many legs reach it.' },
      max_legs: { type: 'integer', description: 'Most selections allowed when only target_odds is given (default 8).' },
      when: { type: 'string', enum: ['today', 'tomorrow', 'weekend', 'next_3_days', 'next_7_days'], description: 'Only when the user named a day or period.' },
      league: { type: 'string', description: 'Keep to one competition, e.g. "Premier League".' },
      market: { type: 'string', description: 'Keep to one market, e.g. "over 2.5 goals", "both teams to score", "double chance".' },
      min_confidence: { type: 'integer', description: 'Lowest model confidence per selection (default 55).' },
      exclude_match_ids: { type: 'array', items: { type: 'string' }, description: 'matchId values to leave out, to swap a game.' },
    } } },
  { name: 'team_overview', description: 'Start here for any question about a team. Returns profile (country, founded, stadium, coach), league table position, recent form, top scorers and upcoming matches with Premier Predictz tips. Use the full team name.',
    input_schema: { type: 'object', properties: { team: { type: 'string', description: 'Team name, e.g. "Arsenal"' } }, required: ['team'] } },
  { name: 'team_form', description: 'A team’s last 10 games in detail (opponent, score, venue, competition) with goals, clean sheets, over 2.5 and BTTS counts.',
    input_schema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] } },
  { name: 'team_stats', description: 'Season statistics from the data provider: record, goals for and against per game, clean sheets, failed to score, biggest wins and losses, penalties.',
    input_schema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] } },
  { name: 'team_squad', description: 'The squad by position (goalkeepers, defenders, midfielders, attackers) with shirt numbers and ages.',
    input_schema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] } },
  { name: 'team_injuries', description: 'Players currently injured, suspended or doubtful for upcoming matches (from the data provider).',
    input_schema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] } },
  { name: 'team_transfers', description: 'Transfers in and out of the club over the last 12 months.',
    input_schema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] } },
  { name: 'team_fixtures', description: 'A team’s next matches and last results, with Premier Predictz’ tips and how they turned out.',
    input_schema: { type: 'object', properties: { team: { type: 'string' } }, required: ['team'] } },
  { name: 'head_to_head', description: 'The last meetings between two teams: wins, draws, goals per match, BTTS and over 2.5 rates.',
    input_schema: { type: 'object', properties: { team_a: { type: 'string' }, team_b: { type: 'string' } }, required: ['team_a', 'team_b'] } },
  { name: 'league_info', description: 'A competition’s table, top scorers and next matches with tips (for example "Premier League", "La Liga", "Champions League").',
    input_schema: { type: 'object', properties: { league: { type: 'string' } }, required: ['league'] } },
  { name: 'match_prediction', description: 'Premier Predictz’ full prediction for an upcoming or live match: the confidence for every market, bookmaker prices and edge, head-to-head and a preview. Give a team, or both teams, or a match id.',
    input_schema: { type: 'object', properties: { home: { type: 'string' }, away: { type: 'string' }, match_id: { type: 'string' } } } },
  { name: 'best_picks', description: 'The strongest upcoming picks, optionally for one market (for example "over 2.5 goals", "both teams to score", "double chance") or one league, with a minimum confidence.',
    input_schema: { type: 'object', properties: { market: { type: 'string' }, league: { type: 'string' }, min_confidence: { type: 'integer' }, limit: { type: 'integer' } } } },
  { name: 'track_record', description: 'Premier Predictz’ published accuracy: hit rate over the last 30 days, settled picks and picks waiting for results.',
    input_schema: { type: 'object', properties: {} } },
];

const MAX_RESULT_CHARS = 7000;

/** Runs one tool. Never throws: a failure becomes an error result the assistant can explain. */
export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<{ content: string; isError: boolean }> {
  const exec = EXECUTORS[name];
  if (!exec) return { content: JSON.stringify({ error: `Unknown tool ${name}` }), isError: true };
  try {
    let text = JSON.stringify(await exec(input ?? {}, ctx));
    if (text.length > MAX_RESULT_CHARS) text = text.slice(0, MAX_RESULT_CHARS) + '…(truncated)';
    return { content: text, isError: false };
  } catch (e) {
    const msg = e instanceof z.ZodError ? `Invalid input: ${e.issues.map((i) => i.message).join('; ')}` : (e as Error).message;
    console.error(`[ai] tool ${name} failed: ${msg}`);
    return { content: JSON.stringify({ error: msg }), isError: true };
  }
}
