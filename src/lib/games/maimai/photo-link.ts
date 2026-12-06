import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

import { AuthError } from '@/lib/errors';
import { parseCookies } from '@/lib/shared/cookies';

export const PHOTO_LINK_TTL_SECONDS = 60 * 60;

const MIN_SECRET_LENGTH = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
// Binds tokens to this use: a token sealed for anything else under the same key fails to open.
const AAD = Buffer.from('maimai-album-photo-link-v1');

interface PhotoLinkPayload {
  /** Session cookies (`clal` stripped). */
  s: string;
  /** Photo id the link is for. */
  p: string;
  /** Expiry, epoch seconds. */
  e: number;
}

/** AES-256-GCM key derived from `PHOTO_URL_SECRET`; throws when it is unset or too short. */
export function photoLinkKey(): Buffer {
  const secret = process.env.PHOTO_URL_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `PHOTO_URL_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters (e.g. \`openssl rand -base64 32\`)`
    );
  }
  return createHash('sha256').update(secret).digest();
}

/**
 * Relative URL serving one album photo with `session` for PHOTO_LINK_TTL_SECONDS, usable as a
 * plain `<img src>`. The token is encrypted, so the link does not reveal the cookies, but anyone
 * holding it can load that photo until it expires.
 */
export function photoLink(session: string, photoId: string): string {
  // The long-lived clal token stays out: the link only needs the current session.
  const cookies = Array.from(parseCookies(session))
    .filter(([name]) => name !== 'clal')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  const payload: PhotoLinkPayload = {
    s: cookies,
    p: photoId,
    e: Math.floor(Date.now() / 1000) + PHOTO_LINK_TTL_SECONDS,
  };

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', photoLinkKey(), iv);
  cipher.setAAD(AAD);
  const sealed = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  const token = Buffer.concat([iv, sealed, cipher.getAuthTag()]).toString('base64url');
  return `/v1/intl/maimai/album/${photoId}?token=${token}`;
}

/** The session sealed in a photo link token; AuthError when forged, for another photo, or expired. */
export function openPhotoLink(token: string, photoId: string): string {
  const key = photoLinkKey();
  let payload: PhotoLinkPayload;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < IV_BYTES + TAG_BYTES) throw new Error('token too short');
    // authTagLength rejects truncated tags, which GCM would otherwise accept.
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, IV_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(AAD);
    decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
    const plain = Buffer.concat([
      decipher.update(raw.subarray(IV_BYTES, raw.length - TAG_BYTES)),
      decipher.final(),
    ]);
    payload = JSON.parse(plain.toString('utf8'));
  } catch {
    throw new AuthError('invalid photo link');
  }

  if (payload.p !== photoId) throw new AuthError('invalid photo link');
  if (payload.e <= Date.now() / 1000) {
    throw new AuthError('photo link expired; request the album again');
  }
  return payload.s;
}
