import type { Metadata } from 'next';
import { HomeFeed } from '@/components/HomeFeed';
import { englishAlternates } from '@/lib/i18n';

// The one page that answers to "/": the layout carries no canonical link of its own, so no other page claims it.
// Its translations (/it, /fr, /de, /pl) point back here with hreflang, so this page lists them too.
export const metadata: Metadata = { alternates: { canonical: '/', languages: englishAlternates('') } };

export default function HomePage() {
  return <HomeFeed />;
}
