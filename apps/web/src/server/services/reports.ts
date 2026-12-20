/** Match analyses and team comparisons. Every figure comes from the database; the written part may only repeat them. */
import { query, queryOne } from '../db';
import { notFound } from '../lib/errors';
import type { FormSummary, H2HSummary } from '../lib/insights';
import { getHeadToHead, getInsights, getTeamForm } from './insights';
import { narrate, type TokensUsed } from './llm';
import { getMatchAnalysis } from './matchAnalysis';
import { getMatch } from './matches';

export interface ReportSection { heading: string; kind: 'estimate' | 'record'; lines: string[] }
export interface ReportContent {
  sections: ReportSection[];
  assessment: string;
  assessmentSource: 'claude' | 'rules';
  /** What could not be checked. */
  missing: string[];
}
export interface BuiltReport { kind: 'analysis' | 'comparison'; matchId: string | null; title: string; content: ReportContent; used?: TokensUsed }

/** Below this, a frequency says little. */
const SMALL_SAMPLE = 30;
const pct = (n: number, of: number) => Math.round((n / of) * 100);
const sample = (n: number) => (n < SMALL_SAMPLE ? ` This is a small sample (${n}), so read it loosely.` : '');

function formLines(name: string, f: FormSummary): string[] {
  const split = (s: FormSummary['home'], where: string) =>
    s.played ? `${name} ${where}: ${s.wins} won, ${s.draws} drawn, ${s.losses} lost in ${s.played}; goals ${s.goalsFor}-${s.goalsAgainst}.` : null;
  return [
    `${name}, last ${f.played}: ${f.wins} won, ${f.draws} drawn, ${f.losses} lost; ${f.goalsForAvg} goals scored and ${f.goalsAgainstAvg} conceded a game.`,
    `${name}: over 2.5 goals in ${f.over25} of ${f.played}, both teams scored in ${f.btts}, clean sheet in ${f.cleanSheets}.`,
    split(f.home, 'at home'), split(f.away, 'away'),
  ].filter((l): l is string => !!l);
}

const h2hLines = (home: string, away: string, h: H2HSummary): string[] => [
  `Last ${h.meetings} meetings: ${home} won ${h.homeWins}, ${h.draws} drawn, ${away} won ${h.awayWins}.`,
  `${h.goalsPerMatch} goals a game; both teams scored in ${h.bttsPct}% and over 2.5 goals in ${h.over25Pct}%.`,
];

/** How earlier predictions that looked like this one actually turned out. Backtested predictions are left out. */
export async function similarHistory(matchId: string, market: string | null, confidence: number | null, xg: { home: number; away: number } | null) {
  const lines: string[] = [];
  const live = `m.status = 'ended' AND (m.predicted_at IS NULL OR m.predicted_at <= m.kickoff_at) AND m.id <> ?1`;
  if (market && confidence != null) {
    const r = (await queryOne<{ n: number; won: number }>(
      `SELECT count(*) AS n, count(*) FILTER (WHERE m.tip_outcome = 'won') AS won
         FROM match_predictions p JOIN matches m ON m.id = p.match_id
        WHERE ${live} AND m.tip_outcome <> 'pending' AND p.is_selected = 1 AND p.market = ?2 AND p.confidence BETWEEN ?3 AND ?4`,
      [matchId, market, confidence - 5, confidence + 5]))!;
    lines.push(r.n
      ? `Tips of the same type at ${confidence - 5}-${confidence + 5}% confidence have come in ${r.won} times out of ${r.n} (${pct(r.won, r.n)}%).${sample(r.n)}`
      : 'No settled tips of this type at a similar confidence yet.');
  }
  if (xg) {
    const r = (await queryOne<{ n: number; home: number; draw: number; away: number; over25: number; btts: number }>(
      `SELECT count(*) AS n, count(*) FILTER (WHERE home_score > away_score) AS home, count(*) FILTER (WHERE home_score = away_score) AS draw,
              count(*) FILTER (WHERE home_score < away_score) AS away, count(*) FILTER (WHERE home_score + away_score > 2) AS over25,
              count(*) FILTER (WHERE home_score > 0 AND away_score > 0) AS btts
         FROM matches m WHERE ${live} AND home_score IS NOT NULL AND home_xg BETWEEN ?2 AND ?3 AND away_xg BETWEEN ?4 AND ?5`,
      [matchId, xg.home - 0.25, xg.home + 0.25, xg.away - 0.25, xg.away + 0.25]))!;
    lines.push(r.n
      ? `In ${r.n} finished matches with similar expected goals: home win ${pct(r.home, r.n)}%, draw ${pct(r.draw, r.n)}%, away win ${pct(r.away, r.n)}%, over 2.5 goals ${pct(r.over25, r.n)}%, both scored ${pct(r.btts, r.n)}%.${sample(r.n)}`
      : 'No finished matches with similar expected goals are recorded yet.');
  }
  return lines;
}

export async function matchReport(matchId: string): Promise<BuiltReport> {
  const m = await getMatch(matchId);
  if (!m) throw notFound('Match not found');
  const [analysis, insights] = await Promise.all([getMatchAnalysis(matchId, false), getInsights(matchId)]);
  const sections: ReportSection[] = [];
  const missing: string[] = [];
  const add = (heading: string, kind: ReportSection['kind'], lines: string[]) => { if (lines.length) sections.push({ heading, kind, lines }); };

  const est = m.markets.filter((x) => x.selected || ['home_win', 'draw', 'away_win', 'over_2_5', 'btts_yes'].includes(x.market))
    .map((x) => `${x.label}: ${x.confidence}%${x.selected ? ' (the published tip)' : ''}`);
  if (analysis?.xg) {
    est.push(`Expected goals: ${m.home.name} ${analysis.xg.home.toFixed(2)}, ${m.away.name} ${analysis.xg.away.toFixed(2)}.`);
    est.push(`Likeliest scores: ${analysis.topScores.map((s) => `${s.home}-${s.away} (${s.pct}%)`).join(', ')}.`);
  } else missing.push('Expected goals were not recorded for this prediction.');
  if (!m.markets.length) missing.push('The model has no prediction for this match.');
  add('Model estimates', 'estimate', est);

  const priced = m.markets.filter((x) => x.odds && (x.selected || ['home_win', 'draw', 'away_win'].includes(x.market)));
  add('Bookmakers', 'record', priced.map((x) => `${x.label}: best price ${x.odds!.price.toFixed(2)} (${x.odds!.bookmaker}); bookmakers' chance ${Math.round(x.odds!.implied)}%.`));
  if (!priced.length) missing.push('No bookmaker prices are stored for this match.');

  for (const [team, side] of [[m.home.name, insights?.home], [m.away.name, insights?.away]] as const) {
    if (side?.complete && side.form.played) add(`Recent form: ${team}`, 'record', formLines(team, side.form));
    else missing.push(`No recent results are stored for ${team}.`);
  }
  if (insights?.h2h?.summary.meetings) add('Head to head', 'record', h2hLines(m.home.name, m.away.name, insights.h2h.summary));
  else missing.push('No earlier meetings are stored.');

  const t = analysis?.table;
  add('League table', 'record', t ? ([[m.home.name, t.home], [m.away.name, t.away]] as const)
    .flatMap(([name, p]) => (p ? [`${name}: position ${p.position} of ${t.teams}, ${p.points} points from ${p.played} games.`] : [])) : []);

  const news = analysis?.injuries;
  if (news) add('Team news', 'record', news.items.length
    ? news.items.map((i) => `${i.side === 'home' ? m.home.name : m.away.name}: ${i.player} ${i.kind === 'out' ? 'is out' : 'is doubtful'}${i.reason ? ` (${i.reason})` : ''}.`)
    : ['The data provider lists no absences.']);
  else missing.push('Injuries and suspensions have not been checked for this match.');

  if (m.status === 'ended') add('Result', 'record', [`${m.home.name} ${m.homeScore} ${m.away.name} ${m.awayScore}.${m.tip ? ` The tip ${m.tip.outcome === 'won' ? 'came in' : 'did not come in'}.` : ''}`]);
  add('How similar predictions have done', 'record', await similarHistory(matchId, m.tip?.market ?? null, m.tip?.confidence ?? null, analysis?.xg ?? null));

  const facts = factsText(`${m.home.name} v ${m.away.name}, ${m.league.name}, ${m.status}`, sections, missing);
  const fallback = m.tip
    ? `The model's tip is ${m.tip.label} at ${m.tip.confidence}%, so it expects the tip to fail about ${100 - m.tip.confidence} ${m.tip.confidence === 99 ? 'time' : 'times'} in 100.${analysis?.xg ? ` It expects ${analysis.xg.home.toFixed(2)} goals for ${m.home.name} and ${analysis.xg.away.toFixed(2)} for ${m.away.name}.` : ''}${missing.length ? ' Some information is missing; see below.' : ''}`
    : 'The model has not published a tip for this match.';
  const written = await narrate('Write an assessment of this fixture: what the model expects, what supports it and what argues against it.', facts, fallback);
  return {
    kind: 'analysis', matchId, title: `${m.home.name} v ${m.away.name}`, used: written.used,
    content: { sections, missing, assessment: written.text, assessmentSource: written.source },
  };
}

export async function comparisonReport(firstTeamId: number, secondTeamId: number): Promise<BuiltReport> {
  const teams = await query<{ id: number; name: string; ext_id: number | null }>(
    'SELECT id, name, ext_id FROM teams WHERE id IN (?, ?)', [firstTeamId, secondTeamId]);
  const a = teams.find((t) => t.id === firstTeamId), b = teams.find((t) => t.id === secondTeamId);
  if (!a || !b) throw notFound('Team not found');
  const sections: ReportSection[] = [];
  const missing: string[] = [];

  for (const team of [a, b]) {
    const form = team.ext_id ? await getTeamForm(team.ext_id, team.name) : null;
    if (form?.complete && form.form.played) sections.push({ heading: `Recent form: ${team.name}`, kind: 'record', lines: formLines(team.name, form.form) });
    else missing.push(`No recent results are stored for ${team.name}.`);
    const place = await queryOne<{ position: number; teams: number; points: number; played: number; league: string }>(
      `WITH mine AS (SELECT s.league_id FROM standings s JOIN leagues l ON l.id = s.league_id WHERE s.team_id = ?1
                      ORDER BY coalesce(l.country, 'World') = 'World', s.played DESC LIMIT 1),
            ranked AS (SELECT s.team_id, s.points, s.played, l.name AS league, count(*) OVER () AS teams,
                              row_number() OVER (ORDER BY s.points DESC, s.goals_for - s.goals_against DESC, s.goals_for DESC) AS position
                         FROM standings s JOIN leagues l ON l.id = s.league_id WHERE s.league_id = (SELECT league_id FROM mine))
       SELECT position, teams, points, played, league FROM ranked WHERE team_id = ?1`, [team.id]);
    const scorers = await query<{ player_name: string; goals: number }>(
      'SELECT player_name, goals FROM scorers WHERE team_id = ? ORDER BY goals DESC LIMIT 3', [team.id]);
    const lines = [
      ...(place ? [`${team.name}: position ${place.position} of ${place.teams} in ${place.league}, ${place.points} points from ${place.played} games.`] : []),
      ...(scorers.length ? [`${team.name} leading scorers: ${scorers.map((s) => `${s.player_name} (${s.goals})`).join(', ')}.`] : []),
    ];
    if (lines.length) sections.push({ heading: `Season: ${team.name}`, kind: 'record', lines });
  }
  if (a.ext_id && b.ext_id) {
    const h = await getHeadToHead(a.ext_id, b.ext_id);
    if (h.summary.meetings) sections.push({ heading: 'Head to head', kind: 'record', lines: h2hLines(a.name, b.name, h.summary) });
    else missing.push('No earlier meetings are stored.');
  }

  const facts = factsText(`${a.name} compared with ${b.name}`, sections, missing);
  const written = await narrate('Compare these two teams: where each is stronger, and what the figures cannot tell us.', facts,
    sections.length ? 'The figures below compare the two teams. They describe past results and are not a prediction.' : 'There is not enough stored information to compare these teams.');
  return {
    kind: 'comparison', matchId: null, title: `${a.name} compared with ${b.name}`, used: written.used,
    content: { sections, missing, assessment: written.text, assessmentSource: written.source },
  };
}

function factsText(title: string, sections: ReportSection[], missing: string[]) {
  return [title, ...sections.map((s) => `${s.heading} [${s.kind === 'estimate' ? 'model estimate' : 'recorded'}]\n${s.lines.join('\n')}`),
    missing.length ? `Not available\n${missing.join('\n')}` : ''].join('\n\n');
}
