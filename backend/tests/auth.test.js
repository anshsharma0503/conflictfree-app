import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app.js';
import { webOrigins } from '../src/config.js';

test('missing Google credentials leave local sign-in available without starting OAuth', async (t) => {
  const secret = process.env.CF_GOOGLE_CLIENT_SECRET;
  delete process.env.CF_GOOGLE_CLIENT_SECRET;
  t.after(() => {
    if (secret !== undefined) process.env.CF_GOOGLE_CLIENT_SECRET = secret;
  });
  const guest = await request(app).get('/api/auth/me').expect(401);
  assert.equal(guest.body.googleEnabled, false);
  const logout = await request(app).post('/api/auth/logout').expect(200);
  assert.deepEqual(logout.body, { success: true, googleEnabled: false });
  const start = await request(app).get('/api/auth/google').expect(503);
  assert.equal(start.headers.location, undefined);
  assert.equal(start.headers['set-cookie'], undefined);
  await request(app).get('/api/auth/google').accept('html')
    .expect(302).expect('Location', webOrigins()[0] + '/auth/callback?error=unavailable');
});

test('a disconnected database rejects registration without issuing a cookie', async () => {
  const response = await request(app).post('/api/auth/register')
    .send({ name: 'Riya', email: 'riya@example.com', password: 'test-only-password' })
    .expect(503);
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.body.success, false);
});

test('password recovery requires the database and rejects oversized writes before lookup', async () => {
  for (const action of ['forgot-password', 'reset-password']) {
    const path = '/api/auth/' + action;
    await request(app).post(path).send({ email: 'test@example.com' }).expect(503);
    await request(app).post(path).send({ token: 'x'.repeat(9000) }).expect(413);
  }
  await request(app).get('/api/auth/reset-password/status').expect(503);
});

test('a database outage is distinct from missing credentials', async () => {
  const key = randomBytes(32);
  process.env.CF_SESSION_SECRET = key.toString('hex');
  const token = jwt.sign({ sub: 'a'.repeat(24), sessionVersion: 0 }, key, { expiresIn: 60 });
  await request(app).get('/api/auth/me').expect(401);
  const response = await request(app).get('/api/auth/me')
    .set('Cookie', 'cf_app_session=' + token).expect(503);
  assert.equal(response.headers['set-cookie'], undefined);
});

test('repeated failed logins are throttled with a retry interval', async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    await request(app).post('/api/auth/login').type('json').send('{').expect(400);
  }
  const response = await request(app).post('/api/auth/login').send({}).expect(429);
  assert.ok(Number(response.headers['retry-after']) > 0);
});
