import { createHash, randomBytes } from 'node:crypto';
import { webOrigins } from '../config.js';
import EmailVerificationToken from '../models/EmailVerificationToken.js';
import User from '../models/User.js';
import { sendEmail } from './mail.js';

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const maxRequestsPerHour = 5;

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function retryAfterSeconds(requests = [], now = Date.now()) {
  if (!requests.length) return 0;
  const nextMinute = requests.at(-1).getTime() + minuteMs;
  const nextHour = requests.length === maxRequestsPerHour ? requests[0].getTime() + hourMs : 0;
  return Math.max(0, Math.ceil((Math.max(nextMinute, nextHour) - now) / 1000));
}

export async function requestVerification(userId) {
  await EmailVerificationToken.init();
  const token = randomBytes(32).toString('base64url');
  const result = await User.db.transaction(async session => {
    const user = await User.findById(userId).session(session);
    if (!user || user.emailVerified) return { status: 409 };
    const now = Date.now();
    const wait = retryAfterSeconds(user.verificationRequests, now);
    if (wait) return { status: 429, retryAfterSeconds: wait };

    // Competing resends write the same user. A retry reads the winning cooldown.
    const requests = [...(user.verificationRequests ?? []), new Date(now)].slice(-maxRequestsPerHour);
    await User.updateOne({ _id: userId }, { verificationRequests: requests }, { session });
    await EmailVerificationToken.updateOne({ user: userId }, {
      email: user.email, tokenHash: hashToken(token), createdAt: new Date(now),
      expiresAt: new Date(now + 24 * hourMs), usedAt: null,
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
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
  return User.db.transaction(async session => {
    const now = new Date();
    const link = await EmailVerificationToken.findOneAndUpdate(
      { tokenHash: hashToken(token), usedAt: null, expiresAt: { $gt: now } },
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
