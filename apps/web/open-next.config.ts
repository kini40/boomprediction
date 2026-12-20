import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import doQueue from '@opennextjs/cloudflare/overrides/queue/do-queue';

// Pages that revalidate (the public prediction pages) are cached in R2 and refreshed through the queue,
// instead of being rendered on every visit.
export default defineCloudflareConfig({ incrementalCache: r2IncrementalCache, queue: doQueue });
