import { afterEach, describe, expect, it, mock } from 'bun:test';

import { FetchError } from '@/lib/errors';
import {
  MAIMAI_DEFAULT_VERSION,
  MAIMAI_UNKNOWN_VERSION,
  MAIMAI_VERSION_LAUNCH_MIN_SONGS,
  ZETARAKU_COVER_URL,
  ZETARAKU_DATA_URL,
} from '@/lib/games/maimai/consts';
import { findChart } from '@/lib/games/maimai/songs/otoge-db';
import {
  fetchZetarakuSongs,
  parseZetarakuSongs,
  type ZetarakuData,
} from '@/lib/games/maimai/songs/zetaraku';

const VERSIONS = [{ version: 'maimai' }, { version: 'maimai PLUS' }, { version: 'GreeN' }];

function sheet(
  type: string,
  difficulty: string,
  internalLevelValue: number,
  extra: Record<string, unknown> = {}
) {
  return { type, difficulty, internalLevelValue, regions: { intl: true }, ...extra };
}

function data(songs: ZetarakuData['songs'], versions = VERSIONS): ZetarakuData {
  return { songs, versions };
}

describe('parseZetarakuSongs', () => {
  it('indexes INTL std/dx charts by name with the cover URL as jacket', () => {
    const db = parseZetarakuSongs(
      data([
        {
          title: 'Ｔest  Song',
          version: 'GreeN',
          imageName: 'abc.png',
          sheets: [
            sheet('std', 'master', 12.7),
            sheet('dx', 'remaster', 14.6),
            sheet('utage', 'basic', 13),
            sheet('dx', 'expert', 11, { regions: { intl: false } }),
            sheet('dx', '【宴】', 12),
          ],
        },
      ])
    );

    expect([...db.charts.keys()].toSorted()).toEqual([
      'test song@dx@remaster',
      'test song@std@master',
    ]);
    expect(db.charts.get('test song@std@master')).toEqual({
      title: 'Ｔest  Song',
      internalLevel: 12.7,
      addedVersion: 2,
      imageUrl: `${ZETARAKU_COVER_URL}/abc.png`,
    });
    expect(db.byImage.size).toBe(0);
  });

  it('prefers the INTL internal level override', () => {
    const db = parseZetarakuSongs(
      data([
        {
          title: 'Moved',
          version: 'maimai',
          sheets: [
            sheet('std', 'advanced', 7.9, {
              regionOverrides: { intl: { internalLevelValue: 7.2 } },
            }),
            sheet('std', 'expert', 9.5, { regionOverrides: { intl: {} } }),
          ],
        },
      ])
    );

    expect(db.charts.get('moved@std@advanced')?.internalLevel).toBe(7.2);
    expect(db.charts.get('moved@std@expert')?.internalLevel).toBe(9.5);
    expect(db.charts.get('moved@std@expert')?.imageUrl).toBeUndefined();
  });

  it('maps an unlisted version name to MAIMAI_UNKNOWN_VERSION', () => {
    const db = parseZetarakuSongs(
      data([{ title: 'X', version: 'Future', sheets: [sheet('dx', 'master', 13)] }])
    );

    expect(db.charts.get('x@dx@master')?.addedVersion).toBe(MAIMAI_UNKNOWN_VERSION);
  });

  it('leaves a name shared by several songs unmatched instead of guessing', () => {
    const link = (version: string, level: number) => ({
      title: 'Link',
      version,
      sheets: [sheet('std', 'master', level), sheet('dx', 'master', level)],
    });
    const db = parseZetarakuSongs(
      data([
        link('maimai', 11),
        { title: 'link', version: 'GreeN', sheets: [sheet('std', 'master', 12)] },
        { title: 'LINK', version: 'GreeN', sheets: [sheet('std', 'master', 13)] },
        { title: 'Other', version: 'GreeN', sheets: [sheet('dx', 'master', 10)] },
      ])
    );

    expect(db.charts.has('link@std@master')).toBe(false);
    expect(db.charts.get('link@dx@master')?.internalLevel).toBe(11);
    expect(
      findChart(db, { songName: 'Link', type: 'std', difficulty: 'master', imageUrl: 'x.png' })
    ).toBeUndefined();
  });

  it('detects the newest version with enough INTL songs as current', () => {
    const songs = (version: string, count: number, intl = true) =>
      Array.from({ length: count }, (_, i) => ({
        title: `${version} ${i}`,
        version,
        sheets: [sheet('dx', 'master', 12, { regions: { intl } })],
      }));

    const db = parseZetarakuSongs(
      data([
        ...songs('maimai PLUS', MAIMAI_VERSION_LAUNCH_MIN_SONGS),
        ...songs('GreeN', MAIMAI_VERSION_LAUNCH_MIN_SONGS - 1),
        ...songs('GreeN', 5, false),
      ])
    );

    expect(db.currentVersion).toBe(1);
  });

  it('returns empty indexes and the default version for an empty list', () => {
    const db = parseZetarakuSongs(data([]));

    expect(db.charts.size).toBe(0);
    expect(db.currentVersion).toBe(MAIMAI_DEFAULT_VERSION);
  });
});

describe('fetchZetarakuSongs', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('requests the zetaraku maimai data', async () => {
    const fetchMock = mock(async (_input: string | URL | Request) => Response.json(data([])));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await fetchZetarakuSongs();

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([ZETARAKU_DATA_URL]);
  });

  it('throws FetchError with the upstream status when the request fails', async () => {
    globalThis.fetch = mock(
      async () => new Response('nope', { status: 502 })
    ) as unknown as typeof fetch;

    const err = await fetchZetarakuSongs().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(502);
    expect((err as FetchError).message).toBe('failed to fetch zetaraku: 502');
  });
});
