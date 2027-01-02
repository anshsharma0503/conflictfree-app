import mongoose from 'mongoose';
import { googleEnabled } from '../config.js';
import User from '../models/User.js';
import { readSession } from '../services/session.js';

export function requireDatabase(req, res, next) {
  if (User.db.readyState === mongoose.STATES.connected) return next();
  res.status(503).json({ success: false, error: { message: 'Database unavailable. Try again.' } });
}

function identifySession(req, res, next) {
  const session = readSession(req.cookies);
  if (!session) return unauthorized(res);
  req.session = session;
  next();
}

async function loadUser(req, res, next) {
  const { sub, sessionVersion } = req.session;
  const user = await User.findOne({ _id: sub, sessionVersion });
  if (!user) return unauthorized(res);
  req.user = user;
  next();
}

export function unauthorized(res) {
  res.status(401).json({
    success: false, googleEnabled: googleEnabled(), error: { message: 'Please sign in again.' },
  });
}

export const requireAuth = [identifySession, requireDatabase, loadUser];
