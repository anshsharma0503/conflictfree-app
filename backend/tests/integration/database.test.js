import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../../src/app.js';
import { useTestDatabase } from '../testDatabase.js';

useTestDatabase();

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
