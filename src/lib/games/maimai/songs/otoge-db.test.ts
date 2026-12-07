import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';

import { FetchError } from '@/lib/errors';
import {
  MAIMAI_DEFAULT_VERSION,
  MAIMAI_UNKNOWN_VERSION,
  MAIMAI_VERSION_LAUNCH_MIN_SONGS,
  MAIMAI_VERSION_SLUGS,
  OTOGEDB_INTL_URL,
  VERSION_MAJOR_MAP,
} from '@/lib/games/maimai/consts';
import {
  detectCurrentVersion,
  fetchOtogeDbSongs,
  findChart,
  getChartKey,
  getImageKey,
  type OtogeDbSongs,
  versionCodeToId,
} from '@/lib/games/maimai/songs/otoge-db';

// ---------------------------------------------------------------------------
// VERSION_MAJOR_MAP invariants
// ---------------------------------------------------------------------------

describe('VERSION_MAJOR_MAP', () => {
  it('contains only non-negative integers', () => {
    for (const id of Object.values(VERSION_MAJOR_MAP)) {
      expect(typeof id).toBe('number');
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThanOrEqual(0);
    }
  });

  it('assigns ids 0..n-1 without gaps or duplicates', () => {
    const ids = Object.values(VERSION_MAJOR_MAP).toSorted((a, b) => a - b);
    expect(ids).toEqual(Array.from({ length: ids.length }, (_, i) => i));
  });

  it('has a version slug for every version id', () => {
    const maxId = Math.max(...Object.values(VERSION_MAJOR_MAP));
    expect(MAIMAI_VERSION_SLUGS.length as number).toBe(maxId + 1);
  });
});

// ---------------------------------------------------------------------------
// versionCodeToId
// ---------------------------------------------------------------------------

describe('versionCodeToId', () => {
  it('converts classic version codes', () => {
    expect(versionCodeToId('10000')).toBe(0); // maimai
    expect(versionCodeToId('11000')).toBe(1); // maimai PLUS
    expect(versionCodeToId('12000')).toBe(2); // GreeN
    expect(versionCodeToId('19900')).toBe(12); // FiNALE
  });

  it('converts DX version codes', () => {
    expect(versionCodeToId('20000')).toBe(13); // DX
    expect(versionCodeToId('24000')).toBe(21); // BUDDiES
    expect(versionCodeToId('24500')).toBe(22); // BUDDiES PLUS
    expect(versionCodeToId('25000')).toBe(23); // PRiSM
    expect(versionCodeToId('25500')).toBe(24); // PRiSM PLUS
    expect(versionCodeToId('26000')).toBe(25); // CiRCLE
    expect(versionCodeToId('26500')).toBe(26); // CiRCLE PLUS
  });

  it('extrapolates beyond the last known version in steps of 5 majors', () => {
    expect(versionCodeToId('27000')).toBe(27);
    expect(versionCodeToId('27004')).toBe(27); // minor digits are ignored
    expect(versionCodeToId('27500')).toBe(28);
  });

  it('returns MAIMAI_UNKNOWN_VERSION for invalid codes', () => {
    expect(versionCodeToId('')).toBe(MAIMAI_UNKNOWN_VERSION);
    expect(versionCodeToId('abc')).toBe(MAIMAI_UNKNOWN_VERSION);
  });

  it('returns MAIMAI_UNKNOWN_VERSION for an unmapped major below the last known version', () => {
    expect(versionCodeToId('20100')).toBe(MAIMAI_UNKNOWN_VERSION);
  });

  it('returns MAIMAI_UNKNOWN_VERSION for a code that has fewer than 3 characters', () => {
    expect(versionCodeToId('10')).toBe(MAIMAI_UNKNOWN_VERSION);
  });
});

// ---------------------------------------------------------------------------
// getChartKey
// ---------------------------------------------------------------------------

describe('getChartKey', () => {
  it('normalises the name and joins with type and difficulty', () => {
    expect(getChartKey('Test Song', 'dx', 'master')).toBe('test song@dx@master');
    expect(getChartKey('  Ｔｅｓｔ  ', 'std', 'basic')).toBe('test@std@basic');
  });
});

// ---------------------------------------------------------------------------
// getImageKey
// ---------------------------------------------------------------------------

describe('getImageKey', () => {
  it('extracts basename and joins with type and difficulty', () => {
    expect(getImageKey('https://example.com/img/abc.png', 'std', 'expert')).toBe(
      'abc.png@std@expert'
    );
  });

  it('returns undefined when url is undefined', () => {
    expect(getImageKey(undefined, 'std', 'basic')).toBeUndefined();
  });

  it('returns undefined when url is empty string', () => {
    expect(getImageKey('', 'dx', 'master')).toBeUndefined();
  });

  it('works with a plain filename (no slashes)', () => {
    expect(getImageKey('file.png', 'dx', 'master')).toBe('file.png@dx@master');
  });
});

// ---------------------------------------------------------------------------
// detectCurrentVersion
// ---------------------------------------------------------------------------

const batch = (version: string, date: string, count = MAIMAI_VERSION_LAUNCH_MIN_SONGS) =>
  Array.from({ length: count }, (_, i) => ({
    title: `${version}-${i}`,
    version,
    date_intl_added: date,
  }));

describe('detectCurrentVersion', () => {
  // Today is pinned (local time) so "released on or before today" never depends on the real clock.
  beforeEach(() => {
    setSystemTime(new Date(2026, 10, 30, 12, 0, 0));
  });

  afterEach(() => {
    setSystemTime();
  });

  it('picks the highest launched version among songs released on or before today', () => {
    const rawSongs = [
      ...batch('25000', '20250101'),
      ...batch('26000', '20260101'),
      ...batch('27000', '20261201'), // tomorrow, ignored
    ];
    expect(detectCurrentVersion(rawSongs)).toBe(25); // 26000 → ID 25
  });

  it('counts songs released exactly today but not tomorrow', () => {
    expect(
      detectCurrentVersion([...batch('25000', '20250101'), ...batch('26000', '20261130')])
    ).toBe(25);
    expect(
      detectCurrentVersion([...batch('25000', '20250101'), ...batch('26000', '20261201')])
    ).toBe(23);
  });

  it('follows the pinned date: the same data detects a newer version once the launch has passed', () => {
    const rawSongs = [...batch('25000', '20250101'), ...batch('26500', '20270301')];
    expect(detectCurrentVersion(rawSongs)).toBe(23);
    setSystemTime(new Date(2027, 2, 1, 0, 0, 0));
    expect(detectCurrentVersion(rawSongs)).toBe(26);
  });

  it('ignores a newer version with only a few early-released songs', () => {
    const rawSongs = [
      ...batch('26500', '20260723'),
      ...batch('27004', '20261029', 1), // early collab song from the next version
    ];
    expect(detectCurrentVersion(rawSongs)).toBe(26); // 26500 → ID 26
  });

  it('needs exactly MAIMAI_VERSION_LAUNCH_MIN_SONGS released songs to count a version', () => {
    const older = batch('25000', '20250101');
    expect(
      detectCurrentVersion([
        ...older,
        ...batch('26000', '20260101', MAIMAI_VERSION_LAUNCH_MIN_SONGS - 1),
      ])
    ).toBe(23);
    expect(
      detectCurrentVersion([
        ...older,
        ...batch('26000', '20260101', MAIMAI_VERSION_LAUNCH_MIN_SONGS),
      ])
    ).toBe(25);
  });

  it('only counts released songs toward the launch threshold', () => {
    const rawSongs = [
      ...batch('25000', '20250101'),
      ...batch('26000', '20260101', MAIMAI_VERSION_LAUNCH_MIN_SONGS - 1),
      ...batch('26000', '20270101', 5), // not released yet
    ];
    expect(detectCurrentVersion(rawSongs)).toBe(23);
  });

  it('falls back to MAIMAI_DEFAULT_VERSION when all songs are in the future', () => {
    expect(detectCurrentVersion(batch('27000', '20991231'))).toBe(MAIMAI_DEFAULT_VERSION);
  });

  it('ignores songs with date "000000" or without a date', () => {
    const rawSongs = [
      ...batch('25000', '000000'),
      ...Array.from({ length: 10 }, (_, i) => ({ title: `nodate-${i}`, version: '25500' })),
      ...batch('24000', '20240101'),
    ];
    expect(detectCurrentVersion(rawSongs)).toBe(21); // 24000 → ID 21
  });

  it('ignores songs with an unknown version code', () => {
    const rawSongs = [...batch('', '20260101'), ...batch('24000', '20240101')];
    expect(detectCurrentVersion(rawSongs)).toBe(21);
  });

  it('returns MAIMAI_DEFAULT_VERSION for an empty song list', () => {
    expect(detectCurrentVersion([])).toBe(MAIMAI_DEFAULT_VERSION);
  });
});

// ---------------------------------------------------------------------------
// fetchOtogeDbSongs
// ---------------------------------------------------------------------------

describe('fetchOtogeDbSongs', () => {
  const originalFetch = globalThis.fetch;
  let requestedUrls: string[];

  function stubFetch(response: Response): void {
    globalThis.fetch = mock(async (input: string | URL | Request) => {
      requestedUrls.push(String(input));
      return response;
    }) as unknown as typeof fetch;
  }

  beforeEach(() => {
    requestedUrls = [];
    setSystemTime(new Date(2026, 10, 30, 12, 0, 0));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setSystemTime();
  });

  it('indexes std and dx charts per difficulty by name and by jacket image', async () => {
    stubFetch(
      Response.json([
        {
          title: 'Ｔest Song',
          image_url: 'abc.png',
          version: '26500',
          date_intl_added: '20260723',
          lev_bas_i: '3.0',
          lev_mas_i: '12.7',
          dx_lev_adv_i: '5.5',
          dx_lev_mas_i: '14.6',
          dx_lev_remas_i: '15.0',
        },
      ])
    );

    const db = await fetchOtogeDbSongs();

    expect(requestedUrls).toEqual([OTOGEDB_INTL_URL]);
    expect([...db.charts.keys()].toSorted()).toEqual([
      'test song@dx@advanced',
      'test song@dx@master',
      'test song@dx@remaster',
      'test song@std@basic',
      'test song@std@master',
    ]);
    expect([...db.byImage.keys()].toSorted()).toEqual([
      'abc.png@dx@advanced',
      'abc.png@dx@master',
      'abc.png@dx@remaster',
      'abc.png@std@basic',
      'abc.png@std@master',
    ]);
    expect(db.charts.get('test song@std@master')).toEqual({
      title: 'Ｔest Song',
      internalLevel: 12.7,
      addedVersion: 26,
      imageUrl: 'abc.png',
    });
    expect(db.charts.get('test song@dx@master')?.internalLevel).toBe(14.6);
    expect(db.charts.get('test song@dx@remaster')?.internalLevel).toBe(15);
    expect(db.byImage.get('abc.png@dx@master')).toBe(db.charts.get('test song@dx@master'));
  });

  it('skips blank, whitespace-only, missing and non-numeric levels', async () => {
    stubFetch(
      Response.json([
        {
          title: 'Odd',
          version: '25000',
          lev_bas_i: '',
          lev_adv_i: '   ',
          lev_exp_i: 'N/A',
          lev_mas_i: 13.5, // not a string: ignored
          dx_lev_mas_i: '13.5',
        },
      ])
    );

    const { charts } = await fetchOtogeDbSongs();

    expect([...charts.keys()]).toEqual(['odd@dx@master']);
  });

  it('does not index images for songs without an image_url', async () => {
    stubFetch(Response.json([{ title: 'No Jacket', version: '25000', dx_lev_mas_i: '12.0' }]));

    const { charts, byImage } = await fetchOtogeDbSongs();

    expect(charts.get('no jacket@dx@master')).toEqual({
      title: 'No Jacket',
      internalLevel: 12,
      addedVersion: 23,
      imageUrl: undefined,
    });
    expect(byImage.size).toBe(0);
  });

  it('keys images by basename and maps unknown versions to MAIMAI_UNKNOWN_VERSION', async () => {
    stubFetch(
      Response.json([{ title: 'X', image_url: 'https://host/img/x.png', lev_mas_i: '10.0' }])
    );

    const { byImage } = await fetchOtogeDbSongs();

    expect(byImage.get('x.png@std@master')?.addedVersion).toBe(MAIMAI_UNKNOWN_VERSION);
  });

  it('reports the detected current version from the same payload', async () => {
    stubFetch(
      Response.json(
        Array.from({ length: MAIMAI_VERSION_LAUNCH_MIN_SONGS }, (_, i) => ({
          title: `Song ${i}`,
          version: '25000',
          date_intl_added: '20250101',
          dx_lev_mas_i: '12.0',
        }))
      )
    );

    expect((await fetchOtogeDbSongs()).currentVersion).toBe(23);
  });

  it('returns empty indexes and the default version for an empty list', async () => {
    stubFetch(Response.json([]));

    const db = await fetchOtogeDbSongs();

    expect(db.charts.size).toBe(0);
    expect(db.byImage.size).toBe(0);
    expect(db.currentVersion).toBe(MAIMAI_DEFAULT_VERSION);
  });

  it('throws FetchError with the upstream status when the request fails', async () => {
    stubFetch(new Response('nope', { status: 502 }));

    const err = await fetchOtogeDbSongs().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(502);
    expect((err as FetchError).code).toBe('FETCH_ERROR');
  });
});

// ---------------------------------------------------------------------------
// findChart
// ---------------------------------------------------------------------------

describe('findChart', () => {
  const db: OtogeDbSongs = {
    source: 'otoge-db',
    charts: new Map([
      [
        getChartKey('test song', 'dx', 'master'),
        { title: 'Test Song', internalLevel: 14.5, addedVersion: 25, imageUrl: 'test.png' },
      ],
    ]),
    byImage: new Map([
      [
        'test.png@dx@master',
        { title: 'Test Song', internalLevel: 14.5, addedVersion: 25, imageUrl: 'test.png' },
      ],
    ]),
    currentVersion: 26,
  };

  it('finds chart by image URL (priority)', () => {
    const chart = findChart(db, {
      songName: 'Different Name',
      imageUrl: 'https://site.com/img/test.png',
      type: 'dx',
      difficulty: 'master',
    });
    expect(chart?.internalLevel).toBe(14.5);
  });

  it('prefers the image match over a different chart that matches by name', () => {
    const byName = { title: 'By Name', internalLevel: 10.0, addedVersion: 1 };
    const byImage = { title: 'By Image', internalLevel: 11.0, addedVersion: 2 };
    const both: OtogeDbSongs = {
      source: 'otoge-db',
      charts: new Map([[getChartKey('same name', 'dx', 'master'), byName]]),
      byImage: new Map([['cover.png@dx@master', byImage]]),
      currentVersion: 26,
    };
    expect(
      findChart(both, {
        songName: 'Same Name',
        imageUrl: '/img/Music/cover.png',
        type: 'dx',
        difficulty: 'master',
      })
    ).toBe(byImage);
  });

  it('falls back to name lookup when the image is given but not indexed', () => {
    const chart = findChart(db, {
      songName: 'Test Song',
      imageUrl: 'https://site.com/img/other.png',
      type: 'dx',
      difficulty: 'master',
    });
    expect(chart?.title).toBe('Test Song');
    expect(chart?.internalLevel).toBe(14.5);
  });

  it('falls back to name lookup when no image is given', () => {
    const chart = findChart(db, {
      songName: 'Test Song',
      type: 'dx',
      difficulty: 'master',
    });
    expect(chart?.internalLevel).toBe(14.5);
  });

  it('does not match a different difficulty of the same song', () => {
    expect(
      findChart(db, { songName: 'Test Song', type: 'dx', difficulty: 'expert' })
    ).toBeUndefined();
    expect(
      findChart(db, {
        songName: 'Test Song',
        imageUrl: 'test.png',
        type: 'dx',
        difficulty: 'expert',
      })
    ).toBeUndefined();
  });

  it('returns undefined when neither image nor name matches', () => {
    const chart = findChart(db, {
      songName: 'No Such Song',
      type: 'dx',
      difficulty: 'master',
    });
    expect(chart).toBeUndefined();
  });

  it('returns undefined when image key does not match and name also misses', () => {
    const chart = findChart(db, {
      songName: 'Wrong Name',
      imageUrl: 'https://site.com/img/wrong.png',
      type: 'dx',
      difficulty: 'master',
    });
    expect(chart).toBeUndefined();
  });

  it('distinguishes between std and dx types', () => {
    const stdDb: OtogeDbSongs = {
      source: 'otoge-db',
      charts: new Map([
        [
          getChartKey('test song', 'std', 'expert'),
          { title: 'Test Song', internalLevel: 12.0, addedVersion: 20, imageUrl: 'test.png' },
        ],
      ]),
      byImage: new Map(),
      currentVersion: 26,
    };
    expect(
      findChart(stdDb, { songName: 'Test Song', type: 'std', difficulty: 'expert' })?.internalLevel
    ).toBe(12.0);
    expect(
      findChart(stdDb, { songName: 'Test Song', type: 'dx', difficulty: 'expert' })
    ).toBeUndefined();
  });
});
