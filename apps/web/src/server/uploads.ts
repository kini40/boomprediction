/** Article images, stored in R2 and served from /uploads/<random name>. */
import { env } from './env';

const NAME = /^[A-Za-z0-9_-]{16,80}\.(png|jpg|webp|gif)$/;

export async function serveUpload(name: string): Promise<Response> {
  const file = NAME.test(name) ? await env().MEDIA.get(`uploads/${name}`) : null;
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(file.body as unknown as ReadableStream, {
    headers: {
      'content-type': file.httpMetadata?.contentType ?? 'application/octet-stream',
      // Names are random and never reused, so a file can be cached for good.
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
