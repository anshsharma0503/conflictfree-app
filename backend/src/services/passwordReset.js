import { webOrigins } from '../config.js';
import EmailVerificationToken from '../models/EmailVerificationToken.js';
import PasswordResetToken from '../models/PasswordResetToken.js';
import User from '../models/User.js';
import { createLinkToken, hashLinkToken, recentRequests, retryAfterSeconds } from './accountLinks.js';
import { hashPassword } from './localAccount.js';
import { sendEmail } from './mail.js';

const resetLifetimeMinutes = 30;

export async function requestPasswordReset(address) {
  const email = address.trim().toLowerCase();
  await PasswordResetToken.init();
  const request = await User.db.transaction(async session => {
    const user = await User.findOne({ email }).select('+passwordHash').session(session);
    const now = Date.now();
    if (!user || retryAfterSeconds(user.passwordResetRequests, now)) return;

    // Concurrent requests contend on the same user, even before the first link exists.
    const requests = recentRequests(user.passwordResetRequests, now);
    await User.updateOne({ _id: user.id }, { passwordResetRequests: requests }, { session });

    const token = user.passwordHash ? createLinkToken() : null;
    const purpose = token ? 'reset' : 'google_notice';
    await PasswordResetToken.updateOne({ user: user.id, purpose }, {
      email, createdAt: new Date(now), usedAt: null,
      expiresAt: new Date(now + resetLifetimeMinutes * 60_000),
      ...(token && { tokenHash: hashLinkToken(token) }),
    }, { session, upsert: true });
    return { token };
  });

  if (!request) return;
  if (!request.token) {
    return sendEmail({
      to: email, subject: 'Signing in to ConflictFree',
      text: 'This account uses Google sign-in. Choose Sign in with Google on the sign-in page. If you didn’t request help, ignore this email.',
    });
  }
  const url = webOrigins()[0] + '/reset-password#token=' + request.token;
  return sendEmail({
    to: email, subject: 'Reset your ConflictFree password',
    text: `Choose a new password within ${resetLifetimeMinutes} minutes:\n\n${url}\n\nIf you didn’t request this, ignore this email.`,
  });
}

function activeLink(tokenHash, now) {
  return { tokenHash, purpose: 'reset', usedAt: null, expiresAt: { $gt: now } };
}

function linkedAccount(link) {
  return { _id: link.user, email: link.email, passwordHash: { $type: 'string' } };
}

export async function isResetLinkValid(token) {
  const tokenHash = hashLinkToken(token);
  if (!tokenHash) return false;
  const link = await PasswordResetToken.findOne(activeLink(tokenHash, new Date()));
  return Boolean(link && await User.exists(linkedAccount(link)));
}

export async function resetPassword(token, password) {
  const tokenHash = hashLinkToken(token);
  if (!tokenHash || !await PasswordResetToken.exists(activeLink(tokenHash, new Date()))) return false;
  const passwordHash = await hashPassword(password);

  // Check validity again after hashing and on every transaction retry.
  const email = await User.db.transaction(async session => {
    const now = new Date();
    const link = await PasswordResetToken.findOneAndUpdate(
      activeLink(tokenHash, now), { usedAt: now }, { session },
    );
    if (!link) return;
    const result = await User.updateOne(linkedAccount(link), {
      $set: { passwordHash, emailVerified: true },
      $inc: { sessionVersion: 1 },
      $unset: { verificationRequests: 1 },
    }, { session });
    if (!result.matchedCount) {
      await session.abortTransaction();
      return;
    }
    await EmailVerificationToken.deleteOne({ user: link.user }, { session });
    return link.email;
  });
  if (!email) return false;

  // A mail outage cannot undo a committed password change.
  sendEmail({
    to: email, subject: 'Your ConflictFree password changed',
    text: 'Your password changed and all sessions were signed out. If this wasn’t you, use Forgot password immediately and secure your email account.',
  }).catch(() => console.warn('Password change notice unavailable.'));
  return true;
}
