import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../../src/app.js';
import { databaseUri } from '../../src/config.js';

before(async () => {
  try {
    await mongoose.connect(databaseUri('test'), { serverSelectionTimeoutMS: 5000 });
  } catch {
    throw new Error('Cannot connect to conflictfree_app_test. Check npm run db or CF_TEST_MONGODB_URI.');
  }
  assert.equal(mongoose.connection.name, 'conflictfree_app_test');
});
after(() => mongoose.disconnect());

test('health reports a successful live database ping', async () => {
  const response = await request(app).get('/api/health').expect(200);
  assert.deepEqual(response.body.health, { status: 'ok', database: 'connected' });
});

test('MongoDB commits a write and rolls back a failed transaction', async (t) => {
  const connection = mongoose.connection;
  const probes = connection.db.collection('transaction_checks');
  const filter = { _id: randomUUID() };
  t.after(() => probes.deleteOne(filter));

  await connection.transaction(async (session) => {
    await probes.insertOne({ ...filter, value: 1 }, { session });
  });
  assert.equal((await probes.findOne(filter)).value, 1);

  await assert.rejects(connection.transaction(async (session) => {
    await probes.updateOne(filter, { $set: { value: 2 } }, { session });
    assert.equal((await probes.findOne(filter, { session })).value, 2);
    throw new Error('Abort this check');
  }), /Abort this check/);
  assert.equal((await probes.findOne(filter)).value, 1);
});
