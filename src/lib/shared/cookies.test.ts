import { describe, expect, it } from 'bun:test';

import { cookieBag, findCookie, mergeCookies, parseCookies } from '@/lib/shared/cookies';

describe('parseCookies', () => {
  it('parses a multi-cookie Set-Cookie header array (getSetCookie format), dropping attributes', () => {
    const headers = ['sid=12345; Path=/; HttpOnly', 'clal=abcdef; Path=/; Secure'];
    expect([...parseCookies(headers)]).toEqual([
      ['sid', '12345'],
      ['clal', 'abcdef'],
    ]);
  });

  it('parses a cookie-bag string', () => {
    expect([...parseCookies('sid=12345; clal=abcdef')]).toEqual([
      ['sid', '12345'],
      ['clal', 'abcdef'],
    ]);
  });

  it('handles cookie values that contain = signs', () => {
    expect(parseCookies(['data=base64==; Path=/']).get('data')).toBe('base64==');
    expect(parseCookies('data=a=b=c; x=1').get('data')).toBe('a=b=c');
  });

  it('keeps commas inside values and ignores commas in Expires (no corruption)', () => {
    const headers = [
      'sid=12345; Expires=Thu, 01 Jan 2026 00:00:00 GMT; Path=/',
      'clal=abc,def; Expires=Fri, 02 Feb 2026 00:00:00 GMT; Path=/',
    ];
    expect([...parseCookies(headers)]).toEqual([
      ['sid', '12345'],
      ['clal', 'abc,def'],
    ]);
  });

  it('keeps an empty value (cookie deletion) as an empty string', () => {
    const parsed = parseCookies(['gone=; Max-Age=0; Path=/', 'kept=1']);
    expect(parsed.get('gone')).toBe('');
    expect(parsed.get('kept')).toBe('1');
  });

  it('skips entries without a name or without =, in arrays and in bags', () => {
    expect([...parseCookies(['=novalue', 'garbage', 'ok=1; Path=/'])]).toEqual([['ok', '1']]);
    expect([...parseCookies('a=1;; junk; =x; b=2; ')]).toEqual([
      ['a', '1'],
      ['b', '2'],
    ]);
  });

  it('lets a later duplicate win', () => {
    expect(parseCookies(['a=1; Path=/', 'a=2; Path=/']).get('a')).toBe('2');
  });

  it('returns empty map for null, empty string and empty array', () => {
    expect(parseCookies(null).size).toBe(0);
    expect(parseCookies('').size).toBe(0);
    expect(parseCookies([]).size).toBe(0);
  });
});

describe('cookieBag', () => {
  it('formats cookies from an array of Set-Cookie strings, dropping attributes', () => {
    expect(cookieBag(['a=1; Path=/', 'b=2; Expires=Thu, 01 Jan 2026 00:00:00 GMT'])).toBe(
      'a=1; b=2'
    );
  });

  it('normalises a cookie-bag string', () => {
    expect(cookieBag('a=1;   b=2;; junk')).toBe('a=1; b=2');
  });

  it('returns empty string for null and for input with no valid cookies', () => {
    expect(cookieBag(null)).toBe('');
    expect(cookieBag(['garbage'])).toBe('');
  });

  it('keeps empty values', () => {
    expect(cookieBag(['gone=; Max-Age=0'])).toBe('gone=');
  });
});

describe('mergeCookies', () => {
  it('overwrites duplicates in place and appends new cookies', () => {
    const merged = mergeCookies('a=1; b=2', ['b=updated; Path=/', 'c=3; Path=/']);
    expect(merged).toBe('a=1; b=updated; c=3');
  });

  it('handles null existing cookies', () => {
    expect(mergeCookies(null, ['x=1; Path=/'])).toBe('x=1');
  });

  it('handles null new header', () => {
    expect(mergeCookies('a=1', null)).toBe('a=1');
  });

  it('returns empty string when both args are null', () => {
    expect(mergeCookies(null, null)).toBe('');
  });

  it('merges correctly when both args are string arrays', () => {
    expect(mergeCookies(['a=1; Path=/'], ['b=2; Path=/'])).toBe('a=1; b=2');
  });

  it('a Set-Cookie with an empty value overwrites the old value rather than removing it', () => {
    expect(mergeCookies('a=1; b=2', ['a=; Max-Age=0'])).toBe('a=; b=2');
  });
});

describe('findCookie', () => {
  it('finds a specific cookie by name from array', () => {
    expect(findCookie(['foo=bar; Path=/', 'clal=secret_token; Path=/'], 'clal')).toBe(
      'secret_token'
    );
  });

  it('finds a specific cookie by name from string', () => {
    expect(findCookie('foo=bar; clal=secret_token', 'clal')).toBe('secret_token');
  });

  it('matches names exactly (no prefix or case-insensitive match)', () => {
    expect(findCookie('clal2=x; CLAL=y', 'clal')).toBeNull();
  });

  it('returns an empty-valued cookie as "" rather than null', () => {
    expect(findCookie(['clal=; Path=/'], 'clal')).toBe('');
  });

  it('returns null when cookie name is not present', () => {
    expect(findCookie(['foo=bar; Path=/'], 'nonexistent')).toBeNull();
  });

  it('returns null for null header', () => {
    expect(findCookie(null, 'foo')).toBeNull();
  });
});
