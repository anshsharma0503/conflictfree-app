import { createHash, randomBytes } from 'node:crypto';

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const maxRequestsPerHour = 5;

export function createLinkToken() {
  return randomBytes(32).toString('base64url');
}

export function hashLinkToken(token) {
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
  return createHash('sha256').update(token).digest('hex');
}

export function retryAfterSeconds(requests = [], now = Date.now()) {
  if (!requests.length) return 0;
  const nextMinute = requests.at(-1).getTime() + minuteMs;
  const nextHour = requests.length === maxRequestsPerHour ? requests[0].getTime() + hourMs : 0;
  return Math.max(0, Math.ceil((Math.max(nextMinute, nextHour) - now) / 1000));
}

export function recentRequests(requests = [], now) {
  return [...requests, new Date(now)].slice(-maxRequestsPerHour);
}
