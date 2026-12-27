import mongoose from 'mongoose';
import app from './app.js';
import { apiPort, databaseUri, sessionKey } from './config.js';

const port = apiPort(process.env.PORT);
const uri = databaseUri('dev');
sessionKey();
let retry;
let stopping = false;

mongoose.connection.on('connected', () => console.log('MongoDB connected.'));
mongoose.connection.on('error', () => console.warn('MongoDB connection unavailable.'));

async function connectDatabase() {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
  } catch {
    // After the first successful connection, the driver handles reconnects.
    if (!stopping) retry = setTimeout(connectDatabase, 5000);
  }
}

const server = app.listen(port, 'localhost', () => {
  console.log(`API listening on http://localhost:${port}`);
  connectDatabase();
});

server.on('error', (error) => {
  console.error(`Cannot listen on port ${port} (${error.code}).`);
  process.exitCode = 1;
});

async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearTimeout(retry);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
