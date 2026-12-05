import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test';

import { AuthError } from '@/lib/errors';
import { openPhotoLink, photoLink, photoLinkKey } from '@/lib/games/maimai/photo-link';

const SECRET = 'test-secret-0123456789abcdef0123456789';
const PHOTO_ID = '4cf49e3f34a042f2a4c24a7ea7574fa8';
const NOW = new Date('2026-12-05T12:00:00Z');

const tokenOf = (link: string) => new URL(link, 'http://localhost').searchParams.get('token') ?? '';

function caught(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  throw new Error('expected a throw');
}

let savedSecret: string | undefined;

beforeEach(() => {
  savedSecret = process.env.PHOTO_URL_SECRET;
  process.env.PHOTO_URL_SECRET = SECRET;
  setSystemTime(NOW);
});

afterEach(() => {
  if (savedSecret === undefined) delete process.env.PHOTO_URL_SECRET;
  else process.env.PHOTO_URL_SECRET = savedSecret;
  setSystemTime();
});

describe('photoLink / openPhotoLink', () => {
  it('builds a relative link whose token opens to the session, without clal', () => {
    const link = photoLink('clal=long-lived; _t=session; userId=42', PHOTO_ID);

    expect(link).toMatch(new RegExp(`^/v1/intl/maimai/album/${PHOTO_ID}\\?token=[A-Za-z0-9_-]+$`));
    expect(openPhotoLink(tokenOf(link), PHOTO_ID)).toBe('_t=session; userId=42');
  });

  it('does not reveal the cookies in the link', () => {
    const link = photoLink('_t=very-secret-session; userId=42', PHOTO_ID);
    expect(link).not.toContain('very-secret-session');
    expect(Buffer.from(tokenOf(link), 'base64url').toString('latin1')).not.toContain(
      'very-secret-session'
    );
  });

  it('opens until the hour is up, then rejects the link as expired', () => {
    const token = tokenOf(photoLink('_t=s', PHOTO_ID));

    setSystemTime(new Date(NOW.getTime() + 3599_000));
    expect(openPhotoLink(token, PHOTO_ID)).toBe('_t=s');

    setSystemTime(new Date(NOW.getTime() + 3600_000));
    const err = caught(() => openPhotoLink(token, PHOTO_ID));
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).message).toContain('expired');
  });

  it('rejects a token used for another photo', () => {
    const token = tokenOf(photoLink('_t=s', PHOTO_ID));
    expect(caught(() => openPhotoLink(token, 'ffffffffffffffffffffffffffffffff'))).toBeInstanceOf(
      AuthError
    );
  });

  it('rejects a token sealed under another secret', () => {
    const token = tokenOf(photoLink('_t=s', PHOTO_ID));
    process.env.PHOTO_URL_SECRET = 'another-secret-0123456789abcdef012345';
    expect(caught(() => openPhotoLink(token, PHOTO_ID))).toBeInstanceOf(AuthError);
  });

  it.each([
    ['empty', () => ''],
    ['garbage', () => 'not-a-token'],
    ['truncated tag', (token: string) => token.slice(0, -8)],
    [
      'one flipped ciphertext byte',
      (token: string) => {
        const raw = Buffer.from(token, 'base64url');
        raw[14] ^= 1;
        return raw.toString('base64url');
      },
    ],
    [
      'one flipped tag byte',
      (token: string) => {
        const raw = Buffer.from(token, 'base64url');
        raw[raw.length - 1] ^= 1;
        return raw.toString('base64url');
      },
    ],
  ])('rejects a %s token with AuthError', (_case, forge) => {
    const token = tokenOf(photoLink('_t=s', PHOTO_ID));
    expect(caught(() => openPhotoLink(forge(token), PHOTO_ID))).toBeInstanceOf(AuthError);
  });

  it.each([
    ['unset', undefined],
    ['shorter than 32 characters', 'short-secret'],
  ])('fails as misconfiguration, not AuthError, when the secret is %s', (_case, secret) => {
    if (secret === undefined) delete process.env.PHOTO_URL_SECRET;
    else process.env.PHOTO_URL_SECRET = secret;

    for (const run of [photoLinkKey, () => photoLink('_t=s', PHOTO_ID)]) {
      const err = caught(run);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(AuthError);
      expect((err as Error).message).toContain('PHOTO_URL_SECRET');
    }
  });
});
