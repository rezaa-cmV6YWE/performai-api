import { afterEach, describe, expect, it, mock } from 'bun:test';

import { FetchError } from '@/lib/errors';
import { ZETARAKU_COVER_URL, ZETARAKU_DATA_URL } from '@/lib/games/chunithm/consts';
import { findChunithmChart } from '@/lib/games/chunithm/songs/otoge-db';
import {
  fetchChunithmZetaraku,
  parseChunithmZetaraku,
  type ZetarakuData,
} from '@/lib/games/chunithm/songs/zetaraku';

function sheet(
  difficulty: string,
  level: string,
  internalLevel: string | null,
  extra: Record<string, unknown> = {}
) {
  return { type: 'std', difficulty, level, internalLevel, regions: { intl: true }, ...extra };
}

describe('parseChunithmZetaraku', () => {
  it('indexes INTL standard charts by title and resolves CHUNITHM-NET records by title', () => {
    const db = parseChunithmZetaraku({
      songs: [
        {
          songId: 'Title',
          title: 'Title',
          artist: 'Artist',
          imageName: 'abc.png',
          sheets: [
            sheet('expert', '12', '12.4'),
            sheet('master', '13+', null),
            sheet('ultima', '14', '14.2', { regions: { intl: false } }),
            sheet('【狂】', '☆5', null, { type: 'we' }),
          ],
        },
      ],
    });

    expect(db.byId.size).toBe(0);
    expect(Object.keys(db.byTitle.get('title')?.charts ?? {})).toEqual(['expert', 'master']);
    expect(findChunithmChart(db, { id: '999', title: 'Ｔitle ', difficulty: 'master' })).toEqual({
      title: 'Title',
      level: '13+',
      internalLevel: 13.7,
      internalLevelEstimated: true,
      imageUrl: `${ZETARAKU_COVER_URL}/abc.png`,
    });
    expect(
      findChunithmChart(db, { id: '999', title: 'Title', difficulty: 'expert' })?.internalLevel
    ).toBe(12.4);
    expect(findChunithmChart(db, { id: '999', title: 'Title', difficulty: 'ultima' })).toBe(
      undefined
    );
  });

  it("skips World's End-only songs and leaves a title shared by several songs unmatched", () => {
    const db = parseChunithmZetaraku({
      songs: [
        { songId: 'Flower', title: 'Flower', sheets: [sheet('master', '11', '11.5')] },
        { songId: 'Flower (2)', title: 'flower', sheets: [sheet('master', '13', '13.2')] },
        { songId: 'Flower (3)', title: 'FLOWER', sheets: [sheet('master', '12', '12.0')] },
        {
          songId: 'Only WE',
          title: 'Only WE',
          sheets: [sheet('【狂】', '☆5', null, { type: 'we' })],
        },
        {
          songId: 'Other',
          title: 'Other',
          sheets: [sheet('basic', '', null), sheet('master', '10', '10.0')],
        },
      ],
    });

    expect([...db.byTitle.keys()]).toEqual(['other']);
    expect(Object.keys(db.byTitle.get('other')?.charts ?? {})).toEqual(['master']);
    expect(db.byTitle.get('other')?.charts.master?.imageUrl).toBeNull();
  });
});

describe('fetchChunithmZetaraku', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('requests the zetaraku chunithm data', async () => {
    const empty: ZetarakuData = { songs: [] };
    const fetchMock = mock(async (_input: string | URL | Request) => Response.json(empty));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const db = await fetchChunithmZetaraku();

    expect(db.byTitle.size).toBe(0);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([ZETARAKU_DATA_URL]);
  });

  it('throws a FetchError carrying the upstream status on a non-ok response', async () => {
    globalThis.fetch = mock(
      async () => new Response('nope', { status: 503 })
    ) as unknown as typeof fetch;

    const err = await fetchChunithmZetaraku().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(503);
    expect((err as FetchError).message).toBe('failed to fetch chunithm zetaraku: 503');
  });
});
