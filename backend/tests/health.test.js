import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import app from '../src/app.js';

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
