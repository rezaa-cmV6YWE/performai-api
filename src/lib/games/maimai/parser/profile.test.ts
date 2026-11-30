import { describe, expect, it } from 'bun:test';

import { ParseError } from '@/lib/errors';
import {
  parseActiveCollection,
  parseCircle,
  parseProfile,
} from '@/lib/games/maimai/parser/profile';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FULL_PROFILE_HTML = `
  <div class="see_through_block">
    <div class="name_block">PlayerOne</div>
    <img src="https://maimaidx-eng.com/maimai-mobile/img/rating_base_rainbow.png" />
    <div class="rating_block">15234</div>
    <img class="w_112" src="/img/icon/icon_1.png" />
    <div class="trophy_block trophy_Rainbow">Master of Maimai</div>
    <div class="p_l_10 f_l f_14">×42</div>
    <div class="t_r f_12">play count of current version: 150 maimaiDX total play count: 1,234</div>
    <img class="h_35 f_l" src="/img/course/1.png" />
    <img class="h_35 f_l" src="/img/class/1.png" />
  </div>
`;

// ---------------------------------------------------------------------------
// parseProfile
// ---------------------------------------------------------------------------

describe('parseProfile — happy path', () => {
  it('parses player name', () => {
    const profile = parseProfile(FULL_PROFILE_HTML, 'intl');
    expect(profile.name).toBe('PlayerOne');
  });

  it('parses numeric rating', () => {
    const profile = parseProfile(FULL_PROFILE_HTML, 'intl');
    expect(profile.rating.value).toBe(15234);
  });

  it('parses title text and rainbow type', () => {
    const profile = parseProfile(FULL_PROFILE_HTML, 'intl');
    expect(profile.title.value).toBe('Master of Maimai');
    expect(profile.title.type).toBe('rainbow');
  });

  it('parses star count', () => {
    expect(parseProfile(FULL_PROFILE_HTML, 'intl').stars).toBe(42);
  });

  it('parses version and total play counts (with comma-formatted numbers)', () => {
    const { versionPlayCount, totalPlayCount } = parseProfile(FULL_PROFILE_HTML, 'intl').playCount;
    expect(versionPlayCount).toBe(150);
    expect(totalPlayCount).toBe(1234);
  });

  it('resolves icon URL relative to the intl server origin', () => {
    const profile = parseProfile(FULL_PROFILE_HTML, 'intl');
    expect(profile.icon).toBe('https://maimaidx-eng.com/img/icon/icon_1.png');
  });

  it('parses the rating plate image next to the rating', () => {
    expect(parseProfile(FULL_PROFILE_HTML, 'intl').rating.color).toBe(
      'https://maimaidx-eng.com/maimai-mobile/img/rating_base_rainbow.png'
    );
  });

  it('parses course and class rank images in order, resolved against the server origin', () => {
    const profile = parseProfile(FULL_PROFILE_HTML, 'intl');
    expect(profile.courseRank).toBe('https://maimaidx-eng.com/img/course/1.png');
    expect(profile.classRank).toBe('https://maimaidx-eng.com/img/class/1.png');
  });

  it('builds the title plate URL from the title type', () => {
    expect(parseProfile(FULL_PROFILE_HTML, 'intl').title.typeUrl).toBe(
      'https://maimaidx-eng.com/maimai-mobile/img/trophy_rainbow.png'
    );
  });

  it('keeps absolute image URLs as they are', () => {
    const html = FULL_PROFILE_HTML.replace(
      '/img/icon/icon_1.png',
      'https://cdn.example.com/icon_1.png'
    );
    expect(parseProfile(html, 'intl').icon).toBe('https://cdn.example.com/icon_1.png');
  });
});

const minimalHtml = (extra = '') => `
  <div class="see_through_block">
    <div class="name_block">P</div>
    <div class="rating_block">1234</div>
    ${extra}
  </div>
`;

describe('parseProfile — optional and malformed fields', () => {
  it('returns null for every optional field that is absent', () => {
    expect(parseProfile(minimalHtml(), 'intl')).toEqual({
      name: 'P',
      rating: { value: 1234, color: null },
      icon: null,
      title: { value: null, typeUrl: null, type: null },
      stars: null,
      playCount: { versionPlayCount: null, totalPlayCount: null },
      courseRank: null,
      classRank: null,
    });
  });

  it('returns a null name for a blank name block', () => {
    const html = FULL_PROFILE_HTML.replace('PlayerOne', '   ');
    expect(parseProfile(html, 'intl').name).toBeNull();
  });

  it('accepts a lowercase "x" star multiplier', () => {
    const html = minimalHtml('<div class="p_l_10 f_l f_14">x7</div>');
    expect(parseProfile(html, 'intl').stars).toBe(7);
  });

  it('returns null stars when the star text has no multiplier', () => {
    const html = minimalHtml('<div class="p_l_10 f_l f_14">none</div>');
    expect(parseProfile(html, 'intl').stars).toBeNull();
  });

  it('parses play counts written with full-width colons', () => {
    const html = minimalHtml(
      '<div class="t_r f_12">play count of current version：25 maimaiDX total play count：3,456</div>'
    );
    expect(parseProfile(html, 'intl').playCount).toEqual({
      versionPlayCount: 25,
      totalPlayCount: 3456,
    });
  });

  it('parses one play count when the other is missing', () => {
    const html = minimalHtml('<div class="t_r f_12">maimaiDX total play count: 99</div>');
    expect(parseProfile(html, 'intl').playCount).toEqual({
      versionPlayCount: null,
      totalPlayCount: 99,
    });
  });

  it('keeps a title type of null when the trophy class is unknown', () => {
    const html = minimalHtml('<div class="trophy_block">Plain</div>');
    expect(parseProfile(html, 'intl').title).toEqual({
      value: 'Plain',
      typeUrl: null,
      type: null,
    });
  });
});

const makeTitleVariantHtml = (trophyClass: string) => `
    <div class="see_through_block">
      <div class="name_block">P</div>
      <div class="rating_block">0</div>
      <div class="trophy_block ${trophyClass}">Title</div>
      <div class="p_l_10 f_l f_14">×0</div>
      <div class="t_r f_12"></div>
    </div>
  `;

describe('parseProfile — title type variants', () => {
  it('parses gold title', () => {
    expect(parseProfile(makeTitleVariantHtml('trophy_Gold'), 'intl').title.type).toBe('gold');
  });

  it('parses silver title', () => {
    expect(parseProfile(makeTitleVariantHtml('trophy_Silver'), 'intl').title.type).toBe('silver');
  });

  it('parses bronze title', () => {
    expect(parseProfile(makeTitleVariantHtml('trophy_Bronze'), 'intl').title.type).toBe('bronze');
  });

  it('parses normal title', () => {
    expect(parseProfile(makeTitleVariantHtml('trophy_Normal'), 'intl').title.type).toBe('normal');
  });

  it('returns null type for unrecognized trophy class', () => {
    expect(parseProfile(makeTitleVariantHtml('trophy_Unknown'), 'intl').title.type).toBeNull();
  });
});

function parseError(fn: () => unknown): ParseError {
  try {
    fn();
  } catch (err) {
    if (err instanceof ParseError) return err;
    throw err;
  }
  throw new Error('expected ParseError, nothing was thrown');
}

describe('parseProfile — error cases', () => {
  it('throws ParseError when .see_through_block is missing', () => {
    const err = parseError(() => parseProfile('<div>no block</div>', 'intl'));
    expect(err.code).toBe('PARSE_ERROR');
    expect(err.message).toBe('player page did not contain expected profile content');
  });

  it('throws ParseError when .name_block is missing', () => {
    const html = `
      <div class="see_through_block">
        <div class="rating_block">100</div>
        <div class="t_r f_12"></div>
      </div>
    `;
    expect(parseError(() => parseProfile(html, 'intl')).message).toBe(
      'could not find .name_block in player data'
    );
  });

  it('throws ParseError when .rating_block is missing', () => {
    const html = `
      <div class="see_through_block">
        <div class="name_block">P</div>
        <div class="t_r f_12"></div>
      </div>
    `;
    expect(parseError(() => parseProfile(html, 'intl')).message).toBe(
      'could not find .rating_block in player data'
    );
  });

  it('throws ParseError when rating is not a valid number', () => {
    const html = `
      <div class="see_through_block">
        <div class="name_block">P</div>
        <div class="rating_block">N/A</div>
        <div class="t_r f_12"></div>
      </div>
    `;
    expect(parseError(() => parseProfile(html, 'intl')).message).toBe('invalid rating format: N/A');
  });

  it('throws ParseError when rating is negative', () => {
    const html = FULL_PROFILE_HTML.replace('15234', '-5');
    expect(parseError(() => parseProfile(html, 'intl')).message).toBe('invalid rating format: -5');
  });
});

describe('parseProfile — jp server', () => {
  it('resolves icon URL relative to the jp server origin', () => {
    const html = `
      <div class="see_through_block">
        <div class="name_block">P</div>
        <div class="rating_block">0</div>
        <img class="w_112" src="/img/icon/icon_1.png" />
        <div class="t_r f_12"></div>
      </div>
    `;
    const profile = parseProfile(html, 'jp');
    expect(profile.icon).toBe('https://maimaidx.jp/img/icon/icon_1.png');
  });
});

// ---------------------------------------------------------------------------
// parseActiveCollection
// ---------------------------------------------------------------------------

describe('parseActiveCollection', () => {
  it('returns the resolved absolute URL of the active nameplate', () => {
    const html = `
      <div class="town_block m_15 p_15 t_l">
        <img class="w_396 m_r_10" src="/img/nameplate/plate_1.png" />
      </div>
    `;
    expect(parseActiveCollection(html, 'intl')).toBe(
      'https://maimaidx-eng.com/img/nameplate/plate_1.png'
    );
  });

  it('returns the resolved URL for the jp server', () => {
    const html = `
      <div class="town_block m_15 p_15 t_l">
        <img class="w_396 m_r_10" src="/img/nameplate/plate_2.png" />
      </div>
    `;
    expect(parseActiveCollection(html, 'jp')).toBe('https://maimaidx.jp/img/nameplate/plate_2.png');
  });

  it('throws ParseError when town_block container is missing', () => {
    const err = parseError(() => parseActiveCollection('<div>no block</div>', 'intl'));
    expect(err.message).toBe('collection page did not contain expected content');
  });

  it('throws ParseError when the active collection image is missing', () => {
    const html = `<div class="town_block m_15 p_15 t_l"></div>`;
    expect(parseError(() => parseActiveCollection(html, 'intl')).message).toBe(
      'could not find active collection image in collections data'
    );
  });

  it('returns null when the active collection image has no src', () => {
    const html = `<div class="town_block m_15 p_15 t_l"><img class="w_396 m_r_10" /></div>`;
    expect(parseActiveCollection(html, 'intl')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// parseCircle
// ---------------------------------------------------------------------------

describe('parseCircle', () => {
  it('parses the circle name and resolves the class badge URL', () => {
    const html = `
      <div class="circle_profile_circle_name"> Night Owls </div>
      <div class="circle_profile_class"><img src="/img/circle/class_3.png" /></div>
    `;
    expect(parseCircle(html, 'intl')).toEqual({
      name: 'Night Owls',
      class: 'https://maimaidx-eng.com/img/circle/class_3.png',
    });
  });

  it('resolves the class badge against the jp origin', () => {
    const html = `<div class="circle_profile_class"><img src="/img/circle/class_1.png" /></div>`;
    expect(parseCircle(html, 'jp')).toMatchObject({
      class: 'https://maimaidx.jp/img/circle/class_1.png',
    });
  });

  it('returns nulls (not an error) when the player has no circle', () => {
    expect(parseCircle('<div>no circle</div>', 'intl')).toEqual({ name: null, class: null });
  });

  it('returns a null name for a blank name block', () => {
    const html = `<div class="circle_profile_circle_name">  </div>`;
    expect(parseCircle(html, 'intl')).toMatchObject({ name: null });
  });
});
