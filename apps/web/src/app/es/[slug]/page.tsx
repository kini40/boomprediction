import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { IntlPage, intlMetadata, intlParams } from '@/components/intl/IntlPage';
import { keyForSlug } from '@/lib/i18n';

/** Only the addresses in the language's dictionary exist; anything else is a normal 404. */
export const dynamicParams = false;
export const revalidate = 300;
export const generateStaticParams = () => intlParams('es');

type Params = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return intlMetadata('es', (await params).slug);
}

export default async function Page({ params }: Params) {
  const key = keyForSlug('es', (await params).slug);
  if (!key) notFound();
  return <IntlPage lang="es" pageKey={key} />;
}
