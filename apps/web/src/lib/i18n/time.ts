/** Calendar days in a time zone, so "today" and "tomorrow" mean the reader's day and not the day in London. */

const part = (parts: Intl.DateTimeFormatPart[], type: string) => Number(parts.find((p) => p.type === type)!.value);

/** The zone's offset from UTC at an instant, in milliseconds (positive east of Greenwich). */
function offsetAt(ms: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(ms));
  const asUtc = Date.UTC(part(parts, 'year'), part(parts, 'month') - 1, part(parts, 'day'), part(parts, 'hour'), part(parts, 'minute'), part(parts, 'second'));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60_000) * 60_000;
}

/** The instant a calendar date starts in the zone. */
function startOfLocalDay(y: number, m: number, d: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d);
  // The offset is read twice because the first read is taken at a guess that can sit on the other side of a clock change.
  const first = guess - offsetAt(guess, tz);
  return guess - offsetAt(first, tz);
}

/** `now`'s local calendar date in the zone, plus `offsetDays` days, as [from, to) instants in ISO form. */
export function zonedDay(now: Date, offsetDays: number, tz: string): { from: string; to: string } {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const y = part(parts, 'year'), m = part(parts, 'month'), d = part(parts, 'day') + offsetDays;
  // Date.UTC rolls days over month ends, so the start and the next day's start are found from plain calendar arithmetic.
  const day = new Date(Date.UTC(y, m - 1, d)), next = new Date(Date.UTC(y, m - 1, d + 1));
  return {
    from: new Date(startOfLocalDay(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), tz)).toISOString(),
    to: new Date(startOfLocalDay(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), tz)).toISOString(),
  };
}

const upper = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** "Sunday 20 December 2026" in the language, for the day starting at `fromIso`. */
export function dayLabel(fromIso: string, locale: string, tz: string): string {
  // An hour in avoids landing on the previous day where the clocks change at midnight.
  const at = new Date(new Date(fromIso).getTime() + 3_600_000);
  return upper(new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(at));
}

export const clock = (iso: string, locale: string, tz: string) =>
  new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: tz });

export const shortDay = (iso: string, locale: string, tz: string) =>
  new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
