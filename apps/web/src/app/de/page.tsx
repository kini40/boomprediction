import type { Metadata } from 'next';
import { IntlPage, intlMetadata } from '@/components/intl/IntlPage';

// The language's home page. Pages refresh every five minutes, like the English ones.
export const revalidate = 300;
export const metadata: Metadata = intlMetadata('de', '');

export default function Page() {
  return <IntlPage lang="de" pageKey="hub" />;
}
