import bcrypt from 'bcryptjs';
import isEmail from 'validator/lib/isEmail.js';
import { googleEnabled } from '../config.js';
import { beginGoogleLogin, completeGoogleLogin, googleCallbackPage } from '../services/googleLogin.js';
import User from '../models/User.js';
import { endSession, startSession } from '../services/session.js';

const passwordCost = 12;

function profile({ id, name, email, timezone, emailVerified }) {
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

function credentialsError(email, password) {
  if (typeof email !== 'string' || !isEmail(email.trim())) {
    return 'Enter a valid email address.';
  }
  if (typeof password !== 'string' || !password.trim() || [...password].length < 8) {
    return 'Use a password with at least 8 characters.';
  }
  if (!password.isWellFormed() || bcrypt.truncates(password)) {
    return 'Use a valid password of at most 72 UTF-8 bytes.';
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
    // Wait for the unique email index even on a brand-new database.
    await User.init();
    const user = await User.create({
      name, email,
      passwordHash: await bcrypt.hash(password, passwordCost),
      timezone: registrationTimezone(timezone),
    });

    startSession(res, user);
    res.status(201).json({ success: true, user: profile(user) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    res.status(409).json({
      success: false, error: { message: 'An account with this email already exists.' },
    });
  }
}

export async function login(req, res) {
  const { email, password } = req.body ?? {};
  const message = credentialsError(email, password);
  if (message) return res.status(400).json({ success: false, error: { message } });

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  // Keep the cost of a failed attempt similar even for an unknown address.
  if (!user?.passwordHash) await bcrypt.hash(password, passwordCost);
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({
      success: false, error: { message: 'Incorrect email or password.' },
    });
  }

  startSession(res, user);
  res.json({ success: true, user: profile(user) });
}

export function getCurrentUser(req, res) {
  res.json({ success: true, user: profile(req.user) });
}

export function logout(req, res) {
  endSession(res);
  res.json({ success: true, googleEnabled: googleEnabled() });
}

export async function googleLogin(req, res) {
  if (!googleEnabled()) {
    return res.status(503).json({ success: false, error: { message: 'Google sign-in is unavailable.' } });
  }
  const timezone = registrationTimezone(req.query.timezone);
  const url = await beginGoogleLogin(req, res, timezone);
  res.redirect(url);
}

export async function googleCallback(req, res) {
  res.set('Referrer-Policy', 'no-referrer');
  try {
    const { user, error } = await completeGoogleLogin(req, res);
    if (error) return res.redirect(googleCallbackPage + '?error=' + error);
    startSession(res, user);
    res.redirect(googleCallbackPage);
  } catch {
    // OAuth errors can contain the authorization code or provider credentials.
    res.redirect(googleCallbackPage + '?error=failed');
  }
}
