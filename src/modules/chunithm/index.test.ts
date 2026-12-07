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

const SEGA = 'https://chunithm-net-eng.com/mobile';
const GATEWAY = 'https://lng-tgk-aime-gw.am-all.net/common_auth';
const OTOGEDB =
  'https://raw.githubusercontent.com/zvuc/otoge-db/master/chunithm/data/music-ex-intl.json';
const ZETARAKU = 'https://dp4p6x0xfi5o9.cloudfront.net/chunithm/data.json';
const ZETARAKU_COVER = 'https://dp4p6x0xfi5o9.cloudfront.net/chunithm/img/cover';
// The `_t` token doubles as the form token of the lamp requests; it has characters that need
// URL-encoding there.
const COOKIE = '_t=tok+en/1==; userId=1';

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
function segaPage(
  init: RequestInit,
  html: string | undefined,
  session = COOKIE
): Response | undefined {
  if (html === undefined) return undefined;
  if (new Headers(init.headers).get('cookie') !== session) {
    return new Response(null, {
      status: 302,
      headers: { location: `${GATEWAY}/login?site_id=chuniex` },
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
    new Request('http://localhost/v1/intl/chunithm/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    })
  );
}

function getProfile(cookie = COOKIE) {
  return app.handle(
    new Request('http://localhost/v1/intl/chunithm/profile', {
      headers: { 'x-chunithm-cookie': cookie },
    })
  );
}

function getRating(cookie = COOKIE) {
  return app.handle(
    new Request('http://localhost/v1/intl/chunithm/rating', {
      headers: { 'x-chunithm-cookie': cookie },
    })
  );
}

// -- POST /login ------------------------------------------------------------------------------

describe('POST /v1/intl/chunithm/login', () => {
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
      `${GATEWAY}/login?site_id=chuniex` +
        '&redirect_url=https%3A%2F%2Fchunithm-net-eng.com%2Fmobile%2F' +
        '&back_url=https://chunithm.sega.com/'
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
          headers: { location: `${GATEWAY}/login?site_id=chuniex&alof=1` },
        });
      }
    });

    const res = await postLogin({ segaId: 'user', password: 'wrong' });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: 'AUTH_ERROR', message: 'invalid credentials' },
    });
  });

  it('returns 503 MAINTENANCE with the CHUNITHM-NET window when the gateway is down', async () => {
    setSystemTime(new Date('2026-09-08T05:00:00+09:00'));
    stubFetch(() => new Response('Sorry, servers are under maintenance.', { status: 503 }));

    const res = await postLogin({ segaId: 'user', password: 'pw' });

    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('7200');
    expect(await res.json()).toEqual({
      error: {
        code: 'MAINTENANCE',
        message: 'CHUNITHM-NET is under scheduled maintenance (04:00-07:00 JST)',
      },
    });
  });
});

// -- GET /profile -----------------------------------------------------------------------------

const PROFILE_PAGES: Record<string, string> = {
  [`${SEGA}/home/playerData`]: `
    <div class="box_playerprofile" style="background-image:url(${SEGA}/images/profile_normal.png)">
      <div class="player_data_left">
        <div class="player_chara" style="background-image:url(${SEGA}/images/charaframe_silver.png)">
          <img src="${SEGA}/img/2c20c7ac326c1a9d.png" />
        </div>
      </div>
      <div class="player_data_right">
        <div class="player_team_emblem_normal"></div>
        <div class="player_team_data">
          <div class="player_team_name font_x-small">CHUNITHM Flexible</div>
        </div>
        <div class="player_honor_block">
          <div class="player_honor_short" style="background-image:url(${SEGA}/images/honor_bg_silver.png)">
            <div class="player_honor_text_view"><div class="player_honor_text"><span>Rookie</span></div></div>
          </div>
        </div>
        <div class="player_name">
          <div class="player_lv">11</div>
          <div class="player_reborn">2</div>
          <div class="player_name_in">PlayerOne</div>
        </div>
        <div class="player_rating">
          <div class="player_rating_num_block">
            <img src="${SEGA}/images/rating/rating_gold_01.png" />
            <img src="${SEGA}/images/rating/rating_gold_05.png" />
            <div class="player_rating_comma"><img src="${SEGA}/images/rating/rating_gold_comma.png" /></div>
            <img src="${SEGA}/images/rating/rating_gold_01.png" />
            <img src="${SEGA}/images/rating/rating_gold_03.png" />
          </div>
          <div class="player_rating_max">15.13</div>
        </div>
        <div class="player_overpower">
          <div class="player_overpower_text">4878.18 (5.68%)</div>
        </div>
      </div>
    </div>
    <div class="w420 box01">
      <div class="user_data_friend_code">
        <div class="user_data_text user_data_friend_tap">
          <span class="font_90">Show Friend Code</span>
          <span style="display:none;">1234567890123</span>
        </div>
      </div>
      <div class="user_data_point"><div class="user_data_text">133,500</div></div>
      <div class="user_data_total_point"><div class="user_data_text">136,000</div></div>
      <div class="user_data_current_play_count"><div class="user_data_text">25</div></div>
      <div class="user_data_play_count"><div class="user_data_text">70</div></div>
    </div>`,
  [`${SEGA}/collection/customise`]: `
    <div class="box01 w420">
      <div class="nameplate_now"><img src="${SEGA}/img/14c0bda1b8026041.png" /></div>
    </div>`,
};

describe('GET /v1/intl/chunithm/profile', () => {
  it('returns the profile with its nameplate in a data envelope', async () => {
    const fetchMock = stubFetch((url, init) => segaPage(init, PROFILE_PAGES[url]));

    const res = await getProfile();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({
      data: {
        name: 'PlayerOne',
        friendCode: '1234567890123',
        level: 11,
        reborn: 2,
        rating: {
          value: 15.13,
          color: 'gold',
          images: [
            `${SEGA}/images/rating/rating_gold_01.png`,
            `${SEGA}/images/rating/rating_gold_05.png`,
            `${SEGA}/images/rating/rating_gold_comma.png`,
            `${SEGA}/images/rating/rating_gold_01.png`,
            `${SEGA}/images/rating/rating_gold_03.png`,
          ],
        },
        highestRating: 15.13,
        overpower: { value: 4878.18, percentage: 5.68 },
        titles: [
          { value: 'Rookie', type: 'silver', typeUrl: `${SEGA}/images/honor_bg_silver.png` },
        ],
        character: {
          image: `${SEGA}/img/2c20c7ac326c1a9d.png`,
          frame: `${SEGA}/images/charaframe_silver.png`,
        },
        team: {
          name: 'CHUNITHM Flexible',
          emblem: 'normal',
          emblemUrl: `${SEGA}/images/team_bg_normal_mini.png`,
        },
        playCount: { versionPlayCount: 25, totalPlayCount: 70 },
        currency: { owned: 133500, total: 136000 },
        nameplate: `${SEGA}/img/14c0bda1b8026041.png`,
      },
    });

    const calls = upstreamCalls(fetchMock);
    expect(calls.map(({ url }) => url).toSorted()).toEqual(Object.keys(PROFILE_PAGES).toSorted());
    for (const { headers } of calls) {
      expect(headers.get('cookie')).toBe(COOKIE);
      expect(headers.get('referer')).toBe(`${SEGA}/`);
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
    expect(refresh.url).toStartWith(`${GATEWAY}/login?site_id=chuniex`);
    expect(cookieJar(refresh.headers.get('cookie'))).toEqual({ clal: 'OLD-CLAL' });
    expect(pages).toHaveLength(2);
    for (const { headers } of pages) {
      expect(cookieJar(headers.get('cookie'))).toEqual({ _t: 'FRESH', userId: '42' });
    }
  });

  it('returns 500 PARSE_ERROR when SEGA serves something that is not a player page', async () => {
    const playerData = `${SEGA}/home/playerData`;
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

interface Entry {
  id: string;
  diff: number;
  title: string;
  score: string;
  /** Lamp images, as in `icon_<name>.png`. */
  icons?: string[];
}

function entry({ id, diff, title, score, icons = [] }: Entry): string {
  const difficulty = ['basic', 'advanced', 'expert', 'master', 'ultima'][diff];
  return `
    <form action="${SEGA}/record/musicGenre/sendMusicDetail/" method="post">
      <div class="w388 musiclist_box bg_${difficulty}">
        <div class="music_title">${title}</div>
        <div class="play_musicdata_highscore">SCORE：<span class="text_b">${score}</span></div>
        <div class="play_musicdata_icon clearfix">
          ${icons.map((icon) => `<img src="${SEGA}/images/icon_${icon}.png">`).join('')}
        </div>
        <input type="hidden" name="idx" value="${id}" />
        <input type="hidden" name="diff" value="${diff}" />
      </div>
    </form>`;
}

const list = (...entries: Entry[]) => `<div class="box05">${entries.map(entry).join('')}</div>`;

const SONGS = [
  {
    id: '1001',
    title: 'Song A',
    image: 'aaaa.png',
    lev_mas: '14+',
    lev_mas_i: '14.7',
    lev_exp: '13',
    lev_exp_i: '13.4',
  },
  {
    id: '1002',
    title: 'Song B',
    image: 'bbbb.png',
    lev_mas: '14',
    lev_mas_i: '14.0',
    lev_ult: '15',
    lev_ult_i: '15.0',
  },
];

const RECENT = `${SEGA}/home/playerData/ratingDetailRecent/`;
const BEST = `${SEGA}/home/playerData/ratingDetailBest/`;
const LAMPS = `${SEGA}/record/musicGenre`;

/** The rating pages list the entries without lamps. */
const RATING_PAGES: Record<string, string> = {
  [RECENT]: list(
    { id: '1001', diff: 3, title: 'Song A', score: '1,009,500' },
    { id: '1002', diff: 3, title: 'Song B', score: '990,000' },
    // Not in OtogeDB, so it cannot be rated.
    { id: '9999', diff: 2, title: 'Mystery', score: '1,000,000' }
  ),
  [BEST]: list(
    { id: '1001', diff: 2, title: 'Song A', score: '1,005,037' },
    { id: '1002', diff: 4, title: 'Song B', score: '1,000,000' }
  ),
};

/** The lamps come from each difficulty's record page. */
const LAMP_PAGES: Record<string, string> = {
  [`${LAMPS}/sendMaster`]: list(
    {
      id: '1001',
      diff: 3,
      title: 'Song A',
      score: '1,009,500',
      icons: ['alljusticecritical', 'fullchain'],
    },
    { id: '1002', diff: 3, title: 'Song B', score: '990,000', icons: ['fullcombo', 'fullchain2'] }
  ),
  [`${LAMPS}/sendExpert`]: list({
    id: '1001',
    diff: 2,
    title: 'Song A',
    score: '1,005,037',
    icons: ['alljustice'],
  }),
  [`${LAMPS}/sendUltima`]: list({
    id: '1002',
    diff: 4,
    title: 'Song B',
    score: '1,000,000',
    icons: ['fullcombo'],
  }),
};

const NO_LAMP = { type: null, image: null };

const SONG_A_MASTER = {
  id: '1001',
  title: 'Song A',
  difficulty: 'master',
  level: '14+',
  internalLevel: 14.7,
  score: 1009500,
  // 14.7 + 2.15 for SSS+.
  rating: 16.85,
  jacket: `${SEGA}/img/aaaa.png`,
  combo: { type: 'ajc', image: `${SEGA}/images/icon_alljusticecritical.png` },
  chain: { type: 'fch+', image: `${SEGA}/images/icon_fullchain.png` },
};

const SONG_B_MASTER = {
  id: '1002',
  title: 'Song B',
  difficulty: 'master',
  level: '14',
  internalLevel: 14,
  score: 990000,
  // 14.0 + 0.6 for 15000 points past S.
  rating: 14.6,
  jacket: `${SEGA}/img/bbbb.png`,
  combo: { type: 'fc', image: `${SEGA}/images/icon_fullcombo.png` },
  chain: { type: 'fch', image: `${SEGA}/images/icon_fullchain2.png` },
};

const MYSTERY = {
  id: '9999',
  title: 'Mystery',
  difficulty: 'expert',
  level: null,
  internalLevel: null,
  score: 1000000,
  rating: 0,
  jacket: null,
  combo: NO_LAMP,
  chain: NO_LAMP,
};

const SONG_A_EXPERT = {
  id: '1001',
  title: 'Song A',
  difficulty: 'expert',
  level: '13',
  internalLevel: 13.4,
  score: 1005037,
  // 13.4 + 1.5 + 0.0074 for 37 points past SS+, truncated to 14.90.
  rating: 14.9,
  jacket: `${SEGA}/img/aaaa.png`,
  combo: { type: 'aj', image: `${SEGA}/images/icon_alljustice.png` },
  chain: NO_LAMP,
};

const SONG_B_ULTIMA = {
  id: '1002',
  title: 'Song B',
  difficulty: 'ultima',
  level: '15',
  internalLevel: 15,
  score: 1000000,
  // 15.0 + 1.0 for SS.
  rating: 16,
  jacket: `${SEGA}/img/bbbb.png`,
  combo: { type: 'fc', image: `${SEGA}/images/icon_fullcombo.png` },
  chain: NO_LAMP,
};

// (16.85 + 14.6 + 0 + 14.9 + 16) / 50, truncated to two decimals.
const TOTAL_RATING = 1.24;

const UNLIT = { combo: NO_LAMP, chain: NO_LAMP };

const RATING_WITHOUT_LAMPS = {
  data: {
    rating: TOTAL_RATING,
    newRatingSongs: [{ ...SONG_A_MASTER, ...UNLIT }, { ...SONG_B_MASTER, ...UNLIT }, MYSTERY],
    oldRatingSongs: [
      { ...SONG_A_EXPERT, ...UNLIT },
      { ...SONG_B_ULTIMA, ...UNLIT },
    ],
  },
};

/** An INTL standard chart in the zetaraku data shape. */
const zetarakuSheet = (difficulty: string, level: string, internalLevel: string) => ({
  type: 'std',
  difficulty,
  level,
  internalLevel,
  regions: { intl: true },
});

function serveRating(
  pages: Record<string, string>,
  lamps?: () => Response,
  session = COOKIE,
  zetaraku: () => Response = () => Response.json({ songs: [] })
) {
  return stubFetch((url, init) => {
    if (url === OTOGEDB) return Response.json(SONGS);
    if (url === ZETARAKU) return zetaraku();
    if (lamps && url.startsWith(`${LAMPS}/send`)) return lamps();
    return segaPage(init, pages[url], session);
  });
}

describe('GET /v1/intl/chunithm/rating', () => {
  it('rates the New and Old lists and takes the lamps from the difficulty record pages', async () => {
    const fetchMock = serveRating({ ...RATING_PAGES, ...LAMP_PAGES });

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: TOTAL_RATING,
        newRatingSongs: [SONG_A_MASTER, SONG_B_MASTER, MYSTERY],
        oldRatingSongs: [SONG_A_EXPERT, SONG_B_ULTIMA],
      },
    });

    const sega = upstreamCalls(fetchMock).filter(({ url }) => url.startsWith(SEGA));
    const pageRequests = sega.filter(({ method }) => method === 'GET');
    expect(pageRequests.map(({ url }) => url).toSorted()).toEqual([BEST, RECENT]);
    for (const { headers } of pageRequests) {
      expect(headers.get('cookie')).toBe(COOKIE);
      expect(headers.get('referer')).toBe(`${SEGA}/`);
    }

    // One POST per difficulty that occurs in the lists, carrying the form-encoded `_t` token.
    const lampRequests = sega.filter(({ method }) => method === 'POST');
    expect(lampRequests.map(({ url }) => url).toSorted()).toEqual([
      `${LAMPS}/sendExpert`,
      `${LAMPS}/sendMaster`,
      `${LAMPS}/sendUltima`,
    ]);
    for (const { headers, body } of lampRequests) {
      expect(headers.get('cookie')).toBe(COOKIE);
      expect(headers.get('referer')).toBe(`${LAMPS}/`);
      expect(headers.get('content-type')).toBe('application/x-www-form-urlencoded');
      expect(Object.fromEntries(new URLSearchParams(body))).toEqual({
        genre: '99',
        token: 'tok+en/1==',
      });
    }
  });

  it.each([
    ['an HTTP error', () => new Response('boom', { status: 500 })],
    [
      'a network error',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ])('still returns the rating, without lamps, after %s on a record page', async (_name, lamps) => {
    serveRating(RATING_PAGES, lamps);

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(RATING_WITHOUT_LAMPS);
  });

  describe('lamp token', () => {
    // A session cookie without `_t`: the token has to come from the rating pages instead.
    const session = 'userId=1';
    const tokenInput = '<input type="hidden" name="token" value="page-token" />';

    it('is taken from the rating pages when the cookie has none', async () => {
      const fetchMock = serveRating(
        { ...RATING_PAGES, [RECENT]: RATING_PAGES[RECENT] + tokenInput, ...LAMP_PAGES },
        undefined,
        session
      );

      const res = await getRating(session);

      expect(res.status).toBe(200);
      const lampRequests = upstreamCalls(fetchMock).filter(({ method }) => method === 'POST');
      expect(lampRequests).toHaveLength(3);
      for (const { body } of lampRequests) {
        expect(Object.fromEntries(new URLSearchParams(body))).toEqual({
          genre: '99',
          token: 'page-token',
        });
      }
    });

    it('is optional: without one no lamps are requested', async () => {
      const fetchMock = serveRating({ ...RATING_PAGES, ...LAMP_PAGES }, undefined, session);

      const res = await getRating(session);

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(RATING_WITHOUT_LAMPS);
      expect(upstreamCalls(fetchMock).filter(({ method }) => method === 'POST')).toEqual([]);
    });
  });

  it('returns an empty rating without asking for lamps when the player has no entries', async () => {
    const fetchMock = serveRating({ [RECENT]: '<html></html>', [BEST]: '<html></html>' });

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { rating: 0, newRatingSongs: [], oldRatingSongs: [] },
    });
    expect(upstreamCalls(fetchMock).filter(({ method }) => method === 'POST')).toEqual([]);
    // Nothing is missing from OtogeDB, so zetaraku is not downloaded.
    expect(upstreamCalls(fetchMock).map(({ url }) => url)).not.toContain(ZETARAKU);
  });

  it('fills songs OtogeDB lacks and its estimated constants from zetaraku', async () => {
    // OtogeDB has Song A's EXPERT without a constant yet (13 → 13.0) and no "Mystery" at all.
    const otogeDb = SONGS.map((song) => (song.id === '1001' ? { ...song, lev_exp_i: '' } : song));
    const zetaraku = {
      songs: [
        {
          songId: 'Song A',
          title: 'Song A',
          imageName: 'a.png',
          sheets: [zetarakuSheet('expert', '13', '13.4'), zetarakuSheet('master', '14+', '14.9')],
        },
        {
          songId: 'Mystery',
          title: 'Mystery',
          imageName: 'm.png',
          sheets: [zetarakuSheet('expert', '13+', '13.6')],
        },
      ],
    };
    const pages: Record<string, string> = { ...RATING_PAGES, ...LAMP_PAGES };
    stubFetch((url, init) => {
      if (url === OTOGEDB) return Response.json(otogeDb);
      if (url === ZETARAKU) return Response.json(zetaraku);
      return segaPage(init, pages[url]);
    });

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        // (16.85 + 14.6 + 14.6 + 14.9 + 16) / 50, truncated to two decimals.
        rating: 1.53,
        newRatingSongs: [
          // OtogeDB's own constant (14.7) wins over zetaraku's.
          SONG_A_MASTER,
          SONG_B_MASTER,
          {
            ...MYSTERY,
            level: '13+',
            internalLevel: 13.6,
            // 13.6 + 1.0 for SS.
            rating: 14.6,
            jacket: `${ZETARAKU_COVER}/m.png`,
          },
        ],
        // zetaraku's constant, OtogeDB's level and jacket.
        oldRatingSongs: [SONG_A_EXPERT, SONG_B_ULTIMA],
      },
    });
  });

  it('rates with OtogeDB alone when the zetaraku supplement fails', async () => {
    serveRating(
      { ...RATING_PAGES, ...LAMP_PAGES },
      undefined,
      COOKIE,
      () => new Response('Bad Gateway', { status: 502 })
    );

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: TOTAL_RATING,
        newRatingSongs: [SONG_A_MASTER, SONG_B_MASTER, MYSTERY],
        oldRatingSongs: [SONG_A_EXPERT, SONG_B_ULTIMA],
      },
    });
  });

  it('falls back to zetaraku, matching by title, when OtogeDB cannot be fetched', async () => {
    const zetaraku = {
      songs: [
        {
          songId: 'Song A',
          title: 'Song A',
          imageName: 'a.png',
          sheets: [zetarakuSheet('expert', '13', '13.4'), zetarakuSheet('master', '14+', '14.7')],
        },
        {
          songId: 'Song B',
          title: 'Song B',
          imageName: 'b.png',
          sheets: [zetarakuSheet('master', '14', '14.0'), zetarakuSheet('ultima', '15', '15.0')],
        },
      ],
    };
    const pages: Record<string, string> = { ...RATING_PAGES, ...LAMP_PAGES };
    stubFetch((url, init) => {
      if (url === OTOGEDB) return new Response('Bad Gateway', { status: 502 });
      if (url === ZETARAKU) return Response.json(zetaraku);
      return segaPage(init, pages[url]);
    });
    const jacketA = `${ZETARAKU_COVER}/a.png`;
    const jacketB = `${ZETARAKU_COVER}/b.png`;

    const res = await getRating();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        rating: TOTAL_RATING,
        newRatingSongs: [
          { ...SONG_A_MASTER, jacket: jacketA },
          { ...SONG_B_MASTER, jacket: jacketB },
          MYSTERY,
        ],
        oldRatingSongs: [
          { ...SONG_A_EXPERT, jacket: jacketA },
          { ...SONG_B_ULTIMA, jacket: jacketB },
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
      error: { code: 'FETCH_ERROR', message: 'failed to fetch chunithm otoge-db: 502' },
    });
  });
});
