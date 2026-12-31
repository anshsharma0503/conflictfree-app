import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../src/app.js';
import EmailVerificationToken from '../../src/models/EmailVerificationToken.js';
import User from '../../src/models/User.js';
import { useTestDatabase } from '../testDatabase.js';

useTestDatabase();
const key = randomBytes(32);
process.env.CF_SESSION_SECRET = key.toString('hex');

function account(t) {
  const email = `riya-${randomUUID()}@example.com`;
  t.after(() => User.deleteOne({ email }));
  t.after(() => EmailVerificationToken.deleteOne({ email }));
  return { name: '  Riya Sharma  ', email, password: 'my test passphrase', timezone: 'Asia/Kolkata' };
}

const register = (body) => request(app).post('/api/auth/register').send(body);

test('signup stores a private bcrypt hash, returns a safe profile and signs a seven-day session', async (t) => {
  const input = account(t);
  const response = await register({
    ...input, email: `  ${input.email.toUpperCase()}  `, emailVerified: true, sessionVersion: 8,
  }).expect(201);
  const user = await User.findOne({ email: input.email });
  assert.ok(user);
  assert.equal(user.passwordHash, undefined);
  const stored = await User.findById(user.id).select('+passwordHash');
  assert.equal(bcrypt.getRounds(stored.passwordHash), 12);
  assert.ok(await bcrypt.compare(input.password, stored.passwordHash));
  assert.deepEqual(response.body, {
    success: true,
    verification: { delivery: 'accepted', retryAfterSeconds: 60 },
    user: { id: user.id, name: 'Riya Sharma', email: input.email, timezone: input.timezone, emailVerified: false },
  });

  const [cookie] = response.headers['set-cookie'];
  assert.ok(cookie.startsWith('cf_app_session='));
  for (const flag of ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=604800']) {
    assert.ok(cookie.includes(flag), `Missing ${flag}`);
  }
  const token = cookie.split(';')[0].split('=')[1];
  const claims = jwt.verify(token, key, { algorithms: ['HS256'] });
  assert.equal(claims.sub, user.id);
  assert.equal(claims.sessionVersion, 0);
  assert.equal(claims.exp - claims.iat, 604800);
  assert.deepEqual(Object.keys(claims).sort(), ['exp', 'iat', 'sessionVersion', 'sub']);
});

test('simultaneous case variants create one account and only one cookie', async (t) => {
  const input = account(t);
  const responses = await Promise.all([
    register(input),
    register({ ...input, email: input.email.toUpperCase() }),
  ]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
  assert.equal(responses.filter(r => r.headers['set-cookie']).length, 1);
  const duplicate = responses.find(r => r.status === 409);
  assert.equal(duplicate.headers['set-cookie'], undefined);
  assert.deepEqual(duplicate.body, {
    success: false, error: { message: 'An account with this email already exists.' },
  });
  assert.equal(await User.countDocuments({ email: input.email }), 1);
});

test('timezone falls back to UTC and exactly 72 UTF-8 bytes are accepted', async (t) => {
  for (const timezone of [undefined, 'Not/AZone', '+05:30']) {
    const input = account(t);
    const response = await register({ ...input, timezone, password: 'é'.repeat(36) }).expect(201);
    assert.equal(response.body.user.timezone, 'UTC');
    assert.equal((await User.findOne({ email: input.email })).timezone, 'UTC');
  }
});

test('the production cookie requires HTTPS', async (t) => {
  const previous = process.env.NODE_ENV;
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  process.env.NODE_ENV = 'production';
  const response = await register(account(t)).expect(201);
  assert.ok(response.headers['set-cookie'][0].includes('; Secure'));
});

test('bad fields and passwords fail without a session or a stored user', async (t) => {
  const input = account(t);
  const invalid = [
    { name: '   ' }, { name: 42 }, { email: 'invalid' }, { email: { value: input.email } },
    { password: '1234567' }, { password: '        ' }, { password: 'é'.repeat(37) },
    { password: 'a'.repeat(73) }, { password: ['invalid'] },
  ];
  for (const fields of invalid) {
    const response = await register({ ...input, ...fields }).expect(400);
    assert.equal(response.headers['set-cookie'], undefined);
    assert.deepEqual(Object.keys(response.body).sort(), ['error', 'success']);
    assert.ok(response.body.error.message);
  }
  assert.equal(await User.countDocuments({ email: input.email }), 0);
});

test('invalid and oversized JSON get safe errors', async () => {
  for (const [body, status] of [['{"password":"private"', 400], ['x'.repeat(9000), 413]]) {
    const response = await request(app).post('/api/auth/register')
      .type('json').send(body).expect(status);
    assert.equal(response.body.success, false);
    assert.ok(!response.text.includes('private'));
  }
});
