import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { isDatabaseUnavailable } from './databaseErrors.js';
import { credentialedCors, protectWrites } from './middleware/browserOrigin.js';
import authRoutes from './routes/authRoutes.js';

const app = express();
app.disable('x-powered-by');
app.use('/api', protectWrites, credentialedCors, cookieParser());

async function databaseStatus() {
  const { connection, STATES } = mongoose;
  if (connection.readyState === STATES.connecting) return 'connecting';
  if (connection.readyState !== STATES.connected) return 'disconnected';

  try {
    await connection.db.command({ ping: 1 }, { timeoutMS: 1500 });
    return 'connected';
  } catch {
    return 'disconnected';
  }
}

app.get('/api/health', async (req, res) => {
  const database = await databaseStatus();
  res.set('Cache-Control', 'no-store').json({
    success: true,
    message: 'ConflictFree API is running',
    health: {
      status: database === 'connected' ? 'ok' : 'degraded',
      database,
    },
  });
});

app.use('/api/auth', authRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ success: false, error: { message: 'API route not found.' } });
});

app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: { message: 'Invalid JSON.' } });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: { message: 'Request too large.' } });
  }
  if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
    return res.status(400).json({ success: false, error: { message: 'Invalid input.' } });
  }
  if (isDatabaseUnavailable(error)) {
    return res.status(503).json({ success: false, error: { message: 'Database unavailable. Try again.' } });
  }
  res.status(500).json({ success: false, error: { message: 'Something went wrong. Try again.' } });
});

export default app;
