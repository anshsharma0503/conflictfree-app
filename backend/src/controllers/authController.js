import { googleEnabled } from '../config.js';
import { isDatabaseUnavailable, isDuplicateKey } from '../databaseErrors.js';
import { consumeGoogleCallback, createGoogleSignInUrl, googleCallbackPage } from '../services/googleSignIn.js';
import { authenticatePassword, createLocalUser, credentialsError } from '../services/localAccount.js';
import { clearSessionCookie, startSession } from '../services/session.js';

function serializeUser({ id, name, email, timezone, emailVerified }) {
  return { id, name, email, timezone, emailVerified };
}

function registrationTimezone(value) {
  // Intl also accepts numeric offsets. Registration needs a named zone.
  if (typeof value !== 'string' || !/^[a-z]/i.test(value)) return 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return 'UTC';
  }
}

export async function register(req, res) {
  const { name, email, password, timezone } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    return res.status(400).json({
      success: false, error: { message: 'Enter a name between 1 and 100 characters.' },
    });
  }
  const message = credentialsError(email, password);
  if (message) return res.status(400).json({ success: false, error: { message } });

  try {
    const user = await createLocalUser({ name, email, password, timezone: registrationTimezone(timezone) });
    startSession(res, user);
    res.status(201).json({ success: true, user: serializeUser(user) });
  } catch (error) {
    if (!isDuplicateKey(error, 'email')) throw error;
    res.status(409).json({
      success: false, error: { message: 'An account with this email already exists.' },
    });
  }
}

export async function login(req, res) {
  const { email, password } = req.body ?? {};
  const message = credentialsError(email, password);
  if (message) return res.status(400).json({ success: false, error: { message } });

  const user = await authenticatePassword(email, password);
  if (!user) {
    return res.status(401).json({
      success: false, error: { message: 'Incorrect email or password.' },
    });
  }

  startSession(res, user);
  res.json({ success: true, user: serializeUser(user) });
}

export function getCurrentUser(req, res) {
  res.json({ success: true, user: serializeUser(req.user) });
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
  const timezone = registrationTimezone(req.query.timezone);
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
