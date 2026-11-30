import { describe, expect, it } from 'bun:test';

import {
  capitalizeDifficulty,
  extractToken,
  parseChainFromSrc,
  parseChunithmRatingList,
  parseComboFromSrc,
  parseRatingDifficulty,
} from '@/lib/games/chunithm/parser/rating';

const SAMPLE_HTML = `
<div class="box05 w400">
  <form action="https://chunithm-net-eng.com/mobile/record/musicGenre/sendMusicDetail/" method="post">
    <div class="w388 musiclist_box bg_expert">
      <div class="music_title">Aleph-0</div>
      <div class="play_musicdata_highscore">
        SCORE：<span class="text_b">1,005,037</span>
      </div>
      <div class="play_musicdata_icon clearfix">
        <img src="https://chunithm-net-eng.com/mobile/images/icon_fullcombo.png">
        <img src="https://chunithm-net-eng.com/mobile/images/icon_fullchain2.png">
      </div>
      <input type="hidden" name="diff" value="2"/>
      <input type="hidden" name="genre" value="99"/>
      <input type="hidden" name="idx" value="428" />
    </div>
  </form>
  <form action="https://chunithm-net-eng.com/mobile/record/musicGenre/sendMusicDetail/" method="post">
    <div class="w388 musiclist_box bg_master">
      <div class="music_title">AXION</div>
      <div class="play_musicdata_highscore">
        SCORE：<span class="text_b">992,145</span>
      </div>
      <input type="hidden" name="diff" value="3"/>
      <input type="hidden" name="genre" value="99"/>
      <input type="hidden" name="idx" value="863" />
    </div>
  </form>
</div>
`;

function recordForm(opts: {
  title?: string;
  score?: string;
  idx?: string;
  diff?: string;
  boxClass?: string;
  imgs?: string[];
  titleClass?: string;
}): string {
  const { title, score, idx, diff, boxClass = 'w388 musiclist_box bg_master', imgs = [] } = opts;
  const titleClass = opts.titleClass ?? 'music_title';
  return `
    <form action="https://chunithm-net-eng.com/mobile/record/musicGenre/sendMusicDetail/" method="post">
      <div class="${boxClass}">
        ${title === undefined ? '' : `<div class="${titleClass}">${title}</div>`}
        ${score === undefined ? '' : `<div class="play_musicdata_highscore"><span class="text_b">${score}</span></div>`}
        ${imgs.map((src) => `<img src="${src}">`).join('')}
        ${idx === undefined ? '' : `<input type="hidden" name="idx" value="${idx}" />`}
        ${diff === undefined ? '' : `<input type="hidden" name="diff" value="${diff}" />`}
      </div>
    </form>`;
}

describe('Chunithm rating parser', () => {
  describe('parseRatingDifficulty', () => {
    it('maps index numbers correctly', () => {
      expect(parseRatingDifficulty('0')).toBe('basic');
      expect(parseRatingDifficulty('1')).toBe('advanced');
      expect(parseRatingDifficulty('2')).toBe('expert');
      expect(parseRatingDifficulty('3')).toBe('master');
      expect(parseRatingDifficulty('4')).toBe('ultima');
    });

    it('falls back to CSS classes', () => {
      expect(parseRatingDifficulty(undefined, 'w388 musiclist_box bg_basic')).toBe('basic');
      expect(parseRatingDifficulty(undefined, 'w388 musiclist_box bg_advanced')).toBe('advanced');
      expect(parseRatingDifficulty(undefined, 'w388 musiclist_box bg_expert')).toBe('expert');
      expect(parseRatingDifficulty(undefined, 'w388 musiclist_box bg_master')).toBe('master');
      expect(parseRatingDifficulty(undefined, 'w388 musiclist_box bg_ultima')).toBe('ultima');
    });

    it('defaults to master if unrecognized', () => {
      expect(parseRatingDifficulty(undefined, 'something_else')).toBe('master');
      expect(parseRatingDifficulty()).toBe('master');
    });

    it('prefers the diff index over the CSS class', () => {
      expect(parseRatingDifficulty('0', 'w388 musiclist_box bg_master')).toBe('basic');
    });

    it('falls back to the CSS class for empty, out-of-range or non-numeric diff values', () => {
      expect(parseRatingDifficulty('', 'musiclist_box bg_expert')).toBe('expert');
      expect(parseRatingDifficulty('7', 'musiclist_box bg_advanced')).toBe('advanced');
      expect(parseRatingDifficulty('x', 'musiclist_box bg_basic')).toBe('basic');
      expect(parseRatingDifficulty('2.5', 'musiclist_box bg_ultima')).toBe('ultima');
    });
  });

  describe('capitalizeDifficulty', () => {
    it('capitalizes difficulty names correctly', () => {
      expect(capitalizeDifficulty('basic')).toBe('Basic');
      expect(capitalizeDifficulty('advanced')).toBe('Advanced');
      expect(capitalizeDifficulty('expert')).toBe('Expert');
      expect(capitalizeDifficulty('master')).toBe('Master');
      expect(capitalizeDifficulty('ultima')).toBe('Ultima');
    });
  });

  describe('extractToken', () => {
    it('extracts token from form with input[name="token"]', () => {
      const html = '<form><input type="hidden" name="token" value="test_token_123"/></form>';
      expect(extractToken(html)).toBe('test_token_123');
    });

    it('returns null when token input is missing', () => {
      expect(extractToken('<div>no token</div>')).toBeNull();
    });

    it('trims the token and uses the first token input', () => {
      const html =
        '<form><input name="token" value="  first  "/></form><form><input name="token" value="second"/></form>';
      expect(extractToken(html)).toBe('first');
    });

    it('returns null when the token input is empty', () => {
      expect(extractToken('<form><input name="token" value=""/></form>')).toBeNull();
      expect(extractToken('<form><input name="token"/></form>')).toBeNull();
    });
  });

  describe('parseComboFromSrc & parseChainFromSrc', () => {
    it('parses combo lamps correctly', () => {
      expect(
        parseComboFromSrc('https://chunithm-net-eng.com/mobile/images/icon_fullcombo.png')
      ).toBe('fc');
      expect(
        parseComboFromSrc('https://chunithm-net-eng.com/mobile/images/icon_alljustice.png')
      ).toBe('aj');
      expect(
        parseComboFromSrc('https://chunithm-net-eng.com/mobile/images/icon_alljusticecritical.png')
      ).toBe('ajc');
      expect(parseComboFromSrc('something_else.png')).toBeNull();
    });

    it('parses chain lamps correctly', () => {
      expect(
        parseChainFromSrc('https://chunithm-net-eng.com/mobile/images/icon_fullchain2.png')
      ).toBe('fch');
      expect(
        parseChainFromSrc('https://chunithm-net-eng.com/mobile/images/icon_fullchain.png')
      ).toBe('fch+');
      expect(parseChainFromSrc('something_else.png')).toBeNull();
    });
  });

  describe('parseChunithmRatingList', () => {
    it('parses snippet records correctly including combo and chain', () => {
      const records = parseChunithmRatingList(SAMPLE_HTML);
      expect(records).toHaveLength(2);

      expect(records[0]).toEqual({
        id: '428',
        title: 'Aleph-0',
        difficulty: 'expert',
        score: 1005037,
        combo: 'fc',
        chain: 'fch',
      });

      expect(records[1]).toEqual({
        id: '863',
        title: 'AXION',
        difficulty: 'master',
        score: 992145,
        combo: null,
        chain: null,
      });
    });

    it('returns empty array when no records exist', () => {
      expect(parseChunithmRatingList('<div>No forms here</div>')).toEqual([]);
    });

    it('skips forms missing id, title or score, or with a non-numeric score', () => {
      const html = [
        recordForm({ title: 'No id', score: '1,000,000', diff: '3' }),
        recordForm({ score: '1,000,000', idx: '1', diff: '3' }),
        recordForm({ title: 'No score', idx: '2', diff: '3' }),
        recordForm({ title: 'Bad score', score: '---', idx: '3', diff: '3' }),
        recordForm({ title: 'Kept', score: '1,000,000', idx: '4', diff: '3' }),
      ].join('');

      expect(parseChunithmRatingList(html)).toEqual([
        {
          id: '4',
          title: 'Kept',
          difficulty: 'master',
          score: 1_000_000,
          combo: null,
          chain: null,
        },
      ]);
    });

    it('ignores forms without a .musiclist_box (e.g. the token form)', () => {
      const html = `<form><input name="token" value="abc"/></form>${recordForm({
        title: 'Song',
        score: '900,000',
        idx: '5',
        diff: '2',
      })}`;

      const records = parseChunithmRatingList(html);
      expect(records).toHaveLength(1);
      expect(records[0].id).toBe('5');
      expect(records[0].difficulty).toBe('expert');
    });

    it("parses World's End style titles", () => {
      const html = recordForm({
        title: '  Some WE Song  ',
        titleClass: 'musiclist_worldsend_title',
        score: '1,001,234',
        idx: '8001',
        diff: '4',
      });

      expect(parseChunithmRatingList(html)).toEqual([
        {
          id: '8001',
          title: 'Some WE Song',
          difficulty: 'ultima',
          score: 1_001_234,
          combo: null,
          chain: null,
        },
      ]);
    });

    it('keeps a score of 0', () => {
      const html = recordForm({ title: 'Zero', score: '0', idx: '6', diff: '0' });
      expect(parseChunithmRatingList(html)[0]).toMatchObject({ id: '6', score: 0 });
    });

    it('resolves difficulty from the diff input, falling back to the CSS class', () => {
      const html = [
        recordForm({
          title: 'A',
          score: '1',
          idx: '1',
          diff: '0',
          boxClass: 'musiclist_box bg_master',
        }),
        recordForm({ title: 'B', score: '1', idx: '2', boxClass: 'musiclist_box bg_ultima' }),
        recordForm({ title: 'C', score: '1', idx: '3', boxClass: 'musiclist_box' }),
      ].join('');

      expect(parseChunithmRatingList(html).map((r) => r.difficulty)).toEqual([
        'basic',
        'ultima',
        'master',
      ]);
    });

    it('picks the strongest combo and chain lamp regardless of icon order', () => {
      const base = 'https://chunithm-net-eng.com/mobile/images';
      const html = [
        recordForm({
          title: 'AJC order 1',
          score: '1',
          idx: '1',
          diff: '3',
          imgs: [
            `${base}/icon_fullcombo.png`,
            `${base}/icon_alljustice.png`,
            `${base}/icon_alljusticecritical.png`,
          ],
        }),
        recordForm({
          title: 'AJC order 2',
          score: '1',
          idx: '2',
          diff: '3',
          imgs: [
            `${base}/icon_alljusticecritical.png`,
            `${base}/icon_fullcombo.png`,
            `${base}/icon_alljustice.png`,
          ],
        }),
        recordForm({
          title: 'AJ over FC',
          score: '1',
          idx: '3',
          diff: '3',
          imgs: [`${base}/icon_fullcombo.png`, `${base}/icon_alljustice.png`],
        }),
        recordForm({
          title: 'AJ then FC',
          score: '1',
          idx: '4',
          diff: '3',
          imgs: [`${base}/icon_alljustice.png`, `${base}/icon_fullcombo.png`],
        }),
        recordForm({
          title: 'FCH+ over FCH',
          score: '1',
          idx: '5',
          diff: '3',
          imgs: [`${base}/icon_fullchain2.png`, `${base}/icon_fullchain.png`],
        }),
        recordForm({
          title: 'FCH+ then FCH',
          score: '1',
          idx: '6',
          diff: '3',
          imgs: [`${base}/icon_fullchain.png`, `${base}/icon_fullchain2.png`],
        }),
      ].join('');

      const records = parseChunithmRatingList(html);
      expect(records.map((r) => [r.combo, r.chain])).toEqual([
        ['ajc', null],
        ['ajc', null],
        ['aj', null],
        ['aj', null],
        [null, 'fch+'],
        [null, 'fch+'],
      ]);
    });

    it('ignores unrelated images such as jackets and rank icons', () => {
      const html = recordForm({
        title: 'Song',
        score: '1,009,500',
        idx: '7',
        diff: '3',
        imgs: [
          'https://chunithm-net-eng.com/mobile/img/0123456789abcdef.jpg',
          'https://chunithm-net-eng.com/mobile/images/icon_rank_sssp.png',
        ],
      });

      expect(parseChunithmRatingList(html)[0]).toMatchObject({ combo: null, chain: null });
    });
  });
});
