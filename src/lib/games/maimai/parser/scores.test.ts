import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

import { AuthError, FetchError } from '@/lib/errors';
import {
  fetchAllScoreData,
  fetchChartRecords,
  fetchScoreData,
  parseChartRecords,
  parseFcFromSrc,
  parseFsFromSrc,
  parseScoreData,
} from '@/lib/games/maimai/parser/scores';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeScoreCard({
  difficulty = 'music_master_score_back',
  type = 'music_dx.png',
  name = 'Garakuta Doll Play',
  level = '14+',
  achievement = '100.5200%',
  dxScore = '1850 / 2000',
  fsIcon = 'music_icon_fsdp.png',
  fcIcon = 'music_icon_app.png',
  jacket = '/img/Music/garakuta.png',
}: {
  difficulty?: string;
  type?: string;
  name?: string;
  level?: string;
  achievement?: string;
  dxScore?: string;
  fsIcon?: string | null;
  fcIcon?: string | null;
  jacket?: string;
} = {}): string {
  const fsImg = fsIcon ? `<img class="h_30" src="/img/${fsIcon}" />` : '';
  const fcImg = fcIcon ? `<img class="h_30" src="/img/${fcIcon}" />` : '';

  return `
    <div>
      <div class="${difficulty}">
        <img class="music_kind_icon" src="/img/${type}" />
        <div class="music_name_block">${name}</div>
        <div class="music_lv_block">${level}</div>
        <div class="music_score_block">${achievement}</div>
        <div class="music_score_block">${dxScore}</div>
        ${fsImg}
        ${fcImg}
        <img class="music_img" src="${jacket}" />
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Difficulty routing
// ---------------------------------------------------------------------------

describe('parseScoreData — difficulty routing', () => {
  it('returns empty array for an unknown difficulty number', () => {
    expect(parseScoreData(makeScoreCard(), 99)).toEqual([]);
  });

  it('returns empty array when no cards match the expected difficulty selector', () => {
    expect(parseScoreData(makeScoreCard({ difficulty: 'music_master_score_back' }), 0)).toEqual([]);
  });

  it('parses difficulty 3 (master)', () => {
    const scores = parseScoreData(makeScoreCard(), 3);
    expect(scores.length).toBe(1);
    expect(scores[0].difficulty).toBe('master');
    expect(scores[0].difficultyNumber).toBe(3);
  });

  it('parses difficulty 0 (basic)', () => {
    const html = makeScoreCard({ difficulty: 'music_basic_score_back' });
    const scores = parseScoreData(html, 0);
    expect(scores.length).toBe(1);
    expect(scores[0].difficulty).toBe('basic');
  });

  it('parses difficulty 4 (remaster)', () => {
    const html = makeScoreCard({ difficulty: 'music_remaster_score_back' });
    const scores = parseScoreData(html, 4);
    expect(scores.length).toBe(1);
    expect(scores[0].difficulty).toBe('remaster');
  });
});

// ---------------------------------------------------------------------------
// Song type
// ---------------------------------------------------------------------------

describe('parseScoreData — song type', () => {
  it('detects dx type', () => {
    const scores = parseScoreData(makeScoreCard({ type: 'music_dx.png' }), 3);
    expect(scores[0].type).toBe('dx');
  });

  it('detects std type', () => {
    const scores = parseScoreData(makeScoreCard({ type: 'music_standard.png' }), 3);
    expect(scores[0].type).toBe('std');
  });

  it('skips card when music kind icon is unrecognised', () => {
    const scores = parseScoreData(makeScoreCard({ type: 'music_unknown.png' }), 3);
    expect(scores).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Score fields
// ---------------------------------------------------------------------------

describe('parseScoreData — score fields', () => {
  it('parses song name (normalised)', () => {
    expect(parseScoreData(makeScoreCard(), 3)[0].songName).toBe('garakuta doll play');
  });

  it('parses level string', () => {
    expect(parseScoreData(makeScoreCard(), 3)[0].level).toBe('14+');
  });

  it('converts achievement percentage to integer (×10000)', () => {
    expect(parseScoreData(makeScoreCard({ achievement: '100.5200%' }), 3)[0].achievement).toBe(
      1005200
    );
    expect(parseScoreData(makeScoreCard({ achievement: '99.0000%' }), 3)[0].achievement).toBe(
      990000
    );
  });

  it('parses dx score from "current / max" format', () => {
    expect(parseScoreData(makeScoreCard({ dxScore: '1850 / 2000' }), 3)[0].dxScore).toBe(1850);
  });

  it('sets dxScore to 0 when dx score block is missing or unparseable', () => {
    expect(parseScoreData(makeScoreCard({ dxScore: 'N/A' }), 3)[0].dxScore).toBe(0);
  });

  it('extracts jacket image basename', () => {
    expect(parseScoreData(makeScoreCard(), 3)[0].imageUrl).toBe('garakuta.png');
  });
});

// ---------------------------------------------------------------------------
// FC / FS icon parsing
// ---------------------------------------------------------------------------

describe('parseFcFromSrc', () => {
  it('parses ap+', () => {
    expect(parseFcFromSrc('music_icon_app.png')).toBe('ap+');
  });

  it('parses ap', () => {
    expect(parseFcFromSrc('music_icon_ap.png')).toBe('ap');
  });

  it('parses fc+', () => {
    expect(parseFcFromSrc('music_icon_fcp.png')).toBe('fc+');
  });

  it('parses fc', () => {
    expect(parseFcFromSrc('music_icon_fc.png')).toBe('fc');
  });

  it('returns null for an unrecognised FC icon or undefined', () => {
    expect(parseFcFromSrc('music_icon_other.png')).toBeNull();
    expect(parseFcFromSrc(undefined)).toBeNull();
  });
});

describe('parseFsFromSrc', () => {
  it('parses fdx+ from both fsdp and fdxp naming conventions', () => {
    expect(parseFsFromSrc('music_icon_fsdp.png')).toBe('fdx+');
    expect(parseFsFromSrc('music_icon_fdxp.png')).toBe('fdx+');
  });

  it('parses fdx from both fsd and fdx naming conventions', () => {
    expect(parseFsFromSrc('music_icon_fsd.png')).toBe('fdx');
    expect(parseFsFromSrc('music_icon_fdx.png')).toBe('fdx');
  });

  it('parses fs+', () => {
    expect(parseFsFromSrc('music_icon_fsp.png')).toBe('fs+');
  });

  it('parses fs', () => {
    expect(parseFsFromSrc('music_icon_fs.png')).toBe('fs');
  });

  it('parses sync', () => {
    expect(parseFsFromSrc('music_icon_sync.png')).toBe('sync');
  });

  it('returns null for an unrecognised FS icon or undefined', () => {
    expect(parseFsFromSrc('music_icon_other.png')).toBeNull();
    expect(parseFsFromSrc(undefined)).toBeNull();
  });
});

describe('parseScoreData — FC / FS combinations', () => {
  it('correctly parses card with only FDX (no FC)', () => {
    const html = makeScoreCard({
      name: 'Rodeo Machine',
      fsIcon: 'music_icon_fsd.png',
      fcIcon: null,
    });
    const scores = parseScoreData(html, 3);
    expect(scores[0].songName).toBe('rodeo machine');
    expect(scores[0].fs).toBe('fdx');
    expect(scores[0].fc).toBeNull();
  });

  it('correctly parses card with music_icon_fdx.png naming', () => {
    const html = makeScoreCard({
      name: 'Rodeo Machine',
      fsIcon: 'music_icon_fdx.png',
      fcIcon: null,
    });
    const scores = parseScoreData(html, 3);
    expect(scores[0].fs).toBe('fdx');
    expect(scores[0].fc).toBeNull();
  });

  it('correctly parses card with only FC (no FS)', () => {
    const html = makeScoreCard({
      fsIcon: null,
      fcIcon: 'music_icon_fc.png',
    });
    const scores = parseScoreData(html, 3);
    expect(scores[0].fc).toBe('fc');
    expect(scores[0].fs).toBeNull();
  });

  it('correctly parses card with neither FC nor FS', () => {
    const html = makeScoreCard({
      fsIcon: null,
      fcIcon: null,
    });
    const scores = parseScoreData(html, 3);
    expect(scores[0].fc).toBeNull();
    expect(scores[0].fs).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Unplayed card
// ---------------------------------------------------------------------------

describe('parseScoreData / parseChartRecords — unplayed cards', () => {
  const html = `
    <div>
      <div class="music_master_score_back">
        <img class="music_kind_icon" src="/img/music_dx.png" />
        <div class="music_name_block">Unplayed Song</div>
        <div class="music_lv_block">12</div>
      </div>
    </div>
  `;

  it('parseScoreData skips a score card that has no .music_score_block (unplayed)', () => {
    expect(parseScoreData(html, 3)).toEqual([]);
  });

  it('parseChartRecords keeps the unplayed chart with a null score', () => {
    expect(parseChartRecords(html, 3)).toEqual([
      {
        songName: 'unplayed song',
        type: 'dx',
        difficulty: 'master',
        difficultyNumber: 3,
        level: '12',
        imageUrl: undefined,
        score: null,
      },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Full card / malformed cards
// ---------------------------------------------------------------------------

describe('parseScoreData — full card', () => {
  it('parses every field of a played card', () => {
    expect(parseScoreData(makeScoreCard(), 3)).toEqual([
      {
        songName: 'garakuta doll play',
        type: 'dx',
        difficulty: 'master',
        difficultyNumber: 3,
        level: '14+',
        achievement: 1005200,
        dxScore: 1850,
        fc: 'ap+',
        fs: 'fdx+',
        imageUrl: 'garakuta.png',
      },
    ]);
  });

  it('rounds the percentage to the exact 1/10000 integer (no float drift)', () => {
    const achievements = (text: string) =>
      parseScoreData(makeScoreCard({ achievement: text }), 3)[0].achievement;
    expect(achievements('100.4999%')).toBe(1004999);
    expect(achievements('100.0001%')).toBe(1000001);
    expect(achievements('79.9999%')).toBe(799999);
    expect(achievements('0.0000%')).toBe(0);
    expect(achievements('101.0000%')).toBe(1010000);
  });

  it('skips a played-looking card whose achievement block has no percentage', () => {
    expect(parseScoreData(makeScoreCard({ achievement: '---' }), 3)).toEqual([]);
    expect(parseChartRecords(makeScoreCard({ achievement: '---' }), 3)).toEqual([]);
  });

  it('skips a card with an empty song name', () => {
    expect(parseScoreData(makeScoreCard({ name: '   ' }), 3)).toEqual([]);
  });

  it('reads the kind icon from the parent when the card itself has none', () => {
    const html = `
      <div>
        <img class="music_kind_icon" src="/img/music_standard.png" />
        <div class="music_master_score_back">
          <div class="music_name_block">Parent Icon</div>
          <div class="music_lv_block">10</div>
          <div class="music_score_block">98.0000%</div>
          <div class="music_score_block">100 / 200</div>
        </div>
      </div>
    `;
    const [score] = parseScoreData(html, 3);
    expect(score.type).toBe('std');
    expect(score.songName).toBe('parent icon');
  });

  it('finds the jacket through the fallback selectors and from the parent', () => {
    const viaClass = makeScoreCard({ jacket: '/img/cover/by_class.png' });
    expect(parseScoreData(viaClass, 3)[0].imageUrl).toBe('by_class.png');

    const viaJacketDir = makeScoreCard().replace(
      '<img class="music_img" src="/img/Music/garakuta.png" />',
      '<img src="/img/jacket/by_dir.png" />'
    );
    expect(parseScoreData(viaJacketDir, 3)[0].imageUrl).toBe('by_dir.png');

    const viaParent = makeScoreCard()
      .replace('<img class="music_img" src="/img/Music/garakuta.png" />', '')
      .replace(
        '<div class="music_master_score_back">',
        '<img class="jacket_img" src="/x/by_parent.png" /><div class="music_master_score_back">'
      );
    expect(parseScoreData(viaParent, 3)[0].imageUrl).toBe('by_parent.png');
  });

  it('leaves imageUrl undefined when the card has no jacket', () => {
    const html = makeScoreCard().replace(
      '<img class="music_img" src="/img/Music/garakuta.png" />',
      ''
    );
    expect(parseScoreData(html, 3)[0].imageUrl).toBeUndefined();
  });

  it('normalizes the song name (NFKC, case, whitespace)', () => {
    const [score] = parseScoreData(makeScoreCard({ name: '  Ｔｅｓｔ   ＳＯＮＧ ' }), 3);
    expect(score.songName).toBe('test song');
  });
});

// ---------------------------------------------------------------------------
// Multiple cards
// ---------------------------------------------------------------------------

describe('parseScoreData — multiple score cards', () => {
  it('parses all cards in page order with their own lamps', () => {
    const html = `
      <div>
        <div class="music_master_score_back">
          <img class="music_kind_icon" src="/img/music_dx.png" />
          <div class="music_name_block">Song A</div>
          <div class="music_lv_block">14+</div>
          <div class="music_score_block">100.0000%</div>
          <div class="music_score_block">1800 / 2000</div>
          <img class="h_30" src="/img/music_icon_fsdp.png" />
          <img class="h_30" src="/img/music_icon_fc.png" />
          <img class="music_img" src="/img/Music/song_a.png" />
        </div>
        <div class="music_master_score_back">
          <img class="music_kind_icon" src="/img/music_standard.png" />
          <div class="music_name_block">Song B</div>
          <div class="music_lv_block">13</div>
          <div class="music_score_block">99.5000%</div>
          <div class="music_score_block">1600 / 2000</div>
          <img class="h_30" src="/img/music_icon_fs.png" />
          <img class="h_30" src="/img/music_icon_app.png" />
          <img class="music_img" src="/img/Music/song_b.png" />
        </div>
      </div>
    `;
    const scores = parseScoreData(html, 3);
    expect(scores.map((s) => [s.songName, s.type, s.achievement, s.fc, s.fs, s.imageUrl])).toEqual([
      ['song a', 'dx', 1000000, 'fc', 'fdx+', 'song_a.png'],
      ['song b', 'std', 995000, 'ap+', 'fs', 'song_b.png'],
    ]);
  });

  it('parseChartRecords keeps played and unplayed charts together, in page order', () => {
    const html = `
      <div>
        <div class="music_expert_score_back">
          <img class="music_kind_icon" src="/img/music_dx.png" />
          <div class="music_name_block">Unplayed</div>
          <div class="music_lv_block">11</div>
        </div>
        <div class="music_expert_score_back">
          <img class="music_kind_icon" src="/img/music_dx.png" />
          <div class="music_name_block">Played</div>
          <div class="music_lv_block">11+</div>
          <div class="music_score_block">97.0000%</div>
          <div class="music_score_block">500 / 900</div>
          <img class="h_30" src="/img/music_icon_sync.png" />
        </div>
      </div>
    `;
    expect(parseChartRecords(html, 2).map((r) => [r.songName, r.difficulty, r.score])).toEqual([
      ['unplayed', 'expert', null],
      ['played', 'expert', { achievement: 970000, dxScore: 500, fc: null, fs: 'sync' }],
    ]);
  });
});

// ---------------------------------------------------------------------------
// Fetching record pages
// ---------------------------------------------------------------------------

describe('record page fetching', () => {
  const originalFetch = globalThis.fetch;
  let requests: { url: string; cookie: string | null }[];

  const pageFor = (diff: number): string =>
    makeScoreCard({
      difficulty: [
        'music_basic_score_back',
        'music_advanced_score_back',
        'music_expert_score_back',
        'music_master_score_back',
        'music_remaster_score_back',
      ][diff],
      name: `Song ${diff}`,
    });

  function stubFetch(handler: (diff: number) => Response): void {
    globalThis.fetch = mock(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      requests.push({ url, cookie: headers.get('cookie') });
      return handler(Number(new URL(url).searchParams.get('diff')));
    }) as unknown as typeof fetch;
  }

  beforeEach(() => {
    requests = [];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('fetchScoreData requests the all-genres record page for one difficulty with the cookie', async () => {
    stubFetch((diff) => new Response(pageFor(diff)));

    const scores = await fetchScoreData('userId=1; _t=abc', 3);

    expect(requests).toEqual([
      {
        url: 'https://maimaidx-eng.com/maimai-mobile/record/musicGenre/search/?genre=99&diff=3',
        cookie: 'userId=1; _t=abc',
      },
    ]);
    expect(scores.map((s) => [s.songName, s.difficulty])).toEqual([['song 3', 'master']]);
  });

  it('fetchAllScoreData fetches all five difficulties and flattens them in order', async () => {
    stubFetch((diff) => new Response(pageFor(diff)));

    const scores = await fetchAllScoreData('c=1');

    expect(requests.map((r) => new URL(r.url).searchParams.get('diff')).toSorted()).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(scores.map((s) => [s.songName, s.difficulty])).toEqual([
      ['song 0', 'basic'],
      ['song 1', 'advanced'],
      ['song 2', 'expert'],
      ['song 3', 'master'],
      ['song 4', 'remaster'],
    ]);
  });

  it('fetchChartRecords only fetches the requested difficulties and keeps unplayed charts', async () => {
    const unplayed = `
      <div>
        <div class="music_master_score_back">
          <img class="music_kind_icon" src="/img/music_dx.png" />
          <div class="music_name_block">Never Played</div>
          <div class="music_lv_block">13</div>
        </div>
      </div>
    `;
    stubFetch((diff) => new Response(diff === 3 ? unplayed : pageFor(diff)));

    const records = await fetchChartRecords('c=1', [3, 1]);

    expect(requests.map((r) => new URL(r.url).searchParams.get('diff')).toSorted()).toEqual([
      '1',
      '3',
    ]);
    expect(records.map((r) => [r.songName, r.difficulty, r.score === null])).toEqual([
      ['never played', 'master', true],
      ['song 1', 'advanced', false],
    ]);
  });

  it('fetchChartRecords makes no request for an empty difficulty list', async () => {
    stubFetch((diff) => new Response(pageFor(diff)));
    expect(await fetchChartRecords('c=1', [])).toEqual([]);
    expect(requests).toEqual([]);
  });

  it('throws AuthError when the record page answers 403', async () => {
    stubFetch(() => new Response('', { status: 403 }));
    await expect(fetchScoreData('c=1', 3)).rejects.toBeInstanceOf(AuthError);
  });

  it('throws AuthError when the session redirects to the login page', async () => {
    stubFetch(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: '/maimai-mobile/common_auth/login/' },
        })
    );
    await expect(fetchChartRecords('c=1', [3])).rejects.toBeInstanceOf(AuthError);
  });

  it('throws FetchError carrying the upstream status for other failures', async () => {
    stubFetch(() => new Response('', { status: 500 }));
    const err = await fetchScoreData('c=1', 3).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(500);
  });
});
