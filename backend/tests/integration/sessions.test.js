import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../../src/app.js';
import { webOrigins } from '../../src/config.js';
import EmailVerificationToken from '../../src/models/EmailVerificationToken.js';
import User from '../../src/models/User.js';
import { useTestDatabase } from '../testDatabase.js';

useTestDatabase();
const key = randomBytes(32);
process.env.CF_SESSION_SECRET = key.toString('hex');
const origin = webOrigins()[0];

async function signup(t) {
  const email = `kabir-${randomUUID()}@example.com`;
  const password = 'local test password';
  t.after(() => User.deleteOne({ email }));
  t.after(() => EmailVerificationToken.deleteOne({ email }));
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/register').set('Origin', origin)
    .send({ name: 'Kabir', timezone: 'Asia/Kolkata', email, password }).expect(201);
  return { agent, email, password, user: response.body.user };
}

test('registration and login restore a fresh profile and logout clears this browser’s cookie', async (t) => {
  const { agent, email, password, user } = await signup(t);
  const current = await agent.get('/api/auth/me').expect(200).expect('Cache-Control', 'no-store');
  assert.deepEqual(current.body.user, user);
  assert.equal(current.body.success, true);
  assert.ok(current.body.verification.retryAfterSeconds > 0);

  const logout = await agent.post('/api/auth/logout').set('Origin', origin).expect(200);
  const [cookie] = logout.headers['set-cookie'];
  assert.ok(cookie.startsWith('cf_app_session=;'));
  for (const flag of ['Path=/', 'HttpOnly', 'SameSite=Lax', 'Expires=Thu, 01 Jan 1970']) {
    assert.ok(cookie.includes(flag), `Missing ${flag}`);
  }
  await agent.get('/api/auth/me').expect(401);
  await agent.post('/api/auth/logout').set('Origin', origin).expect(200);

  const login = await agent.post('/api/auth/login').set('Origin', origin)
    .send({ email: `  ${email.toUpperCase()} `, password }).expect(200);
  assert.deepEqual(login.body.user, user);
  assert.ok(login.body.verification.retryAfterSeconds > 0);
  assert.ok(login.headers['set-cookie'][0].includes('HttpOnly'));

  await User.updateOne({ email }, { $set: { name: 'Kabir Sen', timezone: 'Europe/Paris' } });
  const refreshed = await agent.get('/api/auth/me').expect(200);
  assert.deepEqual(refreshed.body.user, { ...user, name: 'Kabir Sen', timezone: 'Europe/Paris' });
});

test('only the signed-in user can change their time zone and the change survives a new session', async t => {
  const { agent, email, password, user } = await signup(t);
  const path = '/api/auth/me';
  const change = { timezone: 'America/New_York' };
  await request(app).patch(path).send(change).expect(401);
  await agent.patch(path).set('Origin', 'https://other.example').send(change).expect(403);

  const updated = await agent.patch(path).set('Origin', origin)
    .send({ timezone: ' America/New_York ' }).expect(200);
  assert.deepEqual(updated.body.user, { ...user, ...change });
  assert.ok(updated.body.verification.retryAfterSeconds > 0);

  for (const timezone of ['', null, 5, '+05:30', 'Not/AZone', ['UTC']]) {
    const response = await agent.patch(path).set('Origin', origin).send({ timezone }).expect(400);
    assert.ok(response.body.error.message);
  }
  await agent.patch(path).set('Origin', origin).send({ timezone: 'UTC', emailVerified: true }).expect(400);
  await agent.patch(path).set('Origin', origin).send({ timezone: 'a'.repeat(8192) }).expect(413);
  assert.deepEqual((await agent.get(path).expect(200)).body.user, updated.body.user);
  const login = await request(app).post('/api/auth/login').send({ email, password }).expect(200);
  assert.deepEqual(login.body.user, updated.body.user);
});

test('failed login never issues a session or distinguishes missing and incorrect credentials', async (t) => {
  const { email, password } = await signup(t);
  const login = body => request(app).post('/api/auth/login').send(body);
  const wrong = await login({ email, password: 'incorrect password' }).expect(401);
  const missing = await login({ email: 'missing-' + email, password }).expect(401);
  assert.deepEqual(wrong.body, missing.body);
  assert.equal(wrong.headers['set-cookie'], undefined);
  assert.equal(missing.headers['set-cookie'], undefined);
  await login({ email: { value: email }, password }).expect(400);
  await login({ email, password: 'é'.repeat(37) }).expect(400);
});

test('expired, malformed and incomplete cookies are rejected', async (t) => {
  const { user } = await signup(t);
  const claims = { sub: user.id, sessionVersion: 0 };
  const invalid = [
    'broken',
    jwt.sign(claims, key, { expiresIn: -1 }),
    jwt.sign(claims, key),
    jwt.sign({ sub: user.id }, key, { expiresIn: 60 }),
    jwt.sign(claims, randomBytes(32), { expiresIn: 60 }),
  ];
  for (const token of invalid) {
    await request(app).get('/api/auth/me').set('Cookie', 'cf_app_session=' + token).expect(401);
  }
});

test('revocation and user deletion each invalidate an otherwise valid session', async (t) => {
  const { agent, email, password } = await signup(t);
  await User.updateOne({ email }, { $inc: { sessionVersion: 1 } });
  await agent.get('/api/auth/me').expect(401);
  await agent.patch('/api/auth/me').set('Origin', origin).send({ timezone: 'UTC' }).expect(401);
  await agent.post('/api/auth/login').set('Origin', origin).send({ email, password }).expect(200);
  await agent.get('/api/auth/me').expect(200);
  await User.deleteOne({ email });
  await agent.get('/api/auth/me').expect(401);
});

test('untrusted writes cannot log out the signed-in browser', async (t) => {
  const { agent } = await signup(t);
  for (const headers of [
    { Origin: 'null' },
    { Origin: 'https://other.example', Referer: origin },
    { Referer: 'https://other.example/path' },
    { 'Sec-Fetch-Site': 'cross-site' },
  ]) {
    const blocked = await agent.post('/api/auth/logout').set(headers).expect(403);
    assert.equal(blocked.headers['set-cookie'], undefined);
  }
  await agent.get('/api/auth/me').expect(200);
  await agent.post('/api/auth/logout').set('Referer', origin + '/dashboard').expect(200);
  await agent.get('/api/auth/me').expect(401);
});

test('session creation distinguishes validation errors, outages and unexpected database failures', async t => {
  const email = 'failure-' + randomUUID() + '@example.com';
  t.after(() => User.deleteOne({ email }));
  const failures = [
    [new mongoose.Error.ValidationError(), 400],
    [new mongoose.Error.CastError('String', 'private', 'name'), 400],
    [new mongoose.mongo.MongoNetworkError('private'), 503],
    [new mongoose.mongo.MongoServerError({ message: 'private', code: 11000, keyPattern: { other: 1 } }), 500],
    [new mongoose.mongo.MongoServerError({ message: 'private', code: 13 }), 500],
  ];
  for (const [error, status] of failures) {
    const init = t.mock.method(User, 'init', async () => { throw error; });
    const response = await request(app).post('/api/auth/register')
      .send({ name: 'Riya', email, password: 'test password' }).expect(status);
    init.mock.restore();
    assert.ok(response.body.error.message);
    assert.ok(!response.text.includes('private'));
    assert.equal(response.headers['set-cookie'], undefined);
  }
});
