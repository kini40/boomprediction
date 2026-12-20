/** Connects the server code to the Worker's bindings when it runs inside Next.js. */
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { handle } from './app';
import { setEnv, type Env } from './env';

export async function serve(req: Request): Promise<Response> {
  const { env } = await getCloudflareContext({ async: true });
  setEnv(env as unknown as Env);
  return handle(req);
}
