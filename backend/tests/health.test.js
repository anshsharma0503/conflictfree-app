import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import app from '../src/app.js';
import { apiPort, databaseUri, sessionKey } from '../src/config.js';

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

test('a disconnected database rejects registration without issuing a cookie', async () => {
  const response = await request(app).post('/api/auth/register')
    .send({ name: 'Riya', email: 'riya@example.com', password: 'test-only-password' })
    .expect(503);
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.body.success, false);
});
