import isEmail from 'validator/lib/isEmail.js';
import { isDuplicateKey } from '../databaseErrors.js';
import User from '../models/User.js';
import { requestSignupVerification } from './emailVerification.js';

export async function resolveGoogleSignIn(claims, timezone) {
  const googleId = claims.sub;
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (typeof googleId !== 'string' || !googleId.trim() || !isEmail(email)) {
    return { error: 'failed' };
  }
  if (claims.email_verified !== true) return { error: 'unverified' };

  await User.init();
  const linked = await User.findOne({ googleId });
  if (linked) return linked.email === email ? { user: linked } : { error: 'conflict' };

  // Google may have verified a third-party mailbox only when the account was created.
  const isGoogleHosted = email.endsWith('@gmail.com') || Boolean(claims.hd);
  try {
    if (isGoogleHosted) {
      const user = await User.findOneAndUpdate(
        { email, emailVerified: true, googleId: { $exists: false } },
        { $set: { googleId } },
        { returnDocument: 'after' },
      );
      if (user) return { user };
    }

    const name = typeof claims.name === 'string' ? claims.name.trim() : '';
    const user = await User.create({
      googleId, email, name: (name || email).slice(0, 100), timezone, emailVerified: isGoogleHosted,
    });
    if (!user.emailVerified) await requestSignupVerification(user.id);
    return { user };
  } catch (error) {
    // Unique indexes also protect against simultaneous attempts to link different identities.
    if (isDuplicateKey(error, 'email', 'googleId')) return { error: 'conflict' };
    throw error;
  }
}
