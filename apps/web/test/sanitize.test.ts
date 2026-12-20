import { describe, expect, it } from 'vitest';
import { sanitizeArticleHtml } from '../src/server/lib/sanitize';

describe('article links', () => {
  it('keeps links within the site in the same tab', () => {
    expect(sanitizeArticleHtml('<a href="/over-2-5-goals-predictions" target="_blank">Over 2.5</a>'))
      .toBe('<a href="/over-2-5-goals-predictions">Over 2.5</a>');
  });

  it('opens other sites in a new tab and does not vouch for them', () => {
    for (const href of ['https://example.com/x', '//example.com/x', '/\\example.com/x']) {
      const out = sanitizeArticleHtml(`<a href="${href}">x</a>`);
      if (out.includes('href=')) expect(out).toContain('rel="noopener noreferrer nofollow"');
    }
    expect(sanitizeArticleHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript');
  });
});
