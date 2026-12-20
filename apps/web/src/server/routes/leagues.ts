import { z } from 'zod';
import { list, query, queryOne } from '../db';
import type { Router } from '../http';
import { notFound } from '../lib/errors';
import { COMPETITIONS } from '../services/footballSync';

const params = z.object({ slug: z.string().min(1).max(60) });

async function leagueBySlug(slug: string) {
  const l = await queryOne<{ id: number; slug: string; name: string }>(
    'SELECT id, slug, name FROM leagues WHERE slug = ?', [slug]);
  if (!l) throw notFound('League not found');
  return l;
}

export default function leagueRoutes(r: Router) {
  r.get('/leagues', async () => ({
    items: (await query(
      `SELECT slug, name, sport, country, logo_url AS "logoUrl", flag_url AS "flagUrl", is_top5 AS "isTop5"
       FROM leagues WHERE is_top5 = 1 OR slug IN (SELECT value FROM json_each(?)) ORDER BY sort_order, name`,
      [list(COMPETITIONS.map((c) => c.slug))])).map((l) => ({ ...l, isTop5: !!l.isTop5 })),
  }));

  // Football clubs by name, for team pickers.
  r.get('/teams', async ({ query: input }) => {
    const { q } = z.object({ q: z.string().trim().min(2).max(60) }).parse(input);
    return {
      items: await query(
        `SELECT t.id, t.name, t.logo_url AS "logoUrl", l.name AS league
           FROM teams t LEFT JOIN leagues l ON l.id = t.league_id
          WHERE t.sport = 'football' AND t.ext_id IS NOT NULL AND instr(lower(t.name), lower(?1)) > 0
          ORDER BY (instr(lower(t.name), lower(?1)) > 1), l.is_top5 DESC, t.name LIMIT 12`, [q]),
    };
  });

  r.get('/leagues/:slug/standings', async (ctx) => {
    const league = await leagueBySlug(params.parse(ctx.params).slug);
    const rows = await query(
      `SELECT t.name AS club, t.short_name, t.logo_url, s.played, s.won, s.drawn, s.lost,
              s.goals_for, s.goals_against, (s.goals_for - s.goals_against) AS goal_diff, s.points
       FROM standings s JOIN teams t ON t.id = s.team_id
       WHERE s.league_id = ?
       ORDER BY s.points DESC, (s.goals_for - s.goals_against) DESC, s.goals_for DESC, t.name`,
      [league.id]);
    return {
      league,
      items: rows.map((r, i) => ({
        position: i + 1, club: r.club, shortName: r.short_name, logoUrl: r.logo_url, played: r.played, won: r.won,
        drawn: r.drawn, lost: r.lost, goalsFor: r.goals_for, goalsAgainst: r.goals_against,
        goalDiff: r.goal_diff, points: r.points,
      })),
    };
  });

  r.get('/leagues/:slug/scorers', async (ctx) => {
    const league = await leagueBySlug(params.parse(ctx.params).slug);
    const rows = await query(
      `SELECT sc.player_name, t.name AS club, t.logo_url AS club_logo, sc.photo_url, sc.goals, sc.assists
       FROM scorers sc JOIN teams t ON t.id = sc.team_id
       WHERE sc.league_id = ? ORDER BY sc.goals DESC, sc.assists DESC, sc.player_name`,
      [league.id]);
    return {
      league,
      items: rows.map((r, i) => ({
        position: i + 1, player: r.player_name, club: r.club, clubLogoUrl: r.club_logo, photoUrl: r.photo_url, goals: r.goals, assists: r.assists,
      })),
    };
  });
}
