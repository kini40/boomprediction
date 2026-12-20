export type Role = 'user' | 'admin';
export type TipOutcome = 'pending' | 'won' | 'lost';
export type MatchStatus = 'upcoming' | 'live' | 'ended';

export interface Subscription {
  planInterval: 'monthly' | 'yearly';
  status: 'active' | 'canceled' | 'expired' | 'revoked';
  source: 'admin' | 'payment';
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  oneTime: boolean;
}
export interface User {
  id: string; name: string; email: string; role: Role; notificationsEnabled: boolean; createdAt: string;
  isPro: boolean; subscription: Subscription | null;
}
export interface AuthResponse { user: User; accessToken: string; refreshToken: string; expiresIn: number }

export interface TeamRef { id: number; name: string; shortName: string | null; logoUrl?: string | null; colors: { primary: string; secondary: string } }
/** Bookmaker view of a market. `edge` = model confidence minus bookmakers' probability (points); `value` = expected profit per 100 staked at the best price (%). */
export interface Odds { price: number; bookmaker: string; implied: number; books: number; edge: number; value: number; updatedAt: string }
export interface MarketPick { market: string; label: string; confidence: number; selected: boolean; odds?: Odds | null }
export interface MatchEvent { side: 'home' | 'away'; minute: string; kind: string; player: string }
export type Analysis = 'pending' | 'picked' | 'no_pick' | 'insufficient';
export interface LeagueRef { id: number; slug: string; name: string; country?: string | null; logoUrl?: string | null; flagUrl?: string | null }
export interface LeagueGroup { id: number; slug: string; name: string; country: string | null; logoUrl: string | null; flagUrl: string | null; matches: number; live: number }
export interface Match {
  id: string; sport: string; league: LeagueRef; analysis?: Analysis; retro?: boolean;
  kickoffAt: string; venue: { name: string | null; city: string | null } | null; changedAt: string;
  status: MatchStatus; clock: string | null; homeScore: number | null; awayScore: number | null;
  home: TeamRef; away: TeamRef;
  tip: { market: string; label: string; confidence: number; outcome: TipOutcome; odds?: Odds | null } | null;
  markets: MarketPick[]; events?: MatchEvent[];
  lineups?: { side: 'home' | 'away'; formation: string | null; players: { number: number; name: string; photo?: string | null }[] }[];
  stats?: { label: string; home: number; away: number; isPercent: boolean }[];
}
export interface League { id: number; slug: string; name: string; sport: string; country: string | null; isTop5: boolean; logoUrl?: string | null; flagUrl?: string | null }
export interface StandingRow {
  position: number; club: string; shortName: string | null; logoUrl?: string | null; played: number; won: number; drawn: number; lost: number;
  goalsFor: number; goalsAgainst: number; goalDiff: number; points: number;
}
export interface ScorerRow { position: number; player: string; club: string; photoUrl?: string | null; clubLogoUrl?: string | null; goals: number; assists: number }

export interface Metric { label: string; value: string; tone?: 'primary' | 'success' | 'default' }
export interface PostListItem {
  id: string; slug: string; title: string; category: string; categoryShort: string; excerpt: string;
  coverUrl: string | null; readMinutes: number; publishedAt: string | null; updatedAt: string; author: { name: string; title: string };
  /** The advertiser's name when this is a paid post, otherwise null. */
  sponsor: string | null;
}
export interface PostDetail extends PostListItem {
  bodyHtml: string; metrics: Metric[]; bookmarked: boolean;
  relatedMatches: Match[]; moreInsights: PostListItem[];
}
export interface Accuracy { accuracy30d: number | null; picks30d: number; verifiedPicks: number; pendingPicks: number }

/** Form, head-to-head and recent matches for a fixture (GET /matches/:id/insights). Everything is as it stood before kickoff. */
export type Letter = 'W' | 'D' | 'L';
export interface PastResult {
  fixtureExt: number; playedAt: string; league: string; leagueLogo: string | null;
  home: { ext: number; name: string; logo: string | null }; away: { ext: number; name: string; logo: string | null };
  hg: number; ag: number; htHome: number | null; htAway: number | null;
}
export interface RecentRow extends PastResult { result: Letter; atHome: boolean }
export interface FormSplit { played: number; wins: number; draws: number; losses: number; goalsFor: number; goalsAgainst: number }
export interface FormSummary {
  played: number; wins: number; draws: number; losses: number; last5: Letter[];
  goalsForAvg: number | null; goalsAgainstAvg: number | null;
  over15: number; over25: number; over35: number; btts: number; cleanSheets: number; failedToScore: number;
  restDays: number | null; home: FormSplit; away: FormSplit;
}
export interface TeamInsights { id: number; name: string; complete: boolean; form: FormSummary; recent: RecentRow[] }
export interface H2HSummary {
  meetings: number; homeWins: number; draws: number; awayWins: number;
  goalsPerMatch: number | null; bttsPct: number | null; over15Pct: number | null; over25Pct: number | null;
}
export interface Insights {
  available: boolean; home: TeamInsights | null; away: TeamInsights | null;
  h2h: { summary: H2HSummary; meetings: PastResult[] } | null; preview: string | null;
}

/** GET /matches/:id/analysis. `pro` is null unless the server found an active plan. */
export interface TablePosition { position: number; played: number; points: number }
export interface Injury { side: 'home' | 'away'; player: string; kind: 'out' | 'doubtful'; reason: string | null; photo: string | null }
export interface SideRating { att: number; def: number; games: number }
export interface Scorer { name: string; goals: number; assists: number; photo: string | null }
export interface MatchAnalysis {
  xg: { home: number; away: number } | null;
  source: 'ratings' | 'form' | null;
  predictedAt: string | null;
  modelVersion: number | null;
  topScores: { home: number; away: number; pct: number }[];
  explanation: string[];
  table: { home: TablePosition | null; away: TablePosition | null; teams: number } | null;
  /** Ended matches: whether each market came in. */
  results: Record<string, boolean>;
  /** Pro: every recorded change in the bookmakers' prices, oldest first. Null without a plan. */
  movement: { market: string; implied: number; odds: number; at: string }[] | null;
  injuries: { checkedAt: string; items: Injury[] } | null;
  scorers: { home: Scorer[]; away: Scorer[] } | null;
  pro: {
    grid: { cells: number[][]; otherPct: number };
    goals: { home: number[]; away: number[] };
    ratings: { mu: number; hfa: number; home: SideRating; away: SideRating } | null;
  } | null;
}

export interface ReportContent {
  sections: { heading: string; kind: 'estimate' | 'record'; lines: string[] }[];
  assessment: string;
  assessmentSource: 'claude' | 'rules';
  missing: string[];
}
export interface Report {
  id: string; kind: 'analysis' | 'comparison'; title: string; matchId: string | null;
  shareToken: string | null; createdAt: string; content: ReportContent;
}
export interface TeamHit { id: number; name: string; logoUrl: string | null; league: string | null }

export type { ScanRow } from '@/server/services/scanner';
export interface ScanResponse { items: import('@/server/services/scanner').ScanRow[]; total: number; noData: number; generatedAt: string }
export interface SavedSearch {
  id: string; name: string; filters: import('@/lib/scanner').ScanFilters; notify: boolean; lastRunAt: string | null; createdAt: string;
}

export interface SlipSelection {
  matchId: string | null; market: string; label: string; probability: number; odds: number | null;
  home: string; away: string; league: string; kickoffAt: string; outcome: 'pending' | 'won' | 'lost' | 'void'; score?: string | null;
}
export interface SlipFigures {
  combinedProbability: number | null; combinedOdds: number | null;
  returns?: { stake: number; payout: number; profit: number } | null;
  warnings: { kind: string; text: string }[];
}
export interface SlipQuoteResponse extends SlipFigures { selections: SlipSelection[] }
export interface SharedSlip extends SlipQuoteResponse { name: string; status: SlipSelection['outcome']; createdAt: string }
export interface SavedSlip extends SharedSlip { id: string; stake: number | null; shareToken: string | null; editable: boolean }
export interface Accumulator {
  picks: { matchId: string; market: string }[]; quote: SlipQuoteResponse | null; note: string | null;
  explanation: string | null; explanationSource: 'claude' | 'rules';
}
/** An accumulator the AI built in chat (POST /ai/chat): every leg is a priced pick, with the figures worked out by the server. */
export interface AiSlipLeg {
  matchId: string; home: string; away: string; league: string; kickoffAt: string;
  market: string; label: string; confidence: number; price: number; bookmaker: string; bookmakersPct: number;
}
export interface AiSlip { legs: AiSlipLeg[]; odds: number; chance: number; bookmakersChance: number; target: number | null; reached: boolean }
export type RiskReport = Omit<Awaited<ReturnType<typeof import('@/server/services/assistants').analyseRisk>>, 'used'>;

export type Favourites = import('@/server/services/personal').Favourites;
export type Preferences = import('@/server/services/personal').Preferences;
export type Dashboard = Awaited<ReturnType<typeof import('@/server/services/personal').dashboard>>;
export interface AppNotification { id: number; kind: string; title: string; body: string; href: string; readAt: string | null; createdAt: string }
export type Performance = Awaited<ReturnType<typeof import('@/server/services/performance').performance>>;

/** A Saturday or Sunday treble (GET /trebles): three priced picks in one market. */
export interface TrebleLeg { matchId: string; home: string; away: string; kickoffAt: string; league: string; market: string; label: string; confidence: number | null; price: number }
/** Three legs make a treble, two a double. `custom` cards were built by an admin, `title` replaces "<market> Multiple". */
export interface Treble { id: 'saturday' | 'sunday'; day: string; league: string | null; market: string; title: string | null; custom: boolean; kickoffAt: string; legs: TrebleLeg[]; odds: number; chance: number | null }

/** Admin: one weekend day's card (GET /admin/trebles). */
export interface AdminTrebleLeg extends TrebleLeg { livePrice: number | null }
export interface AdminTrebleDay {
  date: string; id: 'saturday' | 'sunday'; day: string; mode: 'auto' | 'custom' | 'hidden'; title: string | null;
  legs: AdminTrebleLeg[]; missing: boolean; auto: Treble | null;
}
export interface DayMatch { id: string; home: string; away: string; league: string; kickoffAt: string; status: string; markets: { market: string; label: string; confidence: number; price: number | null }[] }
