import { describe, expect, it } from 'bun:test';

import { parseAlbumPhotos } from '@/lib/games/maimai/parser/album';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const PHOTO_ID = '4cf49e3f34a042f2a4c24a7ea7574fa8';
const DIVIDER = 'https://maimaidx-eng.com/maimai-mobile//img/line_01.png';

/** One album block; `null` omits that part. */
function makeAlbumBlock({
  venue = 'Round1 Arcade',
  time = '2026/12/01 21:34',
  difficulty = 'music_master_score_back',
  icon = 'https://maimaidx-eng.com/maimai-mobile/img/music_dx.png',
  name = 'Garakuta   Doll Play',
  divider = null,
  image = `https://maimaidx-eng.com/maimai-mobile/img/photo/user/${PHOTO_ID}`,
}: {
  venue?: string | null;
  time?: string | null;
  difficulty?: string;
  icon?: string | null;
  name?: string | null;
  divider?: string | null;
  image?: string | null;
} = {}): string {
  const iconImg = icon === null ? '' : `<img class="music_kind_icon" src="${icon}">`;
  return `
    <div class="m_10 p_5 f_0">
      ${venue === null ? '' : `<div class="see_through_block">${venue}</div>`}
      ${time === null ? '' : `<div class="block_info">${time}</div>`}
      <div class="p_r ${difficulty}">${iconImg}</div>
      ${name === null ? '' : `<div class="black_block">${name}</div>`}
      ${divider === null ? '' : `<img class="w_430" src="${divider}">`}
      ${image === null ? '' : `<img class="w_430" src="${image}">`}
    </div>
  `;
}

const page = (...blocks: string[]) => `<html><body>${blocks.join('')}</body></html>`;

const DEFAULT_PHOTO = {
  name: 'Garakuta Doll Play',
  type: 'dx',
  difficulty: 'master',
  takenAt: '2026-12-01T21:34:00+09:00',
  photoId: PHOTO_ID,
  sourceUrl: `https://maimaidx-eng.com/maimai-mobile/img/photo/user/${PHOTO_ID}`,
  venue: 'Round1 Arcade',
} as const;

// ---------------------------------------------------------------------------
// parseAlbumPhotos
// ---------------------------------------------------------------------------

describe('parseAlbumPhotos', () => {
  it('parses a photo block', () => {
    expect(parseAlbumPhotos(page(makeAlbumBlock()))).toEqual([DEFAULT_PHOTO]);
  });

  it.each([
    ['music_basic_score_back', 'basic'],
    ['music_advanced_score_back', 'advanced'],
    ['music_expert_score_back', 'expert'],
    ['music_master_score_back', 'master'],
    ['music_remaster_score_back', 'remaster'],
  ] as const)('maps class %s to difficulty %s', (cls, difficulty) => {
    const [photo] = parseAlbumPhotos(page(makeAlbumBlock({ difficulty: cls })));
    expect(photo?.difficulty).toBe(difficulty);
  });

  it('treats utage photos as dx regardless of the icon', () => {
    const [photo] = parseAlbumPhotos(
      page(
        makeAlbumBlock({
          difficulty: 'music_utage_score_back',
          icon: 'https://maimaidx-eng.com/maimai-mobile/img/music_standard.png',
        })
      )
    );
    expect(photo).toMatchObject({ type: 'dx', difficulty: 'utage' });
  });

  it('reads std from the standard icon and defaults to std without an icon', () => {
    const photos = parseAlbumPhotos(
      page(
        makeAlbumBlock({ icon: 'https://maimaidx-eng.com/maimai-mobile/img/music_standard.png' }),
        makeAlbumBlock({ icon: null })
      )
    );
    expect(photos.map((p) => p.type)).toEqual(['std', 'std']);
  });

  it('returns a null venue when the arcade is missing or blank', () => {
    const photos = parseAlbumPhotos(
      page(makeAlbumBlock({ venue: null }), makeAlbumBlock({ venue: '   ' }))
    );
    expect(photos.map((p) => p.venue)).toEqual([null, null]);
  });

  it('resolves a root-relative photo URL against maimai DX NET', () => {
    const [photo] = parseAlbumPhotos(
      page(makeAlbumBlock({ image: '/maimai-mobile/img/photo/user/abc123' }))
    );
    expect(photo).toMatchObject({
      photoId: 'abc123',
      sourceUrl: 'https://maimaidx-eng.com/maimai-mobile/img/photo/user/abc123',
    });
  });

  it('takes the photo, not a divider image with the same class', () => {
    expect(parseAlbumPhotos(page(makeAlbumBlock({ divider: DIVIDER })))).toEqual([DEFAULT_PHOTO]);
  });

  it.each([
    ['a missing name', { name: null }],
    ['a blank name', { name: '  ' }],
    ['an unparseable time', { time: 'yesterday' }],
    ['a missing time', { time: null }],
    ['a missing image', { image: null }],
    ['only a divider image', { image: null, divider: DIVIDER }],
    ['a photo URL outside img/photo/user', { image: '/maimai-mobile/img/photo/x.jpg' }],
    ['an unknown difficulty class', { difficulty: 'music_unknown_score_back' }],
  ])('skips a block with %s but keeps valid siblings', (_case, overrides) => {
    expect(parseAlbumPhotos(page(makeAlbumBlock(overrides), makeAlbumBlock()))).toEqual([
      DEFAULT_PHOTO,
    ]);
  });

  it('keeps page order', () => {
    const photos = parseAlbumPhotos(
      page(
        makeAlbumBlock({ name: 'Second', time: '2026/11/30 10:05' }),
        makeAlbumBlock({ name: 'First', time: '2026/12/02 09:00' })
      )
    );
    expect(photos.map(({ name, takenAt }) => [name, takenAt])).toEqual([
      ['Second', '2026-11-30T10:05:00+09:00'],
      ['First', '2026-12-02T09:00:00+09:00'],
    ]);
  });

  it('returns an empty list for a page without photos', () => {
    expect(parseAlbumPhotos('<html></html>')).toEqual([]);
  });
});
