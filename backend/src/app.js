import express from 'express';
import mongoose from 'mongoose';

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

app.use('/api', (req, res) => {
  res.status(404).json({ success: false, error: { message: 'API route not found.' } });
});

export default app;
