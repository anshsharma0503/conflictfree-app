import mongoose from 'mongoose';

export const localPort = 27142;
export const localSet = 'cfAppLocal';

export function googleEnabled() {
  return Boolean(process.env.CF_GOOGLE_CLIENT_ID?.trim() && process.env.CF_GOOGLE_CLIENT_SECRET?.trim());
}

export function webOrigins(value = process.env.CF_WEB_ORIGINS ?? 'http://localhost:5173') {
  const origins = value.split(',').map(origin => origin.trim());
  for (const origin of origins) {
    if (!/^https?:\/\//.test(origin) || !URL.canParse(origin) || new URL(origin).origin !== origin) {
      throw new Error('CF_WEB_ORIGINS must contain exact HTTP(S) origins separated by commas.');
    }
  }
  return origins;
}

export function sessionKey(value = process.env.CF_SESSION_SECRET) {
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error('Set CF_SESSION_SECRET in backend/.env to 32 random bytes in hex. See SETUP.md.');
  }
  return Buffer.from(value, 'hex');
}

export function apiPort(value = '5000') {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  return port;
}

export function databaseUri(mode, env = process.env) {
  if (mode !== 'dev' && mode !== 'test') {
    throw new Error('Choose a development or test database.');
  }

  const key = mode === 'test' ? 'CF_TEST_MONGODB_URI' : 'CF_MONGODB_URI';
  const name = `conflictfree_app_${mode}`;
  const uri = env[key] ?? `mongodb://localhost:${localPort}/${name}?replicaSet=${localSet}`;

  // Validate the driver's parsed database name before making any connection.
  try {
    if (new mongoose.mongo.MongoClient(uri).options.dbName === name) return uri;
  } catch {
    // Driver errors can include the connection string.
  }
  throw new Error(`${key} must be a MongoDB URI for ${name}.`);
}
