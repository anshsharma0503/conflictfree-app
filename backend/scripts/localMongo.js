import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import mongoose from 'mongoose';
import { localPort, localSet } from '../src/config.js';

// Keep live database files out of synced project folders such as OneDrive.
const base = process.env.LOCALAPPDATA || join(homedir(), '.local', 'share');
const directory = join(base, 'conflictfree-app', 'mongodb');
const host = `localhost:${localPort}`;
await mkdir(directory, { recursive: true });

const child = spawn('mongod', [
  '--dbpath', directory,
  '--logpath', join(directory, 'mongod.log'), '--logappend',
  '--bind_ip', 'localhost', '--port', String(localPort),
  '--replSet', localSet, '--oplogSize', '128',
], { stdio: 'inherit' });

// Ctrl+C reaches both processes. Wait for mongod to flush its data before exiting.
process.on('SIGINT', () => console.log('Waiting for MongoDB to shut down…'));

child.on('exit', (code) => {
  // Windows mongod uses 12 for a console stop.
  if (code === 0 || (process.platform === 'win32' && code === 12)) return;
  console.error(`mongod exited (${code}). Check port ${localPort} and ${directory}/mongod.log.`);
  process.exitCode = 1;
});

const client = new mongoose.mongo.MongoClient(`mongodb://${host}`, {
  directConnection: true,
  serverSelectionTimeoutMS: 15000,
  family: 4,
});

async function initialize(admin) {
  // A different process may already own this port. Never configure it.
  const { pid } = await admin.command({ serverStatus: 1 });
  if (Number(pid) !== child.pid) {
    throw new Error(`Port ${localPort} is in use. No configuration changed.`);
  }

  const hello = await admin.command({ hello: 1 });
  if (hello.isreplicaset && !hello.setName) {
    await admin.command({
      replSetInitiate: { _id: localSet, members: [{ _id: 0, host }] },
    });
  }

  for (let i = 0; i < 60; i++) {
    const state = await admin.command({ hello: 1 });
    if (state.setName === localSet && state.isWritablePrimary) return;
    await wait(500);
  }
  throw new Error('No writable replica set primary was elected.');
}

try {
  await once(child, 'spawn');
  await initialize(client.db('admin'));
  console.log(`MongoDB ready on ${host} (${localSet}). Leave this terminal open.`);
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'Install mongod and check your PATH.' : error.message);
  process.exitCode = 1;
  if (child.pid && child.exitCode === null) child.kill();
} finally {
  await client.close();
}
