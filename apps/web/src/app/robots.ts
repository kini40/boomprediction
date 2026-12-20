import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

// Account screens and personal tools stay out of search results. Match pages (/predictions/) and /history are open.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/settings', '/ai', '/plans', '/auth', '/shared/', '/saved', '/notifications', '/slip', '/more'] },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
