import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import isEmail from 'validator/lib/isEmail.js';

const mailbox = new URL('../../.data/mailbox/', import.meta.url);

export async function sendEmail({ to, subject, text }) {
  const key = process.env.CF_BREVO_API_KEY?.trim();
  const sender = process.env.CF_BREVO_SENDER_EMAIL?.trim();

  if (!key && !sender && process.env.NODE_ENV !== 'production') {
    await mkdir(mailbox, { recursive: true, mode: 0o700 });
    const file = new URL(Date.now() + '-' + randomUUID() + '.txt', mailbox);
    await writeFile(file, `To: ${to}\nSubject: ${subject}\n\n${text}\n`, { mode: 0o600, flag: 'wx' });
    return 'local';
  }

  if (!key || !sender || !isEmail(sender)) return 'unavailable';
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { email: sender, name: 'ConflictFree' },
      to: [{ email: to }], subject, textContent: text,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status !== 201 || !(await response.json()).messageId) return 'unavailable';
  return 'accepted';
}
