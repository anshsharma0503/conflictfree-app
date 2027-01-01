import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import app from '../src/app.js';
import { apiPort, databaseUri, sessionKey, webOrigins } from '../src/config.js';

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
  for (const path of ['register', 'login', 'logout', 'verify-email', 'verify-email/resend', 'forgot-password', 'reset-password']) {
    await request(app).post('/api/auth/' + path).set('Origin', other)
      .type('json').send('{').expect(403);
  }
});
