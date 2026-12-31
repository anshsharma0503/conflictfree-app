import assert from 'node:assert/strict';
import { after, before, mock } from 'node:test';
import mongoose from 'mongoose';
import { databaseUri } from '../src/config.js';

export function useTestDatabase() {
  // The test command can load a local .env. Keep every test message in memory.
  process.env.CF_BREVO_API_KEY = 'test-only';
  process.env.CF_BREVO_SENDER_EMAIL = 'scheduler@example.com';
  const mailbox = [];
  const transport = mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    const message = JSON.parse(options.body);
    mailbox.push(message);
    return Response.json({ messageId: 'test-only' }, { status: 201 });
  });
  before(async () => {
    try {
      await mongoose.connect(databaseUri('test'), { serverSelectionTimeoutMS: 5000 });
    } catch {
      throw new Error('Cannot connect to conflictfree_app_test. Check npm run db or CF_TEST_MONGODB_URI.');
    }
    assert.equal(mongoose.connection.name, 'conflictfree_app_test');
  });
  after(async () => {
    transport.mock.restore();
    await mongoose.disconnect();
  });
  return mailbox;
}
