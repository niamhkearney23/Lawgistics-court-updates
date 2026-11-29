import { q, now } from './db.js';
import { config, mailConfigured } from './config.js';

/**
 * Send one transactional email. Returns { ok, error }.
 * With no provider configured nothing is sent and { ok: false, error: 'not_configured' } is returned;
 * callers must not tell the reader that an email was sent.
 */
export async function sendMail({ to, subject, text }) {
  if (!mailConfigured()) return { ok: false, error: 'not_configured' };
  let ok = false;
  let error = '';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.mail.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.mail.from, to: [to], subject, text }),
      signal: AbortSignal.timeout(10000),
    });
    ok = res.ok;
    if (!ok) error = `provider responded ${res.status}`;
  } catch (err) {
    error = err.name === 'TimeoutError' ? 'timeout' : 'network error';
  }
  // The outbox records delivery attempts for troubleshooting. Message bodies contain a private link, so they are not stored.
  q.run('INSERT INTO outbox(to_email, subject, body, status, error, created_at) VALUES(?,?,?,?,?,?)', to, subject, '', ok ? 'sent' : 'failed', error, now());
  return { ok, error };
}

export function confirmationEmail(subscriber) {
  const link = `${config.siteUrl}/newsletter/confirm?token=${subscriber.token}`;
  return {
    to: subscriber.email,
    subject: 'Confirm your Lawgistics Malaysia subscription',
    text: [
      'You asked to receive the Lawgistics Malaysia newsletter: selected Malaysian legal developments, explained simply.',
      '',
      'Confirm your subscription:',
      link,
      '',
      'If you did not ask for this, ignore this email and you will hear nothing more.',
    ].join('\n'),
  };
}
