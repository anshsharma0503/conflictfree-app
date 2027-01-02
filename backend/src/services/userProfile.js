import User from '../models/User.js';

export function parseTimezone(value) {
  const timezone = typeof value === 'string' ? value.trim() : '';
  // Intl also accepts fixed offsets, which have no daylight-saving rules.
  if (!/^[a-z]/i.test(timezone)) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
    return timezone;
  } catch {
    return null;
  }
}

export function updateTimezone({ id, sessionVersion }, timezone) {
  return User.findOneAndUpdate(
    { _id: id, sessionVersion },
    { $set: { timezone } },
    { returnDocument: 'after' },
  );
}
