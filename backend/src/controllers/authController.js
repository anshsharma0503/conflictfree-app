import { googleEnabled } from '../config.js';
import { isDatabaseUnavailable, isDuplicateKey } from '../databaseErrors.js';
import { unauthorized } from '../middleware/requireAuth.js';
import { retryAfterSeconds } from '../services/accountLinks.js';
import { confirmEmail, requestSignupVerification, requestVerification } from '../services/emailVerification.js';
import { consumeGoogleCallback, createGoogleSignInUrl, googleCallbackPage } from '../services/googleSignIn.js';
import { authenticatePassword, createLocalUser, emailError, passwordError } from '../services/localAccount.js';
import { clearSessionCookie, startSession } from '../services/session.js';
import { parseTimezone, updateTimezone } from '../services/userProfile.js';

function serializeUser({ id, name, email, timezone, emailVerified }) {
  return { id, name, email, timezone, emailVerified };
}

function sessionResponse(user, verification) {
  const result = { success: true, user: serializeUser(user) };
  if (!user.emailVerified) {
    result.verification = verification ?? { retryAfterSeconds: retryAfterSeconds(user.verificationRequests) };
  }
  return result;
}

export async function register(req, res) {
  const { name, email, password, timezone } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    return res.status(400).json({
      success: false, error: { message: 'Enter a name between 1 and 100 characters.' },
    });
  }
  const message = emailError(email) || passwordError(password);
  if (message) return res.status(400).json({ success: false, error: { message } });

  try {
    const user = await createLocalUser({ name, email, password, timezone: parseTimezone(timezone) ?? 'UTC' });
    startSession(res, user);
    const verification = await requestSignupVerification(user.id);
    res.status(201).json(sessionResponse(user, verification));
  } catch (error) {
    if (!isDuplicateKey(error, 'email')) throw error;
    res.status(409).json({
      success: false, error: { message: 'An account with this email already exists.' },
    });
  }
}

export async function login(req, res) {
  const { email, password } = req.body ?? {};
  const message = emailError(email) || passwordError(password);
  if (message) return res.status(400).json({ success: false, error: { message } });

  const user = await authenticatePassword(email, password);
  if (!user) {
    return res.status(401).json({
      success: false, error: { message: 'Incorrect email or password.' },
    });
  }

  startSession(res, user);
  res.json(sessionResponse(user));
}

export function getCurrentUser(req, res) {
  res.json(sessionResponse(req.user));
}

export async function updateCurrentUser(req, res) {
  const timezone = parseTimezone(req.body?.timezone);
  if (!timezone || Object.keys(req.body).length !== 1) {
    return res.status(400).json({
      success: false, error: { message: 'Send only a valid time zone such as Asia/Kolkata.' },
    });
  }
  const user = await updateTimezone(req.user, timezone);
  if (!user) return unauthorized(res);
  res.json(sessionResponse(user));
}

export async function verifyEmail(req, res) {
  const user = await confirmEmail(req.body?.token);
  if (!user) {
    return res.status(400).json({
      success: false, error: { message: 'This verification link is invalid or expired. Request a new one from your dashboard.' },
    });
  }
  res.json({ success: true, user: { id: user.id, emailVerified: true } });
}

export async function resendVerificationEmail(req, res) {
  const verification = await requestVerification(req.user.id);
  if (verification.status === 409) {
    return res.status(409).json({ success: false, error: { message: 'Email already verified.' } });
  }
  if (verification.status === 429 || verification.delivery === 'unavailable') {
    res.set('Retry-After', String(verification.retryAfterSeconds));
    const message = verification.status === 429
      ? 'Please wait before requesting another link.' : 'Verification email is unavailable. Try again later.';
    return res.status(verification.status ?? 503).json({ success: false, error: { message } });
  }
  res.json({ success: true, verification });
}

export function logout(req, res) {
  clearSessionCookie(res);
  res.json({ success: true, googleEnabled: googleEnabled() });
}

export async function startGoogleSignIn(req, res) {
  if (!googleEnabled()) {
    // A sign-in page may still be open after the API configuration changes.
    if (req.accepts('json', 'html') === 'html') {
      return res.redirect(googleCallbackPage + '?error=unavailable');
    }
    return res.status(503).json({ success: false, error: { message: 'Google sign-in is unavailable.' } });
  }
  const timezone = parseTimezone(req.query.timezone) ?? 'UTC';
  const url = await createGoogleSignInUrl(req.cookies, res, timezone);
  res.redirect(url);
}

export async function handleGoogleCallback(req, res) {
  res.set('Referrer-Policy', 'no-referrer');
  try {
    const { user, error } = await consumeGoogleCallback(req.cookies, req.query, res);
    if (error) return res.redirect(googleCallbackPage + '?error=' + error);
    startSession(res, user);
    res.redirect(googleCallbackPage);
  } catch (error) {
    // OAuth errors can contain the authorization code or provider credentials.
    const reason = isDatabaseUnavailable(error) ? 'unavailable' : 'failed';
    res.redirect(googleCallbackPage + '?error=' + reason);
  }
}
