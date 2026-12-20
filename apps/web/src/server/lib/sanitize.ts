import sanitizeHtml from 'sanitize-html';
/** Where uploaded images are served from (the same site). */
export const UPLOAD_PREFIX = '/uploads/';

/** A path on this site. `//host` and `/\host` look like paths but lead elsewhere. */
const SAME_SITE = /^\/(?![/\\])/;

/**
 * Admin-authored rich text is sanitized on write. Allow only what the editor can produce:
 * headings, bold/italic/underline, lists, blockquotes, links and images.
 */
export function sanitizeArticleHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      'h2', 'h3', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li',
      'blockquote', 'a', 'img', 'figure', 'figcaption',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
    transformTags: {
      // normalise execCommand output
      b: 'strong',
      i: 'em',
      // A link to another page of this site stays in the same tab and is followed by search engines.
      a: (tagName, attribs): sanitizeHtml.Tag => ({
        tagName,
        attribs: SAME_SITE.test(attribs.href ?? '') ? { href: attribs.href! } : { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' },
      }),
    },
    exclusiveFilter: (frame) => {
      // images may only point at our own uploads or https URLs
      if (frame.tag === 'img') {
        const src = frame.attribs.src ?? '';
        return !(src.startsWith(UPLOAD_PREFIX) || src.startsWith('https://'));
      }
      return false;
    },
  });
}

export function plainText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim();
}

export function readMinutes(html: string): number {
  const words = plainText(html).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function makeExcerpt(html: string, max = 160): string {
  const text = plainText(html);
  if (text.length <= max) return text;
  return text.slice(0, max).replace(/\s+\S*$/, '') + '…';
}
