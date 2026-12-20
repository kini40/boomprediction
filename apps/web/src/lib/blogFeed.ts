/** How many articles each home-page feed shows before the rest go behind a button: the desktop side panel and the mobile section. */
export const FEED_LIMIT = { panel: 3, section: 2 } as const;
export type FeedVariant = keyof typeof FEED_LIMIT;

/** The button's words: desktop says "Show", mobile says "See". */
export const feedLabels = (variant: FeedVariant, expanded: boolean): string =>
  `${variant === 'panel' ? 'Show' : 'See'} ${expanded ? 'Less' : 'More'}`;

/**
 * Splits a newest-first list into what is on show and what waits behind the button. With `expanded` everything is on show.
 * `hidden` is how many are tucked away, so the button only appears when it is above zero.
 */
export function splitFeed<T>(items: readonly T[], variant: FeedVariant, expanded: boolean): { shown: T[]; later: T[]; hidden: number } {
  const limit = FEED_LIMIT[variant];
  const first = items.slice(0, limit);
  const rest = items.slice(limit);
  return { shown: first, later: expanded ? rest : [], hidden: rest.length };
}
