import express from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { register } from './controllers/authController.js';

const app = express();
app.disable('x-powered-by');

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

const registrationLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many attempts. Try again later.' } },
});

app.post('/api/auth/register', registrationLimit, express.json({ limit: '8kb' }), register);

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
  if (error instanceof mongoose.mongo.MongoError) {
    return res.status(503).json({ success: false, error: { message: 'Database unavailable. Try again.' } });
  }
  res.status(500).json({ success: false, error: { message: 'Something went wrong. Try again.' } });
});

export default app;
