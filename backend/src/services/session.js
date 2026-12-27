import jwt from 'jsonwebtoken';
import { sessionKey } from '../config.js';

const lifetimeSeconds = 7 * 24 * 60 * 60;

export function startSession(res, user) {
  const token = jwt.sign({ sessionVersion: user.sessionVersion }, sessionKey(), {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: lifetimeSeconds,
  });

  res.cookie('cf_app_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: lifetimeSeconds * 1000,
  });
}
