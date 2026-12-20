import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

// Gives `next dev` the local D1 database, R2 bucket and other bindings from wrangler.jsonc.
initOpenNextCloudflareForDev();

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  images: { unoptimized: true },
  // The old sign-in landing page: predictions are now open to everyone, starting at the home page.
  redirects: async () => [{ source: '/welcome', destination: '/', permanent: true }],
};
