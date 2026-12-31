import { Router, json } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  getCurrentUser, handleGoogleCallback, login, logout, register, startGoogleSignIn,
} from '../controllers/authController.js';
import { requireAuth, requireDatabase } from '../middleware/requireAuth.js';

const router = Router();

function limitAttempts(limit, skipSuccessfulRequests = false) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, error: { message: 'Too many attempts. Try again later.' } },
  });
}

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const parseBody = json({ limit: '8kb' });
router.post('/register', limitAttempts(20), parseBody, requireDatabase, register);
router.post('/login', limitAttempts(10, true), parseBody, requireDatabase, login);
router.get('/me', requireAuth, getCurrentUser);
router.post('/logout', logout);
router.get('/google', limitAttempts(30), startGoogleSignIn);
router.get('/google/callback', limitAttempts(60), handleGoogleCallback);

export default router;
