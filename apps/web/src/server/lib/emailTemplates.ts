/** The emails Premier Predictz sends. Each returns the subject, a plain-text body and a matching HTML body. */
import { config } from '../env';

export interface Mail { subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The same plain frame for every email: inline styles only, because mail apps ignore stylesheets. */
function frame(title: string, paragraphs: string[], button?: { label: string; url: string }, small?: string): string {
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#1f2430">${t}</p>`;
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f2f4f8;font-family:Inter,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td>
<div style="font-size:20px;font-weight:700;color:#0B0B0D;margin-bottom:24px">Premier Predictz</div>
<h1 style="margin:0 0 16px;font-size:22px;color:#0B0B0D">${esc(title)}</h1>
${paragraphs.map(p).join('')}
${button ? `<p style="margin:24px 0"><a href="${esc(button.url)}" style="background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;display:inline-block">${esc(button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#5b6270;word-break:break-all">If the button does not work, copy this address into your browser:<br>${esc(button.url)}</p>` : ''}
${small ? `<p style="margin:24px 0 0;font-size:13px;color:#5b6270">${esc(small)}</p>` : ''}
</td></tr></table>
<p style="font-size:12px;color:#8a909c;margin:16px 0 0">Premier Predictz · ${esc(config.SITE_URL.replace(/^https?:\/\//, ''))}</p>
</td></tr></table></body></html>`;
}

export function passwordResetMail(name: string, url: string, minutes: number): Mail {
  const first = esc(name.split(' ')[0] || 'there');
  return {
    subject: 'Reset your Premier Predictz password',
    text: `Hi ${name.split(' ')[0] || 'there'},\n\nSomeone asked to reset the password for your Premier Predictz account. To choose a new one, open this link within ${minutes} minutes:\n\n${url}\n\nIf this was not you, ignore this email: your password stays as it is.`,
    html: frame('Reset your password', [`Hi ${first},`, `Someone asked to reset the password for your Premier Predictz account. The link works once and expires in ${minutes} minutes.`], { label: 'Choose a new password', url },
      'If this was not you, ignore this email. Your password stays as it is.'),
  };
}

export function passwordChangedMail(name: string): Mail {
  const first = name.split(' ')[0] || 'there';
  return {
    subject: 'Your Premier Predictz password was changed',
    text: `Hi ${first},\n\nThe password for your Premier Predictz account was just changed, and you were signed out everywhere.\n\nIf this was you, no action is needed. If not, reset it again at ${config.SITE_URL}/auth and reply to this email.`,
    html: frame('Your password was changed', [`Hi ${esc(first)},`, 'The password for your Premier Predictz account was just changed, and you were signed out on every device.'], { label: 'Log in', url: `${config.SITE_URL}/auth` },
      'If this was not you, reset your password again straight away.'),
  };
}

export function signInCodeMail(code: string, minutes: number): Mail {
  return {
    subject: 'Your Premier Predictz sign-in code',
    text: `Your Premier Predictz code is ${code}. It expires in ${minutes} minutes. If you did not ask for it, ignore this email.`,
    html: frame('Your sign-in code', ['Enter this code on the Premier Predictz sign-in page:', `<span style="font-size:32px;letter-spacing:8px;font-weight:700;color:#0B0B0D">${esc(code)}</span>`, `It expires in ${minutes} minutes.`],
      undefined, 'If you did not ask for this code, you can ignore this email.'),
  };
}
