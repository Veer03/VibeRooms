import { createHash, timingSafeEqual } from 'node:crypto';

/** Hash a guest's private secret before it is stored or compared server-side. */
export function hashGuestSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

/** Constant-time comparison of two hex-encoded secret hashes. */
export function credentialHashesMatch(
  storedHash: string | null | undefined,
  candidateHash: string | null | undefined,
): boolean {
  if (!storedHash || !candidateHash) return false;
  const a = Buffer.from(storedHash, 'hex');
  const b = Buffer.from(candidateHash, 'hex');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}
