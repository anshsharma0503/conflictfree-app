import cors from 'cors';
import { webOrigins } from '../config.js';

const allowed = webOrigins();

export const credentialedCors = cors({
  origin: allowed,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
});

export function protectWrites(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origin = req.get('Origin');
  const referer = req.get('Referer');
  const site = req.get('Sec-Fetch-Site');

  // Prefer Origin. Some browsers send only a referrer or fetch metadata.
  if (origin !== undefined) {
    if (allowed.includes(origin)) return next();
  } else if (referer !== undefined) {
    if (URL.canParse(referer) && allowed.includes(new URL(referer).origin)) return next();
  } else if (site === 'same-origin' || (!site && !req.get('Cookie'))) {
    // Non-browser requests without ambient credentials may omit all three.
    return next();
  }

  res.status(403).json({ success: false, error: { message: 'Request origin denied.' } });
}
