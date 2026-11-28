import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
export const tokenHash = token => createHash('sha256').update(token).digest('hex');

export async function hashCode(code) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(code, salt, 64)).toString('hex');
}

export async function verifyCode(code, stored) {
  const [salt, hex] = stored.split(':');
  return timingSafeEqual(await derive(code, salt, 64), Buffer.from(hex, 'hex'));
}
