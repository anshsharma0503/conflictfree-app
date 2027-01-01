import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app.js';
import { webOrigins } from '../../src/config.js';
import EmailVerificationToken from '../../src/models/EmailVerificationToken.js';
import PasswordResetToken from '../../src/models/PasswordResetToken.js';
import User from '../../src/models/User.js';
import { requestPasswordReset } from '../../src/services/passwordReset.js';
import { useTestDatabase } from '../testDatabase.js';

const mailbox = useTestDatabase();
const origin = webOrigins()[0];
const path = '/api/auth/reset-password';
const password = 'original test passphrase';
const newPassword = 'different test passphrase';
process.env.CF_SESSION_SECRET = randomBytes(32).toString('hex');

function address(t) {
  const email = randomUUID() + '@example.com';
  t.after(async () => {
    await PasswordResetToken.deleteMany({ email });
    await EmailVerificationToken.deleteOne({ email });
    await User.deleteOne({ email });
  });
  return email;
}

async function account(t) {
  const email = address(t);
  const agent = request.agent(app);
  await agent.post('/api/auth/register').set('Origin', origin)
    .send({ name: 'Riya', email, password }).expect(201);
  return { agent, email };
}

const forgot = email => request(app).post('/api/auth/forgot-password').send({ email });
const status = token => request(app).get(path + '/status').set('X-Reset-Token', token)
  .expect('Cache-Control', 'no-store').expect(200);
const reset = (token, client = request(app)) => client.post(path).set('Origin', origin)
  .send({ token, password: newPassword, confirmPassword: newPassword });

function messages(email) {
  return mailbox.filter(message => message.to[0].email === email);
}

async function waitForMail(email, count) {
  for (let i = 0; i < 100 && messages(email).length < count; i++) await delay(20);
  assert.equal(messages(email).length, count);
}

function latestToken(email) {
  const url = new URL(messages(email).at(-1).textContent.split('\n')[2]);
  assert.equal(url.origin + url.pathname, origin + '/reset-password');
  assert.equal(url.search, '');
  return new URLSearchParams(url.hash.slice(1)).get('token');
}

test('known, unknown, rate-limited and Google-only requests have the same public result', async t => {
  for (const email of ['', 'invalid', { $gt: '' }]) await forgot(email).expect(400);
  const { email } = await account(t);
  const google = address(t);
  const unknown = address(t);
  await User.create({ name: 'Riya', googleId: randomUUID(), email: google, emailVerified: true });
  const generic = await forgot(unknown).expect(200);
  assert.equal(generic.body.success, true);
  assert.deepEqual(Object.keys(generic.body).sort(), ['message', 'success']);
  for (const input of ['  ' + email.toUpperCase() + ' ', google, email, google]) {
    const response = await forgot(input).expect(200);
    assert.deepEqual(response.body, generic.body);
    assert.equal(response.headers['retry-after'], undefined);
  }
  await waitForMail(email, 2);
  await waitForMail(google, 1);
  assert.equal(messages(unknown).length, 0);
  const notice = messages(google)[0].textContent;
  assert.match(notice, /Google sign-in/);
  assert.ok(!notice.includes('token='));
  const record = await PasswordResetToken.findOne({ email: google });
  assert.equal(record.purpose, 'google_notice');
  assert.equal(record.tokenHash, undefined);
  assert.equal((await status(latestToken(email))).body.valid, true);
});

test('one reset wins, verifies the address, revokes both sessions and sends one notice', async t => {
  const { email, agent } = await account(t);
  const other = request.agent(app);
  const login = await other.post('/api/auth/login').send({ email, password }).expect(200);
  const oldCookie = login.headers['set-cookie'][0].split(';')[0];
  await agent.get('/api/auth/me').expect(200);
  await other.get('/api/auth/me').expect(200);
  await requestPasswordReset(email);
  const token = latestToken(email);
  const record = await PasswordResetToken.findOne({ email }).lean();
  assert.equal(record.expiresAt - record.createdAt, 30 * 60_000);
  assert.equal(record.tokenHash, createHash('sha256').update(token).digest('hex'));
  assert.ok(!JSON.stringify(record).includes(token));
  assert.deepEqual((await status(token)).body, { success: true, valid: true });
  await request(app).get(path + '/status').query({ token }).expect(200, { success: true, valid: true });

  const responses = await Promise.all([reset(token, agent), reset(token, agent)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
  const success = responses.find(r => r.status === 200);
  assert.match(success.headers['set-cookie'][0], /^cf_app_session=;.*Expires=Thu, 01 Jan 1970/);
  assert.ok(!success.text.includes(token) && !success.text.includes(newPassword));
  await agent.get('/api/auth/me').expect(401);
  await other.get('/api/auth/me').expect(401);
  await request(app).get('/api/auth/me').set('Cookie', oldCookie).expect(401);
  assert.equal((await status(token)).body.valid, false);
  await reset(token).expect(400);
  const user = await User.findOne({ email }).select('+passwordHash');
  assert.equal(user.sessionVersion, 1);
  assert.equal(user.emailVerified, true);
  assert.equal(bcrypt.getRounds(user.passwordHash), 12);
  assert.equal(await EmailVerificationToken.countDocuments({ email }), 0);
  await request(app).post('/api/auth/login').send({ email, password }).expect(401);
  await request(app).post('/api/auth/login').send({ email, password: newPassword }).expect(200);
  assert.equal(messages(email).length, 3);
  const notice = messages(email).at(-1);
  assert.match(notice.subject, /password changed/);
  assert.ok(!notice.textContent.includes(token) && !notice.textContent.includes(newPassword));
});

test('invalid passwords, missing confirmation and mismatches leave the link usable', async t => {
  const { email } = await account(t);
  await requestPasswordReset(email);
  const token = latestToken(email);
  for (const [value, confirmPassword] of [['short', 'short'], ['é'.repeat(37), 'é'.repeat(37)],
    [newPassword, undefined], [newPassword, 'mismatch']]) {
    await request(app).post(path).send({ token, password: value, confirmPassword }).expect(400);
  }
  await request(app).post(path).send({ token, password: 'x'.repeat(9000) }).expect(413);
  assert.equal((await status(token)).body.valid, true);
  assert.equal((await User.findOne({ email })).sessionVersion, 0);
});

test('competing requests replace one link and observe the hourly cap independently of verification', async t => {
  const { email } = await account(t);
  await requestPasswordReset(email);
  const first = latestToken(email);
  await requestPasswordReset(email);
  assert.equal(messages(email).length, 2);
  const minutesAgo = n => new Date(Date.now() - n * 60_000);
  await User.updateOne({ email }, { passwordResetRequests: [9, 7, 5, 3].map(minutesAgo) });
  await Promise.all([requestPasswordReset(email), requestPasswordReset(email)]);
  assert.equal(messages(email).length, 3);
  const second = latestToken(email);
  assert.equal((await status(first)).body.valid, false);
  await reset(first).expect(400);
  assert.equal((await status(second)).body.valid, true);
  assert.equal(await PasswordResetToken.countDocuments({ email }), 1);
  await User.updateOne({ email }, { passwordResetRequests: [9, 7, 5, 3, 2].map(minutesAgo) });
  await requestPasswordReset(email);
  assert.equal(messages(email).length, 3);
  assert.equal((await status(second)).body.valid, true);
});

test('expired, malformed and wrong-address links cannot change a password', async t => {
  const { email } = await account(t);
  await requestPasswordReset(email);
  const token = latestToken(email);
  assert.equal((await status('bad')).body.valid, false);
  await reset({ $ne: null }).expect(400);
  const changed = address(t);
  await User.updateOne({ email }, { email: changed });
  assert.equal((await status(token)).body.valid, false);
  await reset(token).expect(400);
  assert.equal((await PasswordResetToken.findOne({ email })).usedAt, null);
  await User.updateOne({ email: changed }, { email });
  await PasswordResetToken.updateOne({ email }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await status(token)).body.valid, false);
  const failure = await reset(token).expect(400);
  assert.equal(failure.body.error.code, 'INVALID_RESET_LINK');
  assert.equal((await User.findOne({ email })).sessionVersion, 0);
});

test('a failed replacement or account update rolls back, while a failed notice cannot undo a reset', async t => {
  const { email, agent } = await account(t);
  await requestPasswordReset(email);
  const token = latestToken(email);
  const previous = new Date(Date.now() - 65_000);
  await User.updateOne({ email }, { passwordResetRequests: [previous] });
  const replacement = t.mock.method(PasswordResetToken, 'updateOne', async () => { throw new Error('failure'); });
  await assert.rejects(requestPasswordReset(email));
  replacement.mock.restore();
  assert.deepEqual([...(await User.findOne({ email })).passwordResetRequests], [previous]);
  const update = User.updateOne;
  const fault = t.mock.method(User, 'updateOne', async function (...args) {
    await update.apply(this, args);
    throw new Error('private write failure');
  });
  const failed = await reset(token, agent).expect(500);
  fault.mock.restore();
  assert.ok(!failed.text.includes('private'));
  assert.equal(failed.headers['set-cookie'], undefined);
  await agent.get('/api/auth/me').expect(200);
  assert.equal((await status(token)).body.valid, true);
  assert.equal((await User.findOne({ email })).sessionVersion, 0);
  assert.equal(messages(email).length, 2);
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }));
  await reset(token, agent).expect(200);
  await agent.get('/api/auth/me').expect(401);
  assert.equal((await status(token)).body.valid, false);
});
