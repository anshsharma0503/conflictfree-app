import { googleEnabled } from '../config.js';
import { emailError, passwordError } from '../services/localAccount.js';
import { isResetLinkValid, requestPasswordReset, resetPassword } from '../services/passwordReset.js';
import { clearSessionCookie } from '../services/session.js';

export function forgotPassword(req, res) {
  const email = req.body?.email;
  const message = emailError(email);
  if (message) return res.status(400).json({ success: false, error: { message } });

  // Respond before lookup so neither timing nor the response reveals account type.
  res.json({ success: true, message: 'If an account exists for this email, check your inbox for sign-in instructions.' });
  requestPasswordReset(email).catch(() => console.warn('Password recovery request unavailable.'));
}

export async function getResetStatus(req, res) {
  const token = req.get('X-Reset-Token') ?? req.query.token;
  res.json({ success: true, valid: await isResetLinkValid(token) });
}

export async function changePassword(req, res) {
  const { token, password, confirmPassword } = req.body ?? {};
  const message = passwordError(password) || (password !== confirmPassword && 'Passwords do not match.');
  if (message) return res.status(400).json({ success: false, error: { message } });

  if (!await resetPassword(token, password)) {
    return res.status(400).json({
      success: false, error: { code: 'INVALID_RESET_LINK', message: 'This password reset link is invalid or expired.' },
    });
  }
  clearSessionCookie(res);
  res.json({ success: true, googleEnabled: googleEnabled(), message: 'Password changed. Sign in with your new password.' });
}
