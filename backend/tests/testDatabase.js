import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import mongoose from 'mongoose';
import { databaseUri } from '../src/config.js';

export function useTestDatabase() {
  before(async () => {
    try {
      await mongoose.connect(databaseUri('test'), { serverSelectionTimeoutMS: 5000 });
    } catch {
      throw new Error('Cannot connect to conflictfree_app_test. Check npm run db or CF_TEST_MONGODB_URI.');
    }
    assert.equal(mongoose.connection.name, 'conflictfree_app_test');
  });
  after(() => mongoose.disconnect());
}
