import { createHash, timingSafeEqual } from 'node:crypto';
import { error } from '../http.js';

const hash = value => createHash('sha256').update(value).digest();

export function requireOrganizer(key) {
  if (key.length < 32) throw new Error('ROUND_ADMIN_KEY must contain at least 32 characters.');
  const expected = hash(`Bearer ${key}`);
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!timingSafeEqual(hash(req.get('Authorization') ?? ''), expected)) {
      return error(res, 401, 'unauthorized', 'Organizer access required.');
    }
    next();
  };
}
