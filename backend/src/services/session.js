import jwt from 'jsonwebtoken';
import { sessionKey } from '../config.js';

const sessionLifetimeSeconds = 7 * 24 * 60 * 60;
const cookieName = 'cf_app_session';

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

export function startSession(res, user) {
  const token = jwt.sign({ sessionVersion: user.sessionVersion }, sessionKey(), {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: sessionLifetimeSeconds,
  });

  res.cookie(cookieName, token, { ...cookieOptions(), maxAge: sessionLifetimeSeconds * 1000 });
}

export function clearSessionCookie(res) {
  res.clearCookie(cookieName, cookieOptions());
}

export function readSession(cookies) {
  const token = cookies[cookieName];
  if (typeof token !== 'string' || !token) return null;

  try {
    const claims = jwt.verify(token, sessionKey(), { algorithms: ['HS256'] });
    if (!Number.isInteger(claims.exp) || !Number.isInteger(claims.sessionVersion)) return null;
    if (typeof claims.sub !== 'string' || !/^[0-9a-f]{24}$/i.test(claims.sub)) return null;
    return claims;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}
