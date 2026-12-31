import { randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { googleEnabled, webOrigins } from '../config.js';
import { resolveGoogleSignIn } from './googleAccount.js';

const origin = webOrigins()[0];
export const googleCallbackPage = origin + '/auth/callback';

const client = new OAuth2Client({
  clientId: process.env.CF_GOOGLE_CLIENT_ID?.trim(),
  clientSecret: process.env.CF_GOOGLE_CLIENT_SECRET?.trim(),
  redirectUri: origin + '/api/auth/google/callback',
  transporterOptions: { timeout: 10000 },
});

const pendingAttempts = new Map();
const stateLifetimeMs = 10 * 60 * 1000;
const cookieName = 'cf_google_login';
const cookieOptions = {
  path: '/api/auth/google', httpOnly: true, sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
};

export async function createGoogleSignInUrl(cookies, res, timezone) {
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');

  // Bind the attempt to the initiating browser without putting the verifier in the URL.
  pendingAttempts.delete(cookies[cookieName]);
  pendingAttempts.set(codeVerifier, { state, nonce, timezone, expiresAtMs: Date.now() + stateLifetimeMs });
  setTimeout(() => pendingAttempts.delete(codeVerifier), stateLifetimeMs).unref();
  res.cookie(cookieName, codeVerifier, { ...cookieOptions, maxAge: stateLifetimeMs });

  return client.generateAuthUrl({
    scope: ['openid', 'email', 'profile'], prompt: 'select_account',
    state, nonce, code_challenge: codeChallenge, code_challenge_method: 'S256',
  });
}

export async function consumeGoogleCallback(cookies, query, res) {
  const codeVerifier = cookies[cookieName];
  const attempt = pendingAttempts.get(codeVerifier);
  // Consume before the first await, including for cancellations and failures.
  pendingAttempts.delete(codeVerifier);
  res.clearCookie(cookieName, cookieOptions);

  const { state, code, error } = query;
  if (!attempt || attempt.expiresAtMs <= Date.now() || state !== attempt.state) {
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

  return resolveGoogleSignIn(claims, attempt.timezone);
}
