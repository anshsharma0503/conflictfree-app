import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import app from '../../src/app.js';
import { webOrigins } from '../../src/config.js';
import EmailVerificationToken from '../../src/models/EmailVerificationToken.js';
import User from '../../src/models/User.js';
import { useTestDatabase } from '../testDatabase.js';

const mailbox = useTestDatabase();
const origin = webOrigins()[0];
const path = '/api/auth/verify-email';
process.env.CF_SESSION_SECRET = randomBytes(32).toString('hex');

async function signup(t) {
  const email = randomUUID() + '@example.com';
  t.after(() => User.deleteOne({ email }));
  t.after(() => EmailVerificationToken.deleteOne({ email }));
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/register').set('Origin', origin)
    .send({ name: 'Riya', email, password: 'local test password' }).expect(201);
  const resend = () => agent.post(path + '/resend').set('Origin', origin);
  return { email, agent, resend, response, id: response.body.user.id };
}

function latestToken(email) {
  const message = mailbox.at(-1);
  assert.equal(message.to[0].email, email);
  const url = new URL(message.textContent.split('\n')[2]);
  assert.equal(url.origin + url.pathname, origin + '/verify-email');
  assert.equal(url.search, '');
  return new URLSearchParams(url.hash.slice(1)).get('token');
}

const verify = token => request(app).post(path).set('Origin', origin).send({ token });

test('signup stores a hash for 24 hours and only one concurrent confirmation commits', async t => {
  const { email, id, agent, response, resend } = await signup(t);
  const token = latestToken(email);
  assert.match(token, /^[\w-]{43}$/);
  const record = await EmailVerificationToken.findOne({ user: id }).lean();
  assert.equal(record.email, email);
  assert.equal(record.tokenHash, createHash('sha256').update(token).digest('hex'));
  assert.equal(record.expiresAt - record.createdAt, 86_400_000);
  for (const text of [JSON.stringify(record), response.text]) assert.ok(!text.includes(token));
  assert.ok(!response.text.includes(record.tokenHash));
  const results = await Promise.all([verify(token), verify(token)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
  const confirmed = results.find(r => r.status === 200);
  assert.deepEqual(confirmed.body, { success: true, user: { id, emailVerified: true } });
  assert.equal(confirmed.headers['set-cookie'], undefined);
  assert.ok((await EmailVerificationToken.findById(record._id)).usedAt);
  assert.equal((await agent.get('/api/auth/me')).body.user.emailVerified, true);
  await verify(token).expect(400);
  await resend().expect(409);
});

test('two simultaneous resends replace the old link once and share the cooldown', async t => {
  const { email, id, resend } = await signup(t);
  const original = latestToken(email);
  await request(app).post(path + '/resend').expect(401);
  await resend().expect(429).expect('Retry-After', /^\d+$/);
  await User.updateOne({ _id: id }, { verificationRequests: [new Date(Date.now() - 61_000)] });
  const before = mailbox.length;
  const results = await Promise.all([resend(), resend()]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 429]);
  assert.equal(mailbox.length, before + 1);
  assert.equal(await EmailVerificationToken.countDocuments({ user: id }), 1);
  await verify(original).expect(400);
  await verify(latestToken(email)).expect(200);
});

test('the fifth request starts an hourly cooldown even after the minute has passed', async t => {
  const { resend, id } = await signup(t);
  const minutesAgo = minutes => new Date(Date.now() - minutes * 60_000);
  await User.updateOne({ _id: id }, { verificationRequests: [12, 9, 6, 3].map(minutesAgo) });
  const fifth = await resend().expect(200);
  assert.ok(fifth.body.verification.retryAfterSeconds > 2800);
  await User.updateOne({ _id: id }, { verificationRequests: [12, 9, 6, 3, 2].map(minutesAgo) });
  const blocked = await resend().expect(429);
  assert.ok(Number(blocked.headers['retry-after']) > 2800);
  await User.updateOne({ _id: id }, { verificationRequests: [61, 9, 6, 3, 2].map(minutesAgo) });
  await resend().expect(200);
});

test('malformed, expired and wrong-address links leave the account unverified', async t => {
  const { email, id } = await signup(t);
  const token = latestToken(email);
  for (const bad of [null, '', 'bad', { $ne: null }, randomBytes(32).toString('base64url')]) {
    await verify(bad).expect(400);
  }
  await request(app).post(path).send({ token: 'x'.repeat(9000) }).expect(413);
  await User.updateOne({ _id: id }, { email: 'new-' + email });
  t.after(() => User.deleteOne({ _id: id }));
  await verify(token).expect(400);
  assert.equal((await EmailVerificationToken.findOne({ user: id })).usedAt, null);
  await User.updateOne({ _id: id }, { email });
  await EmailVerificationToken.updateOne({ user: id }, { expiresAt: new Date(Date.now() - 1000) });
  await verify(token).expect(400);
  assert.equal((await User.findById(id)).emailVerified, false);
});

test('a failed user write rolls back both changes and leaves the same link usable', async t => {
  const { email, id } = await signup(t);
  const token = latestToken(email);
  const update = User.findOneAndUpdate;
  const fault = t.mock.method(User, 'findOneAndUpdate', async function (...args) {
    await update.apply(this, args);
    throw new Error('private write failure');
  });
  await verify(token).expect(500);
  fault.mock.restore();
  assert.equal((await User.findById(id)).emailVerified, false);
  assert.equal((await EmailVerificationToken.findOne({ user: id })).usedAt, null);
  await verify(token).expect(200);
});

test('a failed replacement preserves the original link and rolls back the cooldown', async t => {
  const { email, id, resend } = await signup(t);
  const token = latestToken(email);
  const previous = new Date(Date.now() - 70_000);
  await User.updateOne({ _id: id }, { verificationRequests: [previous] });
  const before = mailbox.length;
  t.mock.method(EmailVerificationToken, 'updateOne', async () => { throw new Error('write failed'); });
  await resend().expect(500);
  assert.equal(mailbox.length, before);
  assert.deepEqual([...(await User.findById(id)).verificationRequests], [previous]);
  await verify(token).expect(200);
});

test('unavailable mail leaves a usable signup session and an honest resend failure', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('private provider failure'); });
  const { id, agent, response, resend } = await signup(t);
  assert.equal(response.body.verification.delivery, 'unavailable');
  assert.equal((await agent.get('/api/auth/me').expect(200)).body.user.id, id);
  await User.updateOne({ _id: id }, { verificationRequests: [] });
  const unavailable = await resend().expect(503).expect('Retry-After', '60');
  assert.ok(!unavailable.text.includes('private'));
  assert.ok(!unavailable.text.includes('token'));
  await resend().expect(429);
});
