/** Readable addresses for match pages: /predictions/arsenal-vs-chelsea-15-12-2026-06c7a3b7 (the last part finds the match). */

const words = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');

const dmy = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
};

interface Slugged { id: string; kickoffAt: string; home: { name: string }; away: { name: string } }

export const matchSlug = (m: Slugged) =>
  `${words(m.home.name) || 'home'}-vs-${words(m.away.name) || 'away'}-${dmy(m.kickoffAt)}-${m.id.slice(0, 8)}`;

export const matchPath = (m: Slugged) => `/predictions/${matchSlug(m)}`;

/** The 8 characters that identify the match, from the end of an address. */
export const refFromSlug = (slug: string) => /-([0-9a-f]{8})$/.exec(slug)?.[1] ?? null;
