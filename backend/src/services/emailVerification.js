import { webOrigins } from '../config.js';
import EmailVerificationToken from '../models/EmailVerificationToken.js';
import User from '../models/User.js';
import { createLinkToken, hashLinkToken, recentRequests, retryAfterSeconds } from './accountLinks.js';
import { sendEmail } from './mail.js';

const verificationLifetimeMs = 24 * 60 * 60 * 1000;

export async function requestVerification(userId) {
  await EmailVerificationToken.init();
  const token = createLinkToken();
  const result = await User.db.transaction(async session => {
    const user = await User.findById(userId).session(session);
    if (!user || user.emailVerified) return { status: 409 };
    const now = Date.now();
    const wait = retryAfterSeconds(user.verificationRequests, now);
    if (wait) return { status: 429, retryAfterSeconds: wait };

    // Competing resends write the same user. A retry reads the winning cooldown.
    const requests = recentRequests(user.verificationRequests, now);
    await User.updateOne({ _id: userId }, { verificationRequests: requests }, { session });
    await EmailVerificationToken.updateOne({ user: userId }, {
      email: user.email, tokenHash: hashLinkToken(token), createdAt: new Date(now),
      expiresAt: new Date(now + verificationLifetimeMs), usedAt: null,
    }, { session, upsert: true });
    return { email: user.email, retryAfterSeconds: retryAfterSeconds(requests, now) };
  });
  if (result.status) return result;

  // Never send inside the transaction. The driver can run its callback more than once.
  const url = webOrigins()[0] + '/verify-email#token=' + token;
  let delivery;
  try {
    delivery = await sendEmail({
      to: result.email,
      subject: 'Verify your ConflictFree email',
      text: `Open this link to confirm your email within 24 hours:\n\n${url}\n\nIf you didn’t request it, ignore this message.`,
    });
  } catch {
    delivery = 'unavailable';
  }
  return { delivery, retryAfterSeconds: result.retryAfterSeconds };
}

// Failure to issue the first link must not undo a successful signup.
export async function requestSignupVerification(userId) {
  try {
    return await requestVerification(userId);
  } catch {
    return { delivery: 'unavailable', retryAfterSeconds: 0 };
  }
}

export async function confirmEmail(token) {
  const tokenHash = hashLinkToken(token);
  if (!tokenHash) return null;
  return User.db.transaction(async session => {
    const now = new Date();
    const link = await EmailVerificationToken.findOneAndUpdate(
      { tokenHash, usedAt: null, expiresAt: { $gt: now } },
      { usedAt: now }, { session },
    );
    if (!link) return null;
    const user = await User.findOneAndUpdate(
      { _id: link.user, email: link.email, emailVerified: false },
      { $set: { emailVerified: true }, $unset: { verificationRequests: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!user) await session.abortTransaction();
    return user;
  });
}
