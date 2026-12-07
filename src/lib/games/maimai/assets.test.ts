import { describe, expect, it } from 'bun:test';

import {
  getFcImageUrl,
  getFsImageUrl,
  getIconUrl,
  getJacketUrl,
  getRatingBadgeUrl,
} from '@/lib/games/maimai/assets';

// ---------------------------------------------------------------------------
// getJacketUrl
// ---------------------------------------------------------------------------

describe('getJacketUrl', () => {
  it('builds a full URL for a jacket filename', () => {
    expect(getJacketUrl('garakuta.png')).toBe(
      'https://maimaidx-eng.com/maimai-mobile/img/Music/garakuta.png'
    );
  });

  it('returns null for undefined', () => {
    expect(getJacketUrl(undefined)).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(getJacketUrl('')).toBeNull();
  });

  it('returns an absolute jacket URL (zetaraku fallback) unchanged', () => {
    const url = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover/abc.png';
    expect(getJacketUrl(url)).toBe(url);
  });
});

// ---------------------------------------------------------------------------
// getIconUrl
// ---------------------------------------------------------------------------

describe('getIconUrl', () => {
  it('builds a full icon URL', () => {
    expect(getIconUrl('fc')).toBe('https://maimaidx-eng.com/maimai-mobile/img/music_icon_fc.png');
  });

  it('returns null for undefined', () => {
    expect(getIconUrl(undefined)).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(getIconUrl('')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getFcImageUrl
// ---------------------------------------------------------------------------

const IMG = 'https://maimaidx-eng.com/maimai-mobile/img';

describe('getFcImageUrl', () => {
  it.each([
    ['ap+', 'music_icon_app.png'],
    ['ap', 'music_icon_ap.png'],
    ['fc+', 'music_icon_fcp.png'],
    ['fc', 'music_icon_fc.png'],
  ] as const)('%s → %s', (fc, file) => {
    expect(getFcImageUrl(fc)).toBe(`${IMG}/${file}`);
  });

  it('returns null for null, "none" and unknown values', () => {
    expect(getFcImageUrl(null)).toBeNull();
    expect(getFcImageUrl('none')).toBeNull();
    expect(getFcImageUrl('unknown')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getFsImageUrl
// ---------------------------------------------------------------------------

describe('getFsImageUrl', () => {
  it.each([
    ['fdx+', 'music_icon_fdxp.png'],
    ['fdx', 'music_icon_fdx.png'],
    ['fs+', 'music_icon_fsp.png'],
    ['fs', 'music_icon_fs.png'],
    ['sync', 'music_icon_sync.png'],
  ] as const)('%s → %s', (fs, file) => {
    expect(getFsImageUrl(fs)).toBe(`${IMG}/${file}`);
  });

  it('returns null for null, "none" and unknown values', () => {
    expect(getFsImageUrl(null)).toBeNull();
    expect(getFsImageUrl('none')).toBeNull();
    expect(getFsImageUrl('unknown')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getRatingBadgeUrl
// ---------------------------------------------------------------------------

describe('getRatingBadgeUrl', () => {
  it('returns the kiwami badge from 16000 on version >= 26 (CiRCLE PLUS)', () => {
    expect(getRatingBadgeUrl(16200, 26)).toBe(`${IMG}/rating_kiwami.png`);
    expect(getRatingBadgeUrl(16000, 26)).toBe(`${IMG}/rating_kiwami.png`);
    expect(getRatingBadgeUrl(16000, 27)).toBe(`${IMG}/rating_kiwami.png`);
  });

  it('does NOT return kiwami below 16000 or on versions < 26', () => {
    expect(getRatingBadgeUrl(15999, 26)).toBe(`${IMG}/rating_rainbow.png`);
    expect(getRatingBadgeUrl(16200, 25)).toBe(`${IMG}/rating_rainbow.png`);
    expect(getRatingBadgeUrl(16200, 20)).toBe(`${IMG}/rating_rainbow.png`);
  });

  // Lower bound of each tier, and one rating point below it (falls into the tier beneath).
  it.each([
    [15000, 'rainbow'],
    [14999, 'platinum'],
    [14500, 'platinum'],
    [14499, 'gold'],
    [14000, 'gold'],
    [13999, 'silver'],
    [13000, 'silver'],
    [12999, 'bronze'],
    [12000, 'bronze'],
    [11999, 'purple'],
    [10000, 'purple'],
    [9999, 'red'],
    [7000, 'red'],
    [6999, 'orange'],
    [4000, 'orange'],
    [3999, 'green'],
    [2000, 'green'],
    [1999, 'blue'],
    [1, 'blue'],
  ] as const)('rating %i → %s', (rating, name) => {
    expect(getRatingBadgeUrl(rating, 26)).toBe(`${IMG}/rating_${name}.png`);
  });

  it('returns null for rating 0', () => {
    expect(getRatingBadgeUrl(0, 26)).toBeNull();
  });
});
