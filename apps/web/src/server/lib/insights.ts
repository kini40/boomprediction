/** A finished match as stored in `past_results`. */
export interface PastResult {
  fixtureExt: number;
  playedAt: string;
  league: string;
  leagueLogo: string | null;
  home: { ext: number; name: string; logo: string | null };
  away: { ext: number; name: string; logo: string | null };
  hg: number;
  ag: number;
  htHome: number | null;
  htAway: number | null;
}

export type Letter = 'W' | 'D' | 'L';
const DAY = 86_400_000;

/** The result from `team`'s point of view. */
export function letterFor(team: number, r: Pick<PastResult, 'home' | 'hg' | 'ag'>): Letter {
  const mine = r.home.ext === team ? r.hg : r.ag;
  const theirs = r.home.ext === team ? r.ag : r.hg;
  return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
}

export interface Split { played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number }
export interface FormSummary {
  /** Games counted (up to 10, only those played before kickoff). */
  played: number;
  wins: number; draws: number; losses: number;
  /** Most recent first. */
  last5: Letter[];
  goalsForAvg: number | null;
  goalsAgainstAvg: number | null;
  /** How many of the counted games had over 1.5 / 2.5 / 3.5 goals, both teams scoring, a clean sheet, no goal scored. */
  over15: number; over25: number; over35: number; btts: number; cleanSheets: number; failedToScore: number;
  /** Whole days between the team's previous game and this kickoff. */
  restDays: number | null;
  home: Split; away: Split;
}

const emptySplit = (): Split => ({ played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Form of `team` over its games in `rows` (newest first, all before `kickoff`). */
export function summariseForm(team: number, rows: PastResult[], kickoff: number): FormSummary {
  const f: FormSummary = {
    played: rows.length, wins: 0, draws: 0, losses: 0, last5: [], goalsForAvg: null, goalsAgainstAvg: null,
    over15: 0, over25: 0, over35: 0, btts: 0, cleanSheets: 0, failedToScore: 0, restDays: null,
    home: emptySplit(), away: emptySplit(),
  };
  let gf = 0, ga = 0;
  for (const r of rows) {
    const atHome = r.home.ext === team;
    const mine = atHome ? r.hg : r.ag, theirs = atHome ? r.ag : r.hg;
    const letter = letterFor(team, r);
    if (letter === 'W') f.wins++; else if (letter === 'D') f.draws++; else f.losses++;
    if (f.last5.length < 5) f.last5.push(letter);
    const total = r.hg + r.ag;
    if (total >= 2) f.over15++;
    if (total >= 3) f.over25++;
    if (total >= 4) f.over35++;
    if (r.hg > 0 && r.ag > 0) f.btts++;
    if (theirs === 0) f.cleanSheets++;
    if (mine === 0) f.failedToScore++;
    gf += mine; ga += theirs;
    const s = atHome ? f.home : f.away;
    s.played++; s.goalsFor += mine; s.goalsAgainst += theirs;
    if (letter === 'W') s.wins++; else if (letter === 'D') s.draws++; else s.losses++;
  }
  if (rows.length) {
    f.goalsForAvg = round1(gf / rows.length);
    f.goalsAgainstAvg = round1(ga / rows.length);
    f.restDays = Math.max(0, Math.floor((kickoff - new Date(rows[0].playedAt).getTime()) / DAY));
  }
  return f;
}

export interface H2HSummary {
  meetings: number;
  /** Wins for the home side of the fixture being viewed, draws, wins for the away side. */
  homeWins: number; draws: number; awayWins: number;
  goalsPerMatch: number | null;
  bttsPct: number | null; over15Pct: number | null; over25Pct: number | null;
}

/** Meetings of the two sides (any venue), judged from the viewed fixture's home team's point of view. */
export function summariseH2h(homeTeam: number, rows: PastResult[]): H2HSummary {
  const n = rows.length;
  const s: H2HSummary = { meetings: n, homeWins: 0, draws: 0, awayWins: 0, goalsPerMatch: null, bttsPct: null, over15Pct: null, over25Pct: null };
  if (!n) return s;
  let goals = 0, btts = 0, o15 = 0, o25 = 0;
  for (const r of rows) {
    const l = letterFor(homeTeam, r);
    if (l === 'W') s.homeWins++; else if (l === 'D') s.draws++; else s.awayWins++;
    goals += r.hg + r.ag;
    if (r.hg > 0 && r.ag > 0) btts++;
    if (r.hg + r.ag >= 2) o15++;
    if (r.hg + r.ag >= 3) o25++;
  }
  const pct = (x: number) => Math.round((x / n) * 100);
  s.goalsPerMatch = round1(goals / n);
  s.bttsPct = pct(btts); s.over15Pct = pct(o15); s.over25Pct = pct(o25);
  return s;
}

export interface PreviewInput {
  league: string;
  home: { name: string; form: FormSummary };
  away: { name: string; form: FormSummary };
  h2h: H2HSummary;
  tip: { label: string; confidence: number; odds: { price: number; bookmaker: string; implied: number; edge: number } | null } | null;
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function formSentence(name: string, f: FormSummary): string | null {
  if (f.played < 3 || f.goalsForAvg == null || f.goalsAgainstAvg == null) return null;
  return `${name} have ${plural(f.wins, 'win')}, ${plural(f.draws, 'draw')} and ${plural(f.losses, 'defeat')} from their last ${f.played}, ` +
    `scoring ${f.goalsForAvg} and conceding ${f.goalsAgainstAvg} a game${f.cleanSheets >= 3 ? ` with ${plural(f.cleanSheets, 'clean sheet')}` : ''}.`;
}

/**
 * A short written preview built only from the numbers on the page: form, meetings, the model's tip and the bookmakers'
 * view of it. Every sentence is skipped when its numbers are missing, so it never states something it does not know.
 */
export function buildPreview(p: PreviewInput): string | null {
  const parts: string[] = [];
  const hf = formSentence(p.home.name, p.home.form), af = formSentence(p.away.name, p.away.form);
  if (hf) parts.push(hf);
  if (af) parts.push(af);
  const h = p.h2h;
  if (h.meetings >= 3 && h.goalsPerMatch != null) {
    parts.push(
      `In their last ${h.meetings} meetings ${p.home.name} won ${h.homeWins}, ${h.draws} ${h.draws === 1 ? 'was' : 'were'} drawn and ${p.away.name} won ${h.awayWins}, ` +
      `with ${h.goalsPerMatch} goals a game and both teams scoring in ${h.bttsPct}% of them.`);
  }
  if (p.tip) {
    let s = `The model's tip is ${p.tip.label} at ${p.tip.confidence}% confidence.`;
    const o = p.tip.odds;
    if (o) {
      s += ` The best bookmaker price is ${o.price.toFixed(2)} (${o.bookmaker}); the bookmakers put the chance at ${Math.round(o.implied)}%.`;
      if (Math.abs(o.edge) >= 15) s += ` The model is far from the bookmakers here, and in our backtests the bookmakers were usually the more accurate, so treat this tip with caution.`;
    }
    parts.push(s);
  }
  return parts.length ? parts.join(' ') : null;
}
