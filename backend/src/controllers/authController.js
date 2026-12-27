import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import isEmail from 'validator/lib/isEmail.js';
import User from '../models/User.js';
import { startSession } from '../services/session.js';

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

function validationError({ name, email, password }) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    return 'Enter a name between 1 and 100 characters.';
  }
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
  res.set('Cache-Control', 'no-store');
  const message = validationError(req.body ?? {});
  if (message) return res.status(400).json({ success: false, error: { message } });
  if (User.db.readyState !== mongoose.STATES.connected) {
    return res.status(503).json({ success: false, error: { message: 'Database unavailable. Try again.' } });
  }

  const { name, email, password, timezone } = req.body;
  try {
    // Wait for the unique email index even on a brand-new database.
    await User.init();
    const user = await User.create({
      name, email,
      passwordHash: await bcrypt.hash(password, 12),
      timezone: registrationTimezone(timezone),
    });

    startSession(res, user);
    res.status(201).json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone: user.timezone,
        emailVerified: user.emailVerified,
      },
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    res.status(409).json({
      success: false, error: { message: 'An account with this email already exists.' },
    });
  }
}
