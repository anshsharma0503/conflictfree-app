import { randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { googleEnabled, webOrigins } from '../config.js';
import { googleAccount } from './googleAccount.js';

const origin = webOrigins()[0];
export const googleCallbackPage = origin + '/auth/callback';

const client = new OAuth2Client({
  clientId: process.env.CF_GOOGLE_CLIENT_ID?.trim(),
  clientSecret: process.env.CF_GOOGLE_CLIENT_SECRET?.trim(),
  redirectUri: origin + '/api/auth/google/callback',
  transporterOptions: { timeout: 10000 },
});

const pending = new Map();
const lifetime = 10 * 60 * 1000;
const cookie = 'cf_google_login';
const options = {
  path: '/api/auth/google', httpOnly: true, sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
};

export async function beginGoogleLogin(req, res, timezone) {
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');

  // Bind the attempt to the initiating browser without putting the verifier in the URL.
  pending.delete(req.cookies[cookie]);
  pending.set(codeVerifier, { state, nonce, timezone, expires: Date.now() + lifetime });
  setTimeout(() => pending.delete(codeVerifier), lifetime).unref();
  res.cookie(cookie, codeVerifier, { ...options, maxAge: lifetime });

  return client.generateAuthUrl({
    scope: ['openid', 'email', 'profile'], prompt: 'select_account',
    state, nonce, code_challenge: codeChallenge, code_challenge_method: 'S256',
  });
}

export async function completeGoogleLogin(req, res) {
  const codeVerifier = req.cookies[cookie];
  const attempt = pending.get(codeVerifier);
  // Consume before the first await, including for cancellations and failures.
  pending.delete(codeVerifier);
  res.clearCookie(cookie, options);

  const { state, code, error } = req.query;
  if (!attempt || attempt.expires <= Date.now() || state !== attempt.state) {
    return { error: 'state' };
  }
  if (error === 'access_denied') return { error: 'cancelled' };
  if (!googleEnabled() || error !== undefined || typeof code !== 'string' || !code) {
    return { error: 'failed' };
  }

  const { tokens } = await client.getToken({ code, codeVerifier });
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token });
  const claims = ticket.getPayload();
  if (claims?.nonce !== attempt.nonce) return { error: 'failed' };

  return googleAccount(claims, attempt.timezone);
}
