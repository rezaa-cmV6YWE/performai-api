import { afterEach, describe, expect, it, mock } from 'bun:test';

import { FetchError } from '@/lib/errors';
import { OTOGEDB_INTL_URL } from '@/lib/games/chunithm/consts';
import {
  type ChunithmOtogeDb,
  fetchChunithmOtogeDb,
  findChunithmChart,
  parseInternalLevel,
} from '@/lib/games/chunithm/songs/otoge-db';
import { USER_AGENT } from '@/lib/shared/consts';

function mockFetchJson(body: unknown, init?: ResponseInit) {
  const fetchMock = mock(
    async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify(body), init)
  );
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('Chunithm OtogeDB', () => {
  describe('parseInternalLevel', () => {
    it('prefers explicit internal level string', () => {
      expect(parseInternalLevel('14.3', '14')).toBe(14.3);
      expect(parseInternalLevel('12.6', '12+')).toBe(12.6);
    });

    it('falls back to numeric display level when internal is empty', () => {
      expect(parseInternalLevel('', '9')).toBe(9);
      expect(parseInternalLevel(undefined, '10')).toBe(10);
      expect(parseInternalLevel('   ', ' 11 ')).toBe(11);
    });

    it('falls back to base + 0.7 when display ends with +', () => {
      expect(parseInternalLevel('', '12+')).toBe(12.7);
      expect(parseInternalLevel(undefined, '14+')).toBe(14.7);
      expect(parseInternalLevel('  ', ' 13+ ')).toBe(13.7);
    });

    it('ignores a non-finite internal level and uses the display level', () => {
      expect(parseInternalLevel('Infinity', '13')).toBe(13);
      expect(parseInternalLevel('N/A', '13+')).toBe(13.7);
    });

    it('returns null when neither is valid', () => {
      expect(parseInternalLevel('', '')).toBeNull();
      expect(parseInternalLevel(undefined, undefined)).toBeNull();
      expect(parseInternalLevel('abc', 'def')).toBeNull();
      expect(parseInternalLevel('', 'x+')).toBeNull();
    });
  });

  describe('findChunithmChart', () => {
    const mockDb: ChunithmOtogeDb = {
      byId: new Map([
        [
          '428',
          {
            id: '428',
            title: 'Aleph-0',
            charts: {
              expert: {
                title: 'Aleph-0',
                level: '12',
                internalLevel: 12.0,
                imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
              },
              master: {
                title: 'Aleph-0',
                level: '13+',
                internalLevel: 13.9,
                imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
              },
            },
          },
        ],
      ]),
    };

    it('finds existing chart by id and difficulty', () => {
      expect(findChunithmChart(mockDb, '428', 'expert')).toEqual({
        title: 'Aleph-0',
        level: '12',
        internalLevel: 12.0,
        imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
      });
      expect(findChunithmChart(mockDb, '428', 'master')?.internalLevel).toBe(13.9);
    });

    it('returns undefined when song id or difficulty is missing', () => {
      expect(findChunithmChart(mockDb, '9999', 'master')).toBeUndefined();
      expect(findChunithmChart(mockDb, '428', 'basic')).toBeUndefined();
    });
  });

  describe('fetchChunithmOtogeDb', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    it('requests the intl music-ex JSON with the default User-Agent', async () => {
      const fetchMock = mockFetchJson([]);

      const db = await fetchChunithmOtogeDb();

      expect(db.byId.size).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(OTOGEDB_INTL_URL);
      expect(init?.headers).toEqual({ 'User-Agent': USER_AGENT });
    });

    it('indexes songs by id and resolves per-difficulty levels and jackets', async () => {
      mockFetchJson([
        {
          id: '428',
          title: 'Aleph-0',
          artist: 'LeaF',
          image: 'aleph.jpg',
          lev_bas: '3',
          lev_adv: '7',
          lev_exp: '11',
          lev_mas: '13+',
          lev_ult: '14',
          lev_bas_i: '3.0',
          lev_adv_i: '7.0',
          lev_exp_i: '11.2',
          lev_mas_i: '13.8',
          lev_ult_i: '14.3',
        },
        {
          id: '863',
          title: 'AXION',
          lev_mas: '12',
          lev_mas_i: '12.4',
        },
      ]);

      const db = await fetchChunithmOtogeDb('intl');

      expect([...db.byId.keys()]).toEqual(['428', '863']);
      expect(db.byId.get('428')).toEqual({
        id: '428',
        title: 'Aleph-0',
        artist: 'LeaF',
        image: 'aleph.jpg',
        charts: {
          basic: {
            title: 'Aleph-0',
            level: '3',
            internalLevel: 3.0,
            imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
          },
          advanced: {
            title: 'Aleph-0',
            level: '7',
            internalLevel: 7.0,
            imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
          },
          expert: {
            title: 'Aleph-0',
            level: '11',
            internalLevel: 11.2,
            imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
          },
          master: {
            title: 'Aleph-0',
            level: '13+',
            internalLevel: 13.8,
            imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
          },
          ultima: {
            title: 'Aleph-0',
            level: '14',
            internalLevel: 14.3,
            imageUrl: 'https://chunithm-net-eng.com/mobile/img/aleph.jpg',
          },
        },
      });

      // Song without image has null jackets; only the difficulties it has are present
      expect(db.byId.get('863')).toEqual({
        id: '863',
        title: 'AXION',
        artist: undefined,
        image: undefined,
        charts: {
          master: { title: 'AXION', level: '12', internalLevel: 12.4, imageUrl: null },
        },
      });
    });

    it('lets findChunithmChart resolve a Chunithm-Net idx per difficulty from the fetched db', async () => {
      mockFetchJson([
        { id: '428', title: 'Aleph-0', lev_exp: '11', lev_exp_i: '11.2', lev_ult: '14' },
      ]);

      const db = await fetchChunithmOtogeDb();

      expect(findChunithmChart(db, '428', 'expert')?.internalLevel).toBe(11.2);
      // no lev_ult_i -> falls back to the display level
      expect(findChunithmChart(db, '428', 'ultima')?.internalLevel).toBe(14);
      expect(findChunithmChart(db, '428', 'master')).toBeUndefined();
      expect(findChunithmChart(db, '429', 'expert')).toBeUndefined();
    });

    it('coerces numeric ids to strings so they match the idx from Chunithm-Net', async () => {
      mockFetchJson([{ id: 428, title: 'Aleph-0', lev_mas: '13', lev_mas_i: '13.0' }]);

      const db = await fetchChunithmOtogeDb();

      expect(db.byId.has('428')).toBe(true);
      expect(findChunithmChart(db, '428', 'master')?.internalLevel).toBe(13);
    });

    it('falls back to the display level when the internal level is blank or not a string', async () => {
      mockFetchJson([
        {
          id: '1',
          title: 'Fallbacks',
          lev_bas: '5',
          lev_bas_i: '',
          lev_adv: '9+',
          lev_adv_i: 9.7,
          lev_exp: '12+',
          lev_mas: '13',
          lev_mas_i: 'n/a',
        },
      ]);

      const db = await fetchChunithmOtogeDb();
      const song = db.byId.get('1');

      expect(song?.charts.basic?.internalLevel).toBe(5);
      expect(song?.charts.advanced?.internalLevel).toBe(9.7);
      expect(song?.charts.expert?.internalLevel).toBe(12.7);
      expect(song?.charts.master?.internalLevel).toBe(13);
    });

    it('trims the display level and omits difficulties with blank or non-string levels', async () => {
      mockFetchJson([
        {
          id: '2',
          title: 'Sparse',
          lev_bas: '',
          lev_adv: '   ',
          lev_exp: ' 12+ ',
          lev_mas: 13,
          lev_ult: null,
        },
      ]);

      const db = await fetchChunithmOtogeDb();

      expect(db.byId.get('2')?.charts).toEqual({
        expert: { title: 'Sparse', level: '12+', internalLevel: 12.7, imageUrl: null },
      });
    });

    it("keeps World's End-only songs without charts (WE levels are not rated)", async () => {
      mockFetchJson([
        { id: '8001', title: 'WE Only', image: 'we.jpg', lev_we: '☆', we_kanji: '狂' },
        { id: '8002', title: 'Normal + WE', lev_mas: '13', lev_mas_i: '13.1', lev_we: '☆' },
      ]);

      const db = await fetchChunithmOtogeDb();

      expect(db.byId.get('8001')?.charts).toEqual({});
      expect(findChunithmChart(db, '8001', 'master')).toBeUndefined();
      expect(Object.keys(db.byId.get('8002')?.charts ?? {})).toEqual(['master']);
    });

    it('throws a FetchError carrying the upstream status on a non-ok response', async () => {
      mockFetchJson({ message: 'nope' }, { status: 404 });

      const err = await fetchChunithmOtogeDb().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(FetchError);
      expect((err as FetchError).statusCode).toBe(404);
      expect((err as FetchError).code).toBe('FETCH_ERROR');
      expect((err as FetchError).message).toBe('failed to fetch chunithm otoge-db: 404');
    });

    it('propagates network failures', async () => {
      const failure = new TypeError('network down');
      globalThis.fetch = mock(async () => {
        throw failure;
      }) as unknown as typeof fetch;

      await expect(fetchChunithmOtogeDb()).rejects.toBe(failure);
    });
  });
});
