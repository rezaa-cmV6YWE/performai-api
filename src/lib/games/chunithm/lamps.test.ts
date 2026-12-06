import { describe, expect, it, mock } from 'bun:test';

import type { chunithmFetch } from '@/lib/games/chunithm/http';
import { fetchChunithmDifficultyLamps } from '@/lib/games/chunithm/lamps';

const MOCK_EXPERT_HTML = `
<div class="box01 w420">
  <form action="https://chunithm-net-eng.com/mobile/record/musicGenre/sendMusicDetail/" method="post">
    <div class="w388 musiclist_box bg_expert">
      <div class="text_white music_title">Aleph-0</div>
      <div class="play_musicdata_highscore">HIGH SCORE：<span class="text_b">1,005,037</span></div>
      <div class="play_musicdata_icon clearfix">
        <img src="https://chunithm-net-eng.com/mobile/images/icon_fullcombo.png">
        <img src="https://chunithm-net-eng.com/mobile/images/icon_fullchain2.png">
      </div>
      <input type="hidden" name="idx" value="428" />
      <input type="hidden" name="diff" value="2" />
    </div>
  </form>
</div>
`;

const MOCK_MASTER_HTML = `
<div class="box01 w420">
  <form action="https://chunithm-net-eng.com/mobile/record/musicGenre/sendMusicDetail/" method="post">
    <div class="w388 musiclist_box bg_master">
      <div class="text_white music_title">AXION</div>
      <div class="play_musicdata_highscore">HIGH SCORE：<span class="text_b">1,010,000</span></div>
      <div class="play_musicdata_icon clearfix">
        <img src="https://chunithm-net-eng.com/mobile/images/icon_alljusticecritical.png">
        <img src="https://chunithm-net-eng.com/mobile/images/icon_fullchain.png">
      </div>
      <input type="hidden" name="idx" value="863" />
      <input type="hidden" name="diff" value="3" />
    </div>
  </form>
</div>
`;

describe('fetchChunithmDifficultyLamps', () => {
  it('returns empty Map without fetching when token is empty or difficulties array is empty', async () => {
    const fetcher = mock(async () => new Response('', { status: 200 }));
    const unusedFetcher = fetcher as unknown as typeof chunithmFetch;

    const emptyTokenMap = await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=token',
      '',
      ['expert'],
      unusedFetcher
    );
    expect(emptyTokenMap.size).toBe(0);

    const emptyDiffsMap = await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=token',
      'valid_token',
      [],
      unusedFetcher
    );
    expect(emptyDiffsMap.size).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('fetches difficulty pages and collects combo and chain lamps', async () => {
    const requestedUrls: string[] = [];
    const requests: { url: string; init?: RequestInit; cookie: string }[] = [];

    const mockFetcher = (async (url: string, cookie: string, init?: RequestInit) => {
      requestedUrls.push(url);
      requests.push({ url, init, cookie });

      if (url.includes('sendExpert')) {
        return new Response(MOCK_EXPERT_HTML, { status: 200 });
      }
      if (url.includes('sendMaster')) {
        return new Response(MOCK_MASTER_HTML, { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof chunithmFetch;

    const lampsMap = await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=my_token',
      'my_token',
      ['expert', 'master'],
      mockFetcher
    );

    expect(requestedUrls).toHaveLength(2);
    expect(requestedUrls).toContain(
      'https://chunithm-net-eng.com/mobile/record/musicGenre/sendExpert'
    );
    expect(requestedUrls).toContain(
      'https://chunithm-net-eng.com/mobile/record/musicGenre/sendMaster'
    );
    for (const request of requests) {
      expect(request.cookie).toBe('_t=my_token');
      expect(request.init?.method).toBe('POST');
      expect(request.init?.body).toBe('genre=99&token=my_token');
      expect(request.init?.headers).toEqual({
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: 'https://chunithm-net-eng.com/mobile/record/musicGenre/',
      });
    }

    expect(lampsMap.get('428@expert')).toEqual({
      combo: 'fc',
      chain: 'fch',
    });

    expect(lampsMap.get('863@master')).toEqual({
      combo: 'ajc',
      chain: 'fch+',
    });
  });

  it('handles failed fetches gracefully without throwing', async () => {
    const failingFetcher = (async () => {
      throw new Error('Network error');
    }) as unknown as typeof chunithmFetch;

    const lampsMap = await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=token',
      'valid_token',
      ['expert'],
      failingFetcher
    );

    expect(lampsMap.size).toBe(0);
  });

  it('URL-encodes the token in the form body', async () => {
    let body = '';
    const fetcher = (async (_url: string, _cookie: string, init?: RequestInit) => {
      body = String(init?.body);
      return new Response('', { status: 200 });
    }) as unknown as typeof chunithmFetch;

    await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=x',
      'a+b/c=&d',
      ['expert'],
      fetcher
    );

    expect(body).toBe('genre=99&token=a%2Bb%2Fc%3D%26d');
  });

  it('keeps lamps from other difficulties when one request is non-ok or throws', async () => {
    const fetcher = (async (url: string) => {
      if (url.endsWith('sendExpert')) return new Response('Server error', { status: 500 });
      if (url.endsWith('sendBasic')) throw new Error('boom');
      return new Response(MOCK_MASTER_HTML, { status: 200 });
    }) as unknown as typeof chunithmFetch;

    const lampsMap = await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=token',
      'token',
      ['basic', 'expert', 'master'],
      fetcher
    );

    expect([...lampsMap.keys()]).toEqual(['863@master']);
    expect(lampsMap.get('863@master')).toEqual({ combo: 'ajc', chain: 'fch+' });
  });

  it('stores null lamps for played charts without combo or chain icons', async () => {
    const html = `
      <form>
        <div class="musiclist_box bg_master">
          <div class="music_title">AXION</div>
          <div class="play_musicdata_highscore"><span class="text_b">950,000</span></div>
          <input type="hidden" name="idx" value="863" />
          <input type="hidden" name="diff" value="3" />
        </div>
      </form>`;
    const fetcher = (async () =>
      new Response(html, { status: 200 })) as unknown as typeof chunithmFetch;

    const lampsMap = await fetchChunithmDifficultyLamps(
      'https://chunithm-net-eng.com/mobile',
      '_t=token',
      'token',
      ['master'],
      fetcher
    );

    expect(lampsMap.get('863@master')).toEqual({ combo: null, chain: null });
  });
});
