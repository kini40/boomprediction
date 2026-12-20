import type { Metadata } from 'next';
import { IntlPage, intlMetadata } from '@/components/intl/IntlPage';

// The language's home page. Pages refresh every five minutes, like the English ones.
export const revalidate = 300;
export const metadata: Metadata = intlMetadata('fr', '');

export default function Page() {
  return <IntlPage lang="fr" pageKey="hub" />;
}
