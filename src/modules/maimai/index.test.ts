import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  mock,
  setSystemTime,
} from 'bun:test';

import { app } from '@/app';

const SEGA = 'https://maimaidx-eng.com/maimai-mobile';
const GATEWAY = 'https://lng-tgk-aime-gw.am-all.net/common_auth';
const OTOGEDB =
  'https://raw.githubusercontent.com/zvuc/otoge-db/master/maimai/data/music-ex-intl.json';
const ZETARAKU = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai/data.json';
const ZETARAKU_COVER = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover';
const COOKIE = '_t=abc; userId=1';

// -- fetch stubbing ---------------------------------------------------------------------------

const realFetch = globalThis.fetch;
const unmatched: string[] = [];

type Upstream = (url: string, init: RequestInit) => Response | undefined;

type FetchStub = Mock<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>;

/** Replaces `fetch`; a request `upstream` does not answer fails the test in `afterEach`. */
function stubFetch(upstream: Upstream): FetchStub {
  const stub = mock(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const response = upstream(url, init);
    if (!response) {
      unmatched.push(`${init.method ?? 'GET'} ${url}`);
      throw new Error(`unexpected upstream request: ${url}`);
    }
    return response;
  });
  globalThis.fetch = stub as unknown as typeof fetch;
  return stub;
}

function upstreamCalls(stub: FetchStub) {
  return stub.mock.calls.map(([input, init]) => ({
    url: input instanceof Request ? input.url : String(input),
    method: init?.method ?? 'GET',
    headers: new Headers(init?.headers),
    body: String(init?.body ?? ''),
  }));
}

function cookieJar(header: string | null): Record<string, string> {
  return Object.fromEntries(
    (header ?? '')
      .split(';')
      .map((pair) => pair.trim())
      .filter(Boolean)
      .map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)])
  );
}

/** Like SEGA: a page is only served to the player's session cookie, else it bounces to login. */
function segaPage(init: RequestInit, html: string | undefined): Response | undefined {
  if (html === undefined) return undefined;
  if (new Headers(init.headers).get('cookie') !== COOKIE) {
    return new Response(null, {
      status: 302,
      headers: { location: `${GATEWAY}/login?site_id=maimaidxex` },
    });
  }
  return new Response(html);
}

beforeEach(() => {
  stubFetch(() => undefined);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setSystemTime();
  expect(unmatched.splice(0)).toEqual([]);
});

// -- requests ---------------------------------------------------------------------------------

function postLogin(credentials: unknown) {
  return app.handle(
    new Request('http://localhost/v1/intl/maimai/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    })
  );
}

function getProfile(cookie = COOKIE) {
  return app.handle(
    new Request('http://localhost/v1/intl/maimai/profile', {
      headers: { 'x-maimai-cookie': cookie },
    })
  );
}

function getRating() {
  return app.handle(
    new Request('http://localhost/v1/intl/maimai/rating', {
      headers: { 'x-maimai-cookie': COOKIE },
    })
  );
}

function getStats(query = '') {
  return app.handle(
    new Request(`http://localhost/v1/intl/maimai/stats${query}`, {
      headers: { 'x-maimai-cookie': COOKIE },
    })
  );
}

interface ErrorBody {
  error: { code: string; message: string };
}

interface StatsData {
  summary: { charts: number; played: number };
  levels: { level: string }[];
}

async function statsData(res: Response): Promise<StatsData> {
  const body = (await res.json()) as { data: StatsData };
  return body.data;
}

// -- SEGA page fixtures -----------------------------------------------------------------------

const PROFILE_PAGES: Record<string, string> = {
  [`${SEGA}/playerData/`]: `
    <div class="see_through_block m_15 m_t_10 p_10 t_l f_0 p_r">
      <div class="basic_block p_10 f_0">
        <img src="${SEGA}/img/icon/f1e2d3c4b5a69788.png" class="w_112 f_l">
        <div class="p_l_10 f_l">
          <div class="trophy_block trophy_Rainbow t_l f_0">
            <div class="trophy_inner_block f_13">
              <span class="trophy_content">Master of Maimai</span>
            </div>
          </div>
          <div class="name_block f_l f_16">PlayerOne</div>
          <div class="p_l_10 f_l f_14">×42</div>
          <img src="${SEGA}/img/rating_base_rainbow.png" class="h_30 f_r">
          <div class="rating_block f_11">15234</div>
        </div>
      </div>
      <div class="t_r f_12">
        play count of current version: 150 maimaiDX total play count: 1,234
      </div>
      <img src="${SEGA}/img/course/course_rank_08.png" class="h_35 f_l">
      <img src="${SEGA}/img/class/class_rank_s_03.png" class="h_35 f_l">
    </div>`,
  [`${SEGA}/collection/nameplate/`]: `
    <div class="town_block m_15 p_15 t_l">
      <img src="${SEGA}/img/plate/plate_000101.png" class="w_396 m_r_10">
    </div>`,
  [`${SEGA}/collection/frame/`]: `
    <div class="town_block m_15 p_15 t_l">
      <img src="${SEGA}/img/frame/frame_000101.png" class="w_396 m_r_10">
    </div>`,
  [`${SEGA}/circle/`]: `
    <div class="circle_profile_block">
      <div class="circle_profile_circle_name">Night Owls</div>
      <div class="circle_profile_class"><img src="${SEGA}/img/circle/class_3.png"></div>
    </div>`,
};

type Difficulty = 'basic' | 'advanced' | 'expert' | 'master' | 'remaster';

const DIFFICULTIES: Difficulty[] = ['basic', 'advanced', 'expert', 'master', 'remaster'];

interface Played {
  achievement: string;
  dxScore: string;
  /** Lamp images, as in `music_icon_<name>.png`. */
  icons: string[];
}

function played(achievement: string, icons: string[] = [], dxScore = '100 / 200'): Played {
  return { achievement, dxScore, icons };
}

interface ChartCard {
  difficulty: Difficulty;
  kind: 'dx' | 'standard';
  name: string;
  level: string;
  /** Absent for a chart the player never played. */
  score?: Played;
  jacket?: string;
}

function chart(
  difficulty: Difficulty,
  kind: 'dx' | 'standard',
  name: string,
  level: string,
  score?: Played,
  jacket?: string
): ChartCard {
  return { difficulty, kind, name, level, score, jacket };
}

function chartCard({ difficulty, kind, name, level, score, jacket }: ChartCard): string {
  const jacketImg = jacket
    ? `<img src="${SEGA}/img/Music/${jacket}" class="music_img m_3 f_l">`
    : '';
  const scoreBlocks = score
    ? `<div class="music_score_block w_120 t_r f_l f_12">${score.achievement}</div>
       <div class="music_score_block w_180 t_r f_l f_12">${score.dxScore}</div>
       ${score.icons
         .map((icon) => `<img src="${SEGA}/img/music_icon_${icon}.png" class="h_30 f_r">`)
         .join('')}`
    : '';
  return `
    <div class="w_450 m_15 p_r f_0">
      <div class="music_${difficulty}_score_back pointer w_450 m_15 p_3 t_l f_0">
        <div class="basic_block m_5 p_5 p_l_10 f_13 break">
          <div class="music_lv_block f_r t_c f_14">${level}</div>
          <div class="music_name_block t_l f_13 break">${name}</div>
        </div>
        ${jacketImg}
        ${scoreBlocks}
      </div>
      <img src="${SEGA}/img/music_${kind}.png" class="music_kind_icon t_r f_r">
    </div>`;
}

const recordUrl = (difficulty: number) =>
  `${SEGA}/record/musicGenre/search/?genre=99&diff=${difficulty}`;

/** Record pages for all five difficulties (index = diff=); the ones not given are empty. */
function recordPages(byDifficulty: Partial<Record<number, ChartCard[]>>): Record<string, string> {
  return Object.fromEntries(
    DIFFICULTIES.map((_, difficulty) => [
      recordUrl(difficulty),
      `<html><body>${(byDifficulty[difficulty] ?? []).map(chartCard).join('')}</body></html>`,
    ])
  );
}

const EMPTY_RECORD_PAGES = recordPages({});

// -- POST /login ------------------------------------------------------------------------------

describe('POST /v1/intl/maimai/login', () => {
  it('returns the SEGA session cookies after the three-step login', async () => {
    const fetchMock = stubFetch((url) => {
      if (url.startsWith(`${GATEWAY}/login?`)) {
        return new Response(null, {
          headers: [
            ['set-cookie', 'AWSALBTG=pre; Path=/'],
            ['set-cookie', 'tracking=zzz; Path=/'],
          ],
        });
      }
      if (url === `${GATEWAY}/login/sid?retention=1`) {
        return new Response(null, {
          status: 302,
          headers: [
            ['location', `${SEGA}/?ssid=abc`],
            ['set-cookie', 'clal=CLAL123; Path=/; Expires=Thu, 01 Jan 2099 00:00:00 GMT'],
          ],
        });
      }
      if (url === `${SEGA}/?ssid=abc`) {
        return new Response('<html></html>', {
          headers: [
            ['set-cookie', '_t=TOKEN456; Path=/'],
            ['set-cookie', 'userId=789; Path=/'],
            ['set-cookie', 'AWSALBTGCORS=cors; Path=/'],
            ['set-cookie', 'unrelated=1; Path=/'],
          ],
        });
      }
    });

    const res = await postLogin({ segaId: 'user@example.com', password: 'p&ss=w+rd é' });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { cookie: string } };
    expect(Object.keys(body)).toEqual(['data']);
    expect(cookieJar(body.data.cookie)).toEqual({
      AWSALBTG: 'pre',
      clal: 'CLAL123',
      _t: 'TOKEN456',
      userId: '789',
      AWSALBTGCORS: 'cors',
    });

    const [loginPage, credentials, home] = upstreamCalls(fetchMock);
    expect(loginPage.url).toBe(
      `${GATEWAY}/login?site_id=maimaidxex` +
        '&redirect_url=https%3A%2F%2Fmaimaidx-eng.com%2Fmaimai-mobile%2F' +
        '&back_url=https://maimai.sega.com/'
    );
    expect(credentials.method).toBe('POST');
    expect(credentials.headers.get('content-type')).toBe('application/x-www-form-urlencoded');
    expect(Object.fromEntries(new URLSearchParams(credentials.body))).toEqual({
      sid: 'user@example.com',
      password: 'p&ss=w+rd é',
    });
    expect(cookieJar(credentials.headers.get('cookie'))).toEqual({
      AWSALBTG: 'pre',
      tracking: 'zzz',
    });
    expect(cookieJar(home.headers.get('cookie'))).toMatchObject({
      AWSALBTG: 'pre',
      clal: 'CLAL123',
    });
  });

  it('returns 401 AUTH_ERROR when SEGA rejects the credentials', async () => {
    stubFetch((url) => {
      if (url.startsWith(`${GATEWAY}/login?`)) return new Response(null);
      if (url === `${GATEWAY}/login/sid?retention=1`) {
        return new Response(null, {
          status: 302,
          headers: { location: `${GATEWAY}/login?site_id=maimaidxex&alof=1` },
        });
      }
    });

    const res = await postLogin({ segaId: 'user', password: 'wrong' });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: 'AUTH_ERROR', message: 'invalid credentials' },
    });
  });

  it('returns 503 MAINTENANCE with the maimai DX NET window when the gateway is down', async () => {
    setSystemTime(new Date('2026-09-08T01:30:00+09:00'));
    stubFetch(() => new Response('Sorry, servers are under maintenance.', { status: 503 }));

    const res = await postLogin({ segaId: 'user', password: 'pw' });

    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('1800');
    expect(await res.json()).toEqual({
      error: {
        code: 'MAINTENANCE',
        message: 'maimai DX NET is under scheduled maintenance (01:00-02:00 JST)',
      },
    });
  });
});

// -- GET /profile -----------------------------------------------------------------------------

describe('GET /v1/intl/maimai/profile', () => {
  it('returns the profile with nameplate, frame and circle in a data envelope', async () => {
    const fetchMock = stubFetch((url, init) => segaPage(init, PROFILE_PAGES[url]));

    const res = await getProfile();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({
      data: {
        name: 'PlayerOne',
        rating: { value: 15234, color: `${SEGA}/img/rating_base_rainbow.png` },
        icon: `${SEGA}/img/icon/f1e2d3c4b5a69788.png`,
        title: {
          value: 'Master of Maimai',
          typeUrl: `${SEGA}/img/trophy_rainbow.png`,
          type: 'rainbow',
        },
        stars: 42,
        playCount: { versionPlayCount: 150, totalPlayCount: 1234 },
        courseRank: `${SEGA}/img/course/course_rank_08.png`,
        classRank: `${SEGA}/img/class/class_rank_s_03.png`,
        nameplate: `${SEGA}/img/plate/plate_000101.png`,
        frame: `${SEGA}/img/frame/frame_000101.png`,
        circle: { name: 'Night Owls', class: `${SEGA}/img/circle/class_3.png` },
      },
    });

    const calls = upstreamCalls(fetchMock);
    expect(calls.map(({ url }) => url).toSorted()).toEqual(Object.keys(PROFILE_PAGES).toSorted());
    for (const { headers } of calls) {
      expect(headers.get('cookie')).toBe(COOKIE);
      expect(headers.get('referer')).toBe(`${SEGA}/home/`);
      expect(headers.get('user-agent')).toStartWith('Mozilla/5.0');
    }
  });

  it('exchanges a clal-only cookie for a fresh session before fetching the pages', async () => {
    const fetchMock = stubFetch((url) => {
      if (url.startsWith(`${GATEWAY}/login?`)) {
        return new Response(null, { status: 302, headers: { location: `${SEGA}/?ssid=fresh` } });
      }
      if (url === `${SEGA}/?ssid=fresh`) {
        return new Response('<html></html>', {
          headers: [
            ['set-cookie', '_t=FRESH; Path=/'],
            ['set-cookie', 'userId=42; Path=/'],
          ],
        });
      }
      const html = PROFILE_PAGES[url];
      return html === undefined ? undefined : new Response(html);
    });

    const res = await getProfile('clal=OLD-CLAL');

    expect(res.status).toBe(200);
    const [refresh, ...pages] = upstreamCalls(fetchMock).filter(
      ({ url }) => !url.endsWith('?ssid=fresh')
    );
    expect(refresh.url).toStartWith(`${GATEWAY}/login?site_id=maimaidxex`);
    expect(cookieJar(refresh.headers.get('cookie'))).toEqual({ clal: 'OLD-CLAL' });
    expect(pages).toHaveLength(4);
    for (const { headers } of pages) {
      expect(cookieJar(headers.get('cookie'))).toEqual({ _t: 'FRESH', userId: '42' });
    }
  });

  it('returns 500 PARSE_ERROR when SEGA serves something that is not a player page', async () => {
    const playerData = `${SEGA}/playerData/`;
    stubFetch((url, init) =>
      segaPage(init, url === playerData ? '<html><body>hello</body></html>' : PROFILE_PAGES[url])
    );

    const res = await getProfile();

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: {
        code: 'PARSE_ERROR',
        message: 'player page did not contain expected profile content',
      },
    });
  });
});

// -- GET /rating ------------------------------------------------------------------------------

/** Songs released in the INTL launch of a version: enough of them make it "launched". */
const launchSongs = (version: string, released: string) =>
  Array.from({ length: 12 }, (_, i) => ({
    title: `Launch ${version} #${i}`,
    version,
    date_intl_added: released,
  }));

const RATING_SONGS = [
  // 24500 = BUDDiES PLUS, 25500 = PRiSM PLUS, 26000 = CiRCLE, 26500 = CiRCLE PLUS.
  {
    title: 'Song A',
    image_url: 'aaaa1111.png',
    version: '24500',
    dx_lev_mas_i: '14.7',
    date_intl_added: '20240912',
  },
  {
    title: 'Pivot',
    image_url: 'pppp0000.png',
    version: '25500',
    dx_lev_exp_i: '12.5',
    date_intl_added: '20250910',
  },
  {
    title: 'Song B',
    image_url: 'bbbb2222.png',
    version: '26000',
    lev_mas_i: '13.2',
    date_intl_added: '20250301',
  },
  {
    title: 'Song C',
    image_url: 'cccc3333.png',
    version: '26000',
    dx_lev_remas_i: '14.0',
    date_intl_added: '20250301',
  },
  // CiRCLE launched on 2025-03-01 and CiRCLE PLUS launches on 2026-03-01.
  ...launchSongs('26000', '20250301'),
  ...launchSongs('26500', '20260301'),
];

const RATING_PAGES = recordPages({
  3: [
    chart(
      'master',
      'dx',
      'Song A',
      '14+',
      played('100.5000%', ['app', 'fdxp'], '1850 / 2000'),
      'aaaa1111.png'
    ),
    chart('master', 'standard', 'Song B', '13', played('99.5000%', [], '1500 / 1800')),
    // Not in OtogeDB, so it cannot be rated.
    chart('master', 'dx', 'Mystery Song', '12', played('95.0000%', [], '900 / 1200')),
  ],
  2: [
    chart(
      'expert',
      'dx',
      'Pivot',
      '12+',
      played('97.0000%', ['fcp', 'fsp'], '1400 / 1800'),
      'pppp0000.png'
    ),
  ],
  4: [
    chart(
      'remaster',
      'dx',
      'Song C',
      '14',
      played('98.0000%', ['fc'], '1700 / 2100'),
      'cccc3333.png'
    ),
  ],
});

/** The name as the player sees it, ignoring the casing the API happens to return. */
const named = (name: string) => expect.stringMatching(new RegExp(`^${name}$`, 'i'));

const RATED = {
  songA: {
    name: named('Song A'),
    type: 'dx',
    difficulty: 'master',
    level: '14+',
    internalLevel: 14.7,
    achievement: 100.5,
    dxScore: 1850,
    // floor(14.7 × 100.5 × 0.224) = 330, plus 1 for the AP bonus.
    rating: 331,
    jacket: `${SEGA}/img/Music/aaaa1111.png`,
    combo: { type: 'ap+', image: `${SEGA}/img/music_icon_app.png` },
    sync: { type: 'fdx+', image: `${SEGA}/img/music_icon_fdxp.png` },
  },
  songB: {
    name: named('Song B'),
    type: 'std',
    difficulty: 'master',
    level: '13',
    internalLevel: 13.2,
    achievement: 99.5,
    dxScore: 1500,
    // floor(13.2 × 99.5 × 0.211)
    rating: 277,
    jacket: `${SEGA}/img/Music/bbbb2222.png`,
    combo: { type: null, image: null },
    sync: { type: null, image: null },
  },
  songC: {
    name: named('Song C'),
    type: 'dx',
    difficulty: 'remaster',
    level: '14',
    internalLevel: 14,
    achievement: 98,
    dxScore: 1700,
    // floor(14.0 × 98.0 × 0.203)
    rating: 278,
    jacket: `${SEGA}/img/Music/cccc3333.png`,
    combo: { type: 'fc', image: `${SEGA}/img/music_icon_fc.png` },
    sync: { type: null, image: null },
  },
  pivot: {
    name: named('Pivot'),
    type: 'dx',
    difficulty: 'expert',
    level: '12+',
    internalLevel: 12.5,
    achievement: 97,
    dxScore: 1400,
    // floor(12.5 × 97.0 × 0.2)
    rating: 242,
    jacket: `${SEGA}/img/Music/pppp0000.png`,
    combo: { type: 'fc+', image: `${SEGA}/img/music_icon_fcp.png` },
    sync: { type: 'fs+', image: `${SEGA}/img/music_icon_fsp.png` },
  },
};

/** An INTL chart in the zetaraku data shape. */
const zetarakuSheet = (type: string, difficulty: string, internalLevelValue: number) => ({
  type,
  difficulty,
  internalLevelValue,
  regions: { intl: true },
});

/** zetaraku names versions; the index in `versions` is the version id (26 = CiRCLE PLUS). */
const ZETARAKU_VERSIONS = Array.from({ length: 27 }, (_, id) => ({ version: `v${id}` }));

/** zetaraku data without a chart OtogeDB lacks. */
const NO_ZETARAKU_SONGS = { versions: ZETARAKU_VERSIONS, songs: [] };

function serveRating(
  songs: unknown,
  pages: Record<string, string> = RATING_PAGES,
  zetaraku: () => Response = () => Response.json(NO_ZETARAKU_SONGS)
) {
  return stubFetch((url, init) => {
    if (url === OTOGEDB) return Response.json(songs);
    if (url === ZETARAKU) return zetaraku();
    return segaPage(init, pages[url]);
  });
}

describe('GET /v1/intl/maimai/rating', () => {
  it('rates matched charts and splits New from Old once CiRCLE PLUS has launched', async () => {
    // CiRCLE PLUS (26) is the current version, so CiRCLE (25) and newer count as New.
    setSystemTime(new Date('2026-06-15T12:00:00Z'));
    const fetchMock = serveRating(RATING_SONGS);

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: 278 + 277 + 331 + 242,
        newRatingSongs: [RATED.songC, RATED.songB],
        oldRatingSongs: [RATED.songA, RATED.pivot],
      },
    });
    expect(
      upstreamCalls(fetchMock).filter(({ url }) => url.startsWith(`${SEGA}/record/`))
    ).toHaveLength(5);
  });

  it('counts PRiSM PLUS charts as New until CiRCLE PLUS has launched', async () => {
    // CiRCLE (25) is the current version, so PRiSM PLUS (24) and newer count as New.
    setSystemTime(new Date('2025-12-15T12:00:00Z'));
    serveRating(RATING_SONGS);

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: 278 + 277 + 242 + 331,
        newRatingSongs: [RATED.songC, RATED.songB, RATED.pivot],
        oldRatingSongs: [RATED.songA],
      },
    });
  });

  it('returns an empty rating for a player without scores', async () => {
    setSystemTime(new Date('2026-06-15T12:00:00Z'));
    const fetchMock = serveRating(RATING_SONGS, EMPTY_RECORD_PAGES);

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { rating: 0, newRatingSongs: [], oldRatingSongs: [] },
    });
    // Nothing is missing from OtogeDB, so zetaraku is not downloaded.
    expect(upstreamCalls(fetchMock).map(({ url }) => url)).not.toContain(ZETARAKU);
  });

  it('rates charts OtogeDB has not added yet with zetaraku data', async () => {
    setSystemTime(new Date('2026-06-15T12:00:00Z'));
    serveRating(RATING_SONGS, RATING_PAGES, () =>
      Response.json({
        versions: ZETARAKU_VERSIONS,
        songs: [
          // Different constant than OtogeDB: OtogeDB charts keep theirs.
          { title: 'Song B', version: 'v25', sheets: [zetarakuSheet('std', 'master', 13.9)] },
          {
            title: 'Mystery Song',
            version: 'v26',
            imageName: 'm.png',
            sheets: [zetarakuSheet('dx', 'master', 12.4)],
          },
        ],
      })
    );
    const mystery = {
      name: named('Mystery Song'),
      type: 'dx',
      difficulty: 'master',
      level: '12',
      internalLevel: 12.4,
      achievement: 95,
      dxScore: 900,
      // floor(12.4 × 95.0 × 0.168)
      rating: 197,
      jacket: `${ZETARAKU_COVER}/m.png`,
      combo: { type: null, image: null },
      sync: { type: null, image: null },
    };

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: 278 + 277 + 197 + 331 + 242,
        newRatingSongs: [RATED.songC, RATED.songB, mystery],
        oldRatingSongs: [RATED.songA, RATED.pivot],
      },
    });
  });

  it('rates with OtogeDB alone when the zetaraku supplement fails', async () => {
    setSystemTime(new Date('2026-06-15T12:00:00Z'));
    serveRating(RATING_SONGS, RATING_PAGES, () => new Response('Bad Gateway', { status: 502 }));

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: 278 + 277 + 331 + 242,
        newRatingSongs: [RATED.songC, RATED.songB],
        oldRatingSongs: [RATED.songA, RATED.pivot],
      },
    });
  });

  it('falls back to zetaraku when OtogeDB cannot be fetched', async () => {
    setSystemTime(new Date('2026-06-15T12:00:00Z'));
    const zetaraku = {
      versions: ZETARAKU_VERSIONS,
      songs: [
        {
          title: 'Song A',
          version: 'v22',
          imageName: 'a.png',
          sheets: [zetarakuSheet('dx', 'master', 14.7)],
        },
        {
          title: 'Pivot',
          version: 'v24',
          imageName: 'p.png',
          sheets: [zetarakuSheet('dx', 'expert', 12.5)],
        },
        {
          title: 'Song B',
          version: 'v25',
          imageName: 'b.png',
          sheets: [zetarakuSheet('std', 'master', 13.2)],
        },
        {
          title: 'Song C',
          version: 'v25',
          imageName: 'c.png',
          sheets: [zetarakuSheet('dx', 'remaster', 14)],
        },
        // CiRCLE PLUS has launched in INTL.
        ...Array.from({ length: 12 }, (_, i) => ({
          title: `Launch #${i}`,
          version: 'v26',
          sheets: [zetarakuSheet('dx', 'master', 13)],
        })),
      ],
    };
    stubFetch((url, init) => {
      if (url === OTOGEDB) return new Response('Bad Gateway', { status: 502 });
      if (url === ZETARAKU) return Response.json(zetaraku);
      return segaPage(init, RATING_PAGES[url]);
    });
    const cover = (file: string) => `${ZETARAKU_COVER}/${file}`;

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: 278 + 277 + 331 + 242,
        newRatingSongs: [
          { ...RATED.songC, jacket: cover('c.png') },
          { ...RATED.songB, jacket: cover('b.png') },
        ],
        oldRatingSongs: [
          { ...RATED.songA, jacket: cover('a.png') },
          { ...RATED.pivot, jacket: cover('p.png') },
        ],
      },
    });
  });

  it('passes through the OtogeDB status when the zetaraku fallback fails too', async () => {
    stubFetch((url, init) =>
      url === OTOGEDB || url === ZETARAKU
        ? new Response('Bad Gateway', { status: 502 })
        : segaPage(init, RATING_PAGES[url])
    );

    const res = await getRating();

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: { code: 'FETCH_ERROR', message: 'failed to fetch otoge-db: 502' },
    });
  });
});

// -- GET /stats -------------------------------------------------------------------------------

const GRADES = [
  'SSS+',
  'SSS',
  'SS+',
  'SS',
  'S+',
  'S',
  'AAA',
  'AA',
  'A',
  'BBB',
  'BB',
  'B',
  'C',
  'D',
];
const COMBOS = ['ap+', 'ap', 'fc+', 'fc'];
const SYNCS = ['fdx+', 'fdx', 'fs+', 'fs', 'sync'];

const zeros = (keys: string[], counts: Record<string, number> = {}) => ({
  ...Object.fromEntries(keys.map((key) => [key, 0])),
  ...counts,
});

/** A stats bucket as the API returns it: every grade and lamp present, most of them zero. */
function bucket(
  charts: number,
  playedCharts: number,
  counts: {
    grades?: Record<string, number>;
    combo?: Record<string, number>;
    sync?: Record<string, number>;
  } = {}
) {
  return {
    charts,
    played: playedCharts,
    grades: zeros(GRADES, counts.grades),
    combo: zeros(COMBOS, counts.combo),
    sync: zeros(SYNCS, counts.sync),
  };
}

function serveStats(pages: Record<string, string>, songs: unknown = [], zetaraku: unknown = []) {
  return stubFetch((url, init) => {
    if (url === OTOGEDB) return Response.json(songs);
    if (url === ZETARAKU) return Response.json({ versions: ZETARAKU_VERSIONS, songs: zetaraku });
    return segaPage(init, pages[url]);
  });
}

describe('GET /v1/intl/maimai/stats', () => {
  describe('filters', () => {
    // Song A is a PRiSM (23) chart, Song B a CiRCLE PLUS (26) chart, Song C has no version.
    const songs = [
      { title: 'Song A', version: '25000', dx_lev_mas_i: '14.7', date_intl_added: '20250101' },
      { title: 'Song B', version: '26500', lev_mas_i: '13.2', date_intl_added: '20250101' },
      { title: 'Song C', lev_mas_i: '12.0', date_intl_added: '20250101' },
    ];

    const pages = recordPages({
      3: [
        chart('master', 'dx', 'Song A', '14+', played('100.5000%', ['app', 'fdxp'], '1850 / 2000')),
        chart('master', 'standard', 'Song B', '13'),
        chart('master', 'standard', 'Song C', '12'),
      ],
    });

    it('counts every chart of the selected difficulty, played or not', async () => {
      serveStats(pages, songs);

      const res = await getStats('?difficulty=master');

      expect(res.status).toBe(200);
      const lamps = { grades: { 'SSS+': 1 }, combo: { 'ap+': 1 }, sync: { 'fdx+': 1 } };
      expect(await res.json()).toEqual({
        data: {
          summary: bucket(3, 1, lamps),
          levels: [
            { level: '14+', ...bucket(1, 1, lamps) },
            { level: '13', ...bucket(1, 0) },
            { level: '12', ...bucket(1, 0) },
          ],
        },
      });
    });

    it('filters by version slug', async () => {
      serveStats(pages, songs);

      const res = await getStats('?difficulty=master&version=prism');

      expect(res.status).toBe(200);
      const data = await statsData(res);
      expect(data.summary).toMatchObject({ charts: 1, played: 1 });
      expect(data.levels.map(({ level }) => level)).toEqual(['14+']);
    });

    it('excludes charts without a known OtogeDB version from version filters', async () => {
      serveStats(pages, songs);

      const res = await getStats('?difficulty=master&version=maimai');

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: { summary: bucket(0, 0), levels: [] } });
    });

    it('takes the version of charts OtogeDB has not added yet from zetaraku', async () => {
      const withNewSong = recordPages({
        3: [
          chart('master', 'standard', 'Song B', '13'),
          chart('master', 'dx', 'Song D', '13+', played('99.0000%', [], '1500 / 1800')),
          chart('master', 'dx', 'Unknown Anywhere', '12'),
        ],
      });
      serveStats(withNewSong, songs, [
        { title: 'Song D', version: 'v26', sheets: [zetarakuSheet('dx', 'master', 13.7)] },
      ]);

      const res = await getStats('?difficulty=master&version=circle-plus');

      expect(res.status).toBe(200);
      const data = await statsData(res);
      expect(data.summary).toMatchObject({ charts: 2, played: 1 });
      expect(data.levels.map(({ level }) => level)).toEqual(['13+', '13']);
    });

    it('accepts comma-separated filter lists', async () => {
      serveStats(pages, songs);

      const res = await getStats('?difficulty=basic,master&version=circle-plus');

      expect(res.status).toBe(200);
      const data = await statsData(res);
      expect(data.summary).toMatchObject({ charts: 1, played: 0 });
      expect(data.levels.map(({ level }) => level)).toEqual(['13']);
    });

    it('accepts repeated filter keys', async () => {
      serveStats(pages, songs);

      const res = await getStats('?version=prism&version=circle-plus');

      expect(res.status).toBe(200);
      const data = await statsData(res);
      expect(data.summary).toMatchObject({ charts: 2, played: 1 });
    });

    it.each([
      ['an unknown version', '?version=nope'],
      ['an empty version', '?version='],
      ['an unknown difficulty', '?difficulty=nope'],
      ['an unknown value inside a list', '?difficulty=master,nope'],
    ])('rejects %s with 422 VALIDATION_ERROR', async (_name, query) => {
      const res = await getStats(query);

      expect(res.status).toBe(422);
      const body = (await res.json()) as ErrorBody;
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('difficulties', () => {
    const levels = ['3', '6', '10', '13', '14'];
    // Every difficulty's page holds one chart whose level is unique to that difficulty.
    const pages = recordPages(
      Object.fromEntries(
        DIFFICULTIES.map((difficulty, index) => [
          index,
          [chart(difficulty, 'dx', `${difficulty} chart`, levels[index], played('90.0000%'))],
        ])
      )
    );

    it.each(DIFFICULTIES.map((difficulty, index) => [difficulty, index, levels[index]] as const))(
      'difficulty=%s reads only record page diff=%i',
      async (difficulty, index, level) => {
        const fetchMock = serveStats(pages);

        const res = await getStats(`?difficulty=${difficulty}`);

        expect(res.status).toBe(200);
        const data = await statsData(res);
        expect(data.levels.map((entry) => entry.level)).toEqual([level]);
        expect(upstreamCalls(fetchMock).map(({ url }) => url)).toEqual([recordUrl(index)]);
      }
    );

    it('reads all five record pages when no difficulty is given', async () => {
      const fetchMock = serveStats(pages);

      const res = await getStats();

      expect(res.status).toBe(200);
      const data = await statsData(res);
      expect(data.summary.charts).toBe(5);
      expect(data.levels.map(({ level }) => level)).toEqual(['14', '13', '10', '6', '3']);
      expect(
        upstreamCalls(fetchMock)
          .map(({ url }) => url)
          .toSorted()
      ).toEqual(DIFFICULTIES.map((_, index) => recordUrl(index)).toSorted());
    });
  });

  it('counts each grade and lamp exactly once, overall and per level, highest level first', async () => {
    serveStats(
      recordPages({
        3: [
          chart('master', 'dx', 'Rich 1', '14+', played('100.5000%', ['app', 'fdxp'])),
          chart('master', 'standard', 'Rich 2', '14+', played('100.0000%', ['ap', 'fdx'])),
          chart('master', 'dx', 'Rich 3', '13', played('99.5000%', ['fcp', 'fsp'])),
          chart('master', 'dx', 'Rich 4', '9+', played('80.0000%', ['fc', 'fs'])),
          chart('master', 'dx', 'Rich 5', '10'),
        ],
        4: [chart('remaster', 'dx', 'Rich 6', '14', played('97.0000%', ['sync']))],
      })
    );

    const res = await getStats();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        summary: bucket(6, 5, {
          grades: { 'SSS+': 1, SSS: 1, 'SS+': 1, S: 1, A: 1 },
          combo: { 'ap+': 1, ap: 1, 'fc+': 1, fc: 1 },
          sync: { 'fdx+': 1, fdx: 1, 'fs+': 1, fs: 1, sync: 1 },
        }),
        levels: [
          {
            level: '14+',
            ...bucket(2, 2, {
              grades: { 'SSS+': 1, SSS: 1 },
              combo: { 'ap+': 1, ap: 1 },
              sync: { 'fdx+': 1, fdx: 1 },
            }),
          },
          { level: '14', ...bucket(1, 1, { grades: { S: 1 }, sync: { sync: 1 } }) },
          {
            level: '13',
            ...bucket(1, 1, { grades: { 'SS+': 1 }, combo: { 'fc+': 1 }, sync: { 'fs+': 1 } }),
          },
          { level: '10', ...bucket(1, 0) },
          { level: '9+', ...bucket(1, 1, { grades: { A: 1 }, combo: { fc: 1 }, sync: { fs: 1 } }) },
        ],
      },
    });
  });

  describe('when OtogeDB and the zetaraku fallback are unavailable', () => {
    const otogeDbDown = () =>
      stubFetch((url, init) =>
        url === OTOGEDB || url === ZETARAKU
          ? new Response('Bad Gateway', { status: 502 })
          : segaPage(init, EMPTY_RECORD_PAGES[url])
      );

    it('still answers when no version filter needs it', async () => {
      otogeDbDown();

      const res = await getStats();

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: { summary: bucket(0, 0), levels: [] } });
    });

    it('passes through the upstream status when a version filter needs it', async () => {
      otogeDbDown();

      const res = await getStats('?version=prism');

      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        error: { code: 'FETCH_ERROR', message: 'failed to fetch otoge-db: 502' },
      });
    });
  });
});

// -- friends ----------------------------------------------------------------------------------

function getFriends(query = '', cookie = COOKIE) {
  return app.handle(
    new Request(`http://localhost/v1/intl/maimai/friends${query}`, {
      headers: { 'x-maimai-cookie': cookie },
    })
  );
}

function friendBlock(code: string, name: string, rating: number, favorite = false): string {
  return `
    <div class="see_through_block m_15 p_10 t_l f_0">
      <div class="basic_block p_10 f_0">
        <img class="w_112 f_l" src="${SEGA}/img/Icon/${code}.png">
        <div class="name_block t_l f_l f_16 underline">${name}</div>
        <img class="h_30 f_r" src="${SEGA}/img/rating_base_gold.png">
        <div class="rating_block">${rating}</div>
        <img class="h_35 f_l" src="${SEGA}/img/course/course_rank_05.png">
        <img class="h_35 f_l" src="${SEGA}/img/class/class_rank_b_01.png">
        <div class="trophy_block trophy_Silver"><span>Newbie</span></div>
        <div class="p_l_10 f_l f_14"><img src="${SEGA}/img/icon_star.png">×${Number(code) % 50}</div>
      </div>
      <form action="${SEGA}/friend/${favorite ? 'favoriteOff' : 'favoriteOn'}/" method="post">
        <input type="hidden" name="idx" value="${code}">
      </form>
      <form action="${SEGA}/friend/${favorite ? 'rivalOff' : 'rivalOn'}/" method="post">
        <input type="hidden" name="idx" value="${code}">
      </form>
    </div>`;
}

const PAGER = '<form><input type="hidden" name="idx" value="1" class="pager"></form>';

/** Page 1 totals 3 friends; the next page repeats Bob and adds maiden. */
const FRIEND_PAGES: Record<string, string> = {
  [`${SEGA}/friend/`]: `<html><body>
    <div>FAVORITE FRIENDS<span class="f_14 f_b">1</span>/20</div>
    <div>FRIENDS<span class="f_14 f_b">3</span>/100</div>
    ${friendBlock('111', 'ＭａｉＬｏｖｅｒ', 15000, true)}
    ${friendBlock('222', 'Bob', 12000)}
    ${PAGER}
  </body></html>`,
  [`${SEGA}/friend/pages/?idx=1&type=next`]: `<html><body>
    ${friendBlock('222', 'Bob', 12000)}
    ${friendBlock('333', 'maiden', 9000)}
  </body></html>`,
};

/**
 * Like maimai DX NET's friend list: every response rotates `_t`; a pager request with an older
 * `_t` redirects to the pager without its query, which serves page 1. An unknown `_t` goes to
 * login.
 */
function friendSite(pages: Record<string, string>): Upstream {
  const issued = new Set([cookieJar(COOKIE)._t]);
  let latest = cookieJar(COOKIE)._t;
  return (url, init) => {
    const { _t: token } = cookieJar(new Headers(init.headers).get('cookie'));
    if (!issued.has(token)) {
      return new Response(null, {
        status: 302,
        headers: { location: `${GATEWAY}/login?site_id=maimaidxex` },
      });
    }
    if (url.startsWith(`${SEGA}/friend/pages/`) && token !== latest) {
      return new Response(null, {
        status: 302,
        headers: { location: `${SEGA}/index.php/friend/pages/` },
      });
    }
    const html = url === `${SEGA}/index.php/friend/pages/` ? pages[`${SEGA}/friend/`] : pages[url];
    if (html === undefined) return undefined;
    latest = `t${issued.size}`;
    issued.add(latest);
    return new Response(html, { headers: { 'set-cookie': `_t=${latest}; Path=/` } });
  };
}

const friend = (friendCode: string, name: string, rating: number, favorite = false) => ({
  friendCode,
  name,
  rating: { value: rating, color: `${SEGA}/img/rating_base_gold.png` },
  icon: `${SEGA}/img/Icon/${friendCode}.png`,
  title: { value: 'Newbie', typeUrl: `${SEGA}/img/trophy_silver.png`, type: 'silver' },
  courseRank: `${SEGA}/img/course/course_rank_05.png`,
  classRank: `${SEGA}/img/class/class_rank_b_01.png`,
  stars: Number(friendCode) % 50,
  favorite,
  rival: favorite,
});

describe('GET /v1/intl/maimai/friends', () => {
  it('pages until the friend total is reached, in order, without repeats', async () => {
    const fetchMock = stubFetch(friendSite(FRIEND_PAGES));

    const res = await getFriends();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        friends: [
          friend('111', 'ＭａｉＬｏｖｅｒ', 15000, true),
          friend('222', 'Bob', 12000),
          friend('333', 'maiden', 9000),
        ],
      },
    });
    const calls = upstreamCalls(fetchMock);
    expect(calls.map(({ url }) => url)).toEqual(Object.keys(FRIEND_PAGES));
    // Each request carries the `_t` the previous response set.
    expect(calls.map(({ headers }) => cookieJar(headers.get('cookie'))._t)).toEqual(['abc', 't1']);
  });

  it('without a friend total, stops at the first page that adds nobody', async () => {
    const pages: Record<string, string> = {
      [`${SEGA}/friend/`]: `<html><body>${friendBlock('111', 'A', 1)}</body></html>`,
      [`${SEGA}/friend/pages/?idx=1&type=next`]: `<html><body>${friendBlock('222', 'B', 2)}</body></html>`,
      [`${SEGA}/friend/pages/?idx=2&type=next`]: `<html><body>${friendBlock('222', 'B', 2)}</body></html>`,
    };
    const fetchMock = stubFetch(friendSite(pages));

    const res = await getFriends();

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: { friends: [{ friendCode: '111' }, { friendCode: '222' }] },
    });
    expect(upstreamCalls(fetchMock).map(({ url }) => url)).toEqual(Object.keys(pages));
  });

  it('does not request further pages when page 1 holds every friend', async () => {
    const pages: Record<string, string> = {
      [`${SEGA}/friend/`]: `<html><body><div>FRIENDS 1/100</div>${friendBlock('111', 'A', 1)}</body></html>`,
    };
    const fetchMock = stubFetch(friendSite(pages));

    expect((await getFriends()).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('filters by a case-insensitive, width-insensitive name substring', async () => {
    stubFetch(friendSite(FRIEND_PAGES));

    const res = await getFriends('?name=MAI');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        friends: [friend('111', 'ＭａｉＬｏｖｅｒ', 15000, true), friend('333', 'maiden', 9000)],
      },
    });
  });

  it('returns an empty list when no friend name matches', async () => {
    stubFetch(friendSite(FRIEND_PAGES));

    const res = await getFriends('?name=zzz');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { friends: [] } });
  });

  it('rejects an empty name with 422 without calling SEGA', async () => {
    const fetchMock = stubFetch(friendSite(FRIEND_PAGES));

    const res = await getFriends('?name=');

    expect(res.status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 401 AUTH_ERROR when SEGA does not accept the session', async () => {
    stubFetch(friendSite(FRIEND_PAGES));

    const res = await getFriends('', '_t=stale; userId=1');

    expect(res.status).toBe(401);
    expect(((await res.json()) as ErrorBody).error.code).toBe('AUTH_ERROR');
  });
});
