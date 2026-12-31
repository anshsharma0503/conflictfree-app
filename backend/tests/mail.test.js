import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile, unlink } from 'node:fs/promises';
import test from 'node:test';
import { sendEmail } from '../src/services/mail.js';

const message = { to: 'test@example.com', subject: 'Test message', text: randomUUID() };

test('the development mailbox writes a private text file and production cannot use it', async t => {
  delete process.env.CF_BREVO_API_KEY;
  delete process.env.CF_BREVO_SENDER_EMAIL;
  process.env.NODE_ENV = 'development';
  const transport = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected email'));
  const folder = new URL('../.data/mailbox/', import.meta.url);
  const testTime = 1000;
  t.mock.method(Date, 'now', () => testTime);
  assert.equal(await sendEmail(message), 'local');
  const files = (await readdir(folder)).filter(name => name.startsWith(testTime + '-'));
  assert.equal(files.length, 1);
  const file = new URL(files[0], folder);
  assert.ok((await readFile(file, 'utf8')).includes(message.text));
  await unlink(file);
  process.env.NODE_ENV = 'production';
  assert.equal(await sendEmail(message), 'unavailable');
  process.env.NODE_ENV = 'development';
  process.env.CF_BREVO_API_KEY = 'test-only';
  assert.equal(await sendEmail(message), 'unavailable');
  assert.equal(transport.mock.callCount(), 0);
});

test('Brevo accepts a text message only with a successful response and message ID', async t => {
  process.env.CF_BREVO_API_KEY = 'test-only';
  process.env.CF_BREVO_SENDER_EMAIL = 'sender@example.com';
  const responses = [
    Response.json({ messageId: 'simulated' }, { status: 201 }),
    Response.json({}, { status: 201 }),
    Response.json({ message: 'private provider error' }, { status: 401 }),
  ];
  const transport = t.mock.method(globalThis, 'fetch', async () => responses.shift());
  assert.equal(await sendEmail(message), 'accepted');
  const [url, options] = transport.mock.calls[0].arguments;
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['api-key'], 'test-only');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(JSON.parse(options.body), {
    sender: { email: 'sender@example.com', name: 'ConflictFree' },
    to: [{ email: message.to }], subject: message.subject, textContent: message.text,
  });
  assert.equal(await sendEmail(message), 'unavailable');
  assert.equal(await sendEmail(message), 'unavailable');
});
