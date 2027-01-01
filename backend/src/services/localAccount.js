import bcrypt from 'bcryptjs';
import isEmail from 'validator/lib/isEmail.js';
import User from '../models/User.js';

const passwordCost = 12;

export function emailError(email) {
  if (typeof email !== 'string' || !isEmail(email.trim())) {
    return 'Enter a valid email address.';
  }
}

export function passwordError(password) {
  if (typeof password !== 'string' || !password.trim() || [...password].length < 8) {
    return 'Use a password with at least 8 characters.';
  }
  if (!password.isWellFormed() || bcrypt.truncates(password)) {
    return 'Use a valid password of at most 72 UTF-8 bytes.';
  }
}

export function hashPassword(password) {
  return bcrypt.hash(password, passwordCost);
}

export async function createLocalUser({ name, email, password, timezone }) {
  // Wait for the unique email index even on a brand-new database.
  await User.init();
  const passwordHash = await hashPassword(password);
  return User.create({ name, email, passwordHash, timezone });
}

export async function authenticatePassword(email, password) {
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  if (!user?.passwordHash) {
    // Keep failed attempts similarly expensive for unknown and Google-only accounts.
    await hashPassword(password);
    return null;
  }
  return await bcrypt.compare(password, user.passwordHash) ? user : null;
}
