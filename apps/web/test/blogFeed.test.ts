import { describe, expect, it } from 'vitest';
import { FEED_LIMIT, feedLabels, splitFeed } from '../src/lib/blogFeed';

const posts = (n: number) => Array.from({ length: n }, (_, i) => `post ${i + 1}`);   // newest first

describe('home-page article feed', () => {
  it('shows three articles on desktop and two on mobile', () => {
    expect(FEED_LIMIT).toEqual({ panel: 3, section: 2 });
    expect(splitFeed(posts(5), 'panel', false).shown).toEqual(['post 1', 'post 2', 'post 3']);
    expect(splitFeed(posts(5), 'section', false).shown).toEqual(['post 1', 'post 2']);
  });

  it('keeps the older ones back until asked, newest of them first', () => {
    const closed = splitFeed(posts(5), 'panel', false);
    expect(closed.later).toEqual([]);
    expect(closed.hidden).toBe(2);
    const open = splitFeed(posts(5), 'panel', true);
    expect(open.shown).toEqual(['post 1', 'post 2', 'post 3']);
    expect(open.later).toEqual(['post 4', 'post 5']);
    expect(splitFeed(posts(5), 'section', true).later).toEqual(['post 3', 'post 4', 'post 5']);
  });

  it('has nothing to tuck away, so no button, when everything fits', () => {
    expect(splitFeed(posts(3), 'panel', false).hidden).toBe(0);
    expect(splitFeed(posts(2), 'section', false).hidden).toBe(0);
    expect(splitFeed(posts(3), 'section', false).hidden).toBe(1);   // a third post is already one too many on mobile
    expect(splitFeed(posts(0), 'panel', false)).toEqual({ shown: [], later: [], hidden: 0 });
  });

  it('words the button "Show More" on desktop and "See More" on mobile', () => {
    expect(feedLabels('panel', false)).toBe('Show More');
    expect(feedLabels('section', false)).toBe('See More');
    expect(feedLabels('panel', true)).toBe('Show Less');
    expect(feedLabels('section', true)).toBe('See Less');
  });
});
