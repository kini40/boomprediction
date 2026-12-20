/** The most recent moment at or before `now` that falls on `hourUtc`:00 UTC - the daily retraining cut-off. */
export function latestCutoff(now: number, hourUtc: number): number {
  const d = new Date(now);
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hourUtc);
  return today <= now ? today : today - 86_400_000;
}

/** Is a daily run due? True when the latest cut-off has passed and nothing has run since it. */
export function dailyRunDue(now: number, hourUtc: number, lastRunAt: number | null): boolean {
  return lastRunAt == null || lastRunAt < latestCutoff(now, hourUtc);
}
