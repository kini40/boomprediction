import { config, env } from '../env';
import type { Mail } from './emailTemplates';

/** Sends through Cloudflare Email Service. Outside production the message is logged instead when there is no binding. */
export async function sendMail(to: string, mail: Mail): Promise<void> {
  const binding = env().EMAIL;
  if (!config.isProd) {
    console.log(`[mail:dev] to=${to} subject="${mail.subject}"\n${mail.text}`);
    return;
  }
  if (!binding) throw new Error('The EMAIL binding is not configured');
  await binding.send({ from: { email: config.MAIL_FROM, name: 'Premier Predictz' }, to, subject: mail.subject, text: mail.text, html: mail.html });
}

/** For messages that must not fail the request they belong to (a notice after the action already happened). */
export async function sendMailQuietly(to: string, mail: Mail): Promise<void> {
  try { await sendMail(to, mail); } catch (e) { console.error(`[mail] could not send "${mail.subject}": ${(e as Error).message}`); }
}
