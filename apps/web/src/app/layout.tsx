import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Analytics } from '@/components/Analytics';
import { AuthProvider } from '@/components/AuthProvider';
import { MetaPixelRouteViews } from '@/components/MetaPixelRouteViews';
import { JsonLd } from '@/components/SeoSections';
import { PIXEL_ID, pixelBaseCode } from '@/lib/pixel';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `Football Predictions & Tips Today – Free | ${SITE.name}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  robots: { index: true, follow: true },
  openGraph: { type: 'website', siteName: SITE.name, title: `${SITE.name} · ${SITE.tagline}`, description: SITE.description, url: '/' },
  twitter: { card: 'summary', title: `${SITE.name} · ${SITE.tagline}`, description: SITE.description },
};
export const viewport: Viewport = { themeColor: '#0B0B0D', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Poppins:wght@800&family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,700;1,800&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block" rel="stylesheet" />
        {PIXEL_ID && <script dangerouslySetInnerHTML={{ __html: pixelBaseCode(PIXEL_ID) }} />}
      </head>
      <body>
        {/* Meta's no-JavaScript fallback. It sits here because an image is not allowed inside <head>. */}
        {PIXEL_ID && (
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img height="1" width="1" alt="" style={{ display: 'none' }} src={`https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1`} />
          </noscript>
        )}
        <JsonLd data={{
          '@context': 'https://schema.org', '@graph': [
            { '@type': 'Organization', name: SITE.name, url: SITE.url, description: SITE.description },
            { '@type': 'WebSite', name: SITE.name, url: SITE.url, description: SITE.description, inLanguage: 'en' },
          ],
        }} />
        <AuthProvider>{children}</AuthProvider>
        <Analytics />
        {PIXEL_ID && <MetaPixelRouteViews />}
      </body>
    </html>
  );
}
