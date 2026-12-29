import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app.js';
import { apiPort, databaseUri, sessionKey, webOrigins } from '../src/config.js';

test('health reports a running API and a disconnected database without credentials', async () => {
  const response = await request(app).get('/api/health')
    .expect(200).expect('Cache-Control', 'no-store').expect('Content-Type', /json/);

  assert.deepEqual(response.body, {
    success: true,
    message: 'ConflictFree API is running',
    health: { status: 'degraded', database: 'disconnected' },
  });
});

test('unknown API paths return JSON without reflecting the URL', async () => {
  const response = await request(app).get('/api/missing?private=value').expect(404);
  assert.deepEqual(response.body, {
    success: false, error: { message: 'API route not found.' },
  });
});

test('database configuration cannot swap development and test targets', () => {
  const dev = databaseUri('dev', {});
  const testUri = databaseUri('test', {});
  assert.match(dev, /\/conflictfree_app_dev\?/);
  assert.match(testUri, /\/conflictfree_app_test\?/);
  assert.equal(databaseUri('test', { CF_MONGODB_URI: dev }), testUri);
  assert.throws(() => databaseUri('test', { CF_TEST_MONGODB_URI: dev }), /CF_TEST_MONGODB_URI/);
  assert.throws(() => databaseUri('dev', { CF_MONGODB_URI: testUri }), /CF_MONGODB_URI/);
  assert.throws(() => databaseUri('test', { CF_TEST_MONGODB_URI: 'private-data' }), {
    message: 'CF_TEST_MONGODB_URI must be a MongoDB URI for conflictfree_app_test.',
  });
});

test('the default API port can be changed only to a valid port', () => {
  assert.equal(apiPort(), 5000);
  assert.equal(apiPort('5050'), 5050);
  for (const value of ['0', '65536', '5e3', 'abc', '']) {
    assert.throws(() => apiPort(value), /PORT/);
  }
});

test('malformed session keys fail without exposing the supplied value', () => {
  for (const value of ['', 'private-input', 'x'.repeat(64)]) {
    assert.throws(() => sessionKey(value), {
      message: 'Set CF_SESSION_SECRET in backend/.env to 32 random bytes in hex. See SETUP.md.',
    });
  }
});

test('missing Google credentials leave local sign-in available without starting OAuth', async (t) => {
  const secret = process.env.CF_GOOGLE_CLIENT_SECRET;
  delete process.env.CF_GOOGLE_CLIENT_SECRET;
  t.after(() => {
    if (secret !== undefined) process.env.CF_GOOGLE_CLIENT_SECRET = secret;
  });
  const guest = await request(app).get('/api/auth/me').expect(401);
  assert.equal(guest.body.googleEnabled, false);
  const start = await request(app).get('/api/auth/google').expect(503);
  assert.equal(start.headers.location, undefined);
  assert.equal(start.headers['set-cookie'], undefined);
});

test('a disconnected database rejects registration without issuing a cookie', async () => {
  const response = await request(app).post('/api/auth/register')
    .send({ name: 'Riya', email: 'riya@example.com', password: 'test-only-password' })
    .expect(503);
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.body.success, false);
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

test('credentialed CORS allows exact origins and rejects unsafe requests before parsing', async () => {
  const origin = webOrigins()[0];
  for (const value of ['*', 'null', 'https://example.com/path', 'file:///']) {
    assert.throws(() => webOrigins(value), /CF_WEB_ORIGINS/);
  }
  await request(app).options('/api/auth/login').set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST').expect(204)
    .expect('Access-Control-Allow-Origin', origin).expect('Access-Control-Allow-Credentials', 'true');
  const other = 'https://other.example';
  const read = await request(app).get('/api/health').set('Origin', other);
  assert.equal(read.headers['access-control-allow-origin'], undefined);
  for (const path of ['register', 'login', 'logout']) {
    await request(app).post('/api/auth/' + path).set('Origin', other)
      .type('json').send('{').expect(403);
  }
});

test('repeated failed logins are throttled with a retry interval', async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    await request(app).post('/api/auth/login').type('json').send('{').expect(400);
  }
  const response = await request(app).post('/api/auth/login').send({}).expect(429);
  assert.ok(Number(response.headers['retry-after']) > 0);
});
