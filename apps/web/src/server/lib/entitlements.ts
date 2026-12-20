/**
 * What a Pro plan adds. The server checks before it returns anything listed here; everything not listed is free.
 * The Plans page shows these descriptions, so only add a line when the feature behind it works.
 */
import { authenticate } from '../auth';
import type { Ctx } from '../http';
import { AppError } from './errors';
import { isProUser } from './subscription';

export const PRO_ONLY = {
  aiAssistant: 'Talk To AI: ask about any team or match, or have it research and build an accumulator to the odds you want',
  aiReports: 'AI match analyst and team comparison, with saved and shareable reports',
  accumulator: 'Daily accumulator assistant: picks from today’s highest probabilities, explained',
  riskAnalyzer: 'Slip risk analysis: what could go wrong with each selection',
  advancedFilters: 'Advanced scanner filters: expected goals, form, scoring rates, odds range and data quality',
  savedSearches: 'Save scanner searches, run them again and get alerts for new fixtures',
  aiScanner: 'Ask the fixture scanner in plain English',
  scoreGrid: 'Probability of every scoreline and of each team’s goals',
  xgBreakdown: 'How expected goals are calculated, from attack and defence ratings',
  oddsMovement: 'How bookmakers’ prices for a match have moved',
  performanceAnalytics: 'Performance analytics by week, confidence, market and competition',
} as const;
export type Feature = keyof typeof PRO_ONLY;

/** Every Pro feature is included in both plans; `_feature` names what is being asked for at the call site. */
export async function canUse(user: { id: string } | undefined, _feature: Feature): Promise<boolean> {
  return !!user && isProUser(user.id);
}

export async function assertPro(user: { id: string } | undefined, feature: Feature): Promise<void> {
  if (!(await canUse(user, feature))) throw new AppError(403, 'PRO_REQUIRED', `An active Premier Predictz Pro plan is required for this: ${PRO_ONLY[feature]}`);
}

/** Route guard: signed in and allowed to use `feature`. */
export const proFeature = (feature: Feature) => async (ctx: Ctx) => {
  await authenticate(ctx);
  await assertPro(ctx.auth, feature);
};
