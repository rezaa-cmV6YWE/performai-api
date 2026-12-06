import { describe, expect, it } from 'bun:test';

import { parseFriendCount, parseFriends } from '@/lib/games/maimai/parser/friends';

const SEGA = 'https://maimaidx-eng.com/maimai-mobile';
const CODE = '123456789012345';

/** One friend card; `null` omits that part. */
function makeFriendBlock({
  code = CODE,
  name = 'ＰＬＡＹＥＲ',
  rating = '15234',
  ratingPlate = `${SEGA}/img/rating_base_rainbow.png?ver=1.50`,
  icon = `${SEGA}/img/Icon/abc.png`,
  title = 'Title',
  trophy = 'trophy_Gold',
  course = `${SEGA}/img/course/course_rank_08.png`,
  classRank = `${SEGA}/img/class/class_rank_s_03.png`,
  stars = '×42',
  favorite = 'favoriteOff',
  rival = 'rivalOff',
}: {
  code?: string | null;
  name?: string | null;
  rating?: string | null;
  ratingPlate?: string | null;
  icon?: string | null;
  title?: string | null;
  trophy?: string;
  course?: string | null;
  classRank?: string | null;
  stars?: string | null;
  favorite?: string;
  rival?: string | null;
} = {}): string {
  const idx = code === null ? '' : `<input type="hidden" name="idx" value="${code}">`;
  return `
    <div class="see_through_block m_15 p_10 t_l f_0">
      <div class="basic_block p_10 f_0">
        ${icon === null ? '' : `<img class="w_112 f_l" src="${icon}">`}
        ${name === null ? '' : `<div class="name_block t_l f_l f_16 underline">${name}</div>`}
        ${ratingPlate === null ? '' : `<img class="h_30 f_r" src="${ratingPlate}">`}
        ${rating === null ? '' : `<div class="rating_block">${rating}</div>`}
        ${course === null ? '' : `<img class="h_35 f_l" src="${course}">`}
        ${classRank === null ? '' : `<img class="h_35 f_l" src="${classRank}">`}
        ${title === null ? '' : `<div class="trophy_block ${trophy}"><div class="trophy_inner_block"><span>${title}</span></div></div>`}
        ${stars === null ? '' : `<div class="p_l_10 f_l f_14"><img class="h_30 m_5" src="${SEGA}/img/icon_star.png">${stars}</div>`}
      </div>
      <form action="${SEGA}/friend/${favorite}/" method="post">${idx}</form>
      ${rival === null ? '' : `<form action="${SEGA}/friend/${rival}/" method="post">${idx}</form>`}
    </div>
  `;
}

const page = (...blocks: string[]) => `<html><body>${blocks.join('')}</body></html>`;

describe('parseFriends', () => {
  it('parses a full friend card like the profile', () => {
    expect(parseFriends(page(makeFriendBlock()))).toEqual([
      {
        friendCode: CODE,
        name: 'ＰＬＡＹＥＲ',
        rating: { value: 15234, color: `${SEGA}/img/rating_base_rainbow.png?ver=1.50` },
        icon: `${SEGA}/img/Icon/abc.png`,
        title: { value: 'Title', typeUrl: `${SEGA}/img/trophy_gold.png`, type: 'gold' },
        courseRank: `${SEGA}/img/course/course_rank_08.png`,
        classRank: `${SEGA}/img/class/class_rank_s_03.png`,
        stars: 42,
        favorite: true,
        rival: true,
      },
    ]);
  });

  it.each([
    ['favoriteOn', 'rivalOn', false, false],
    ['favoriteOff', 'rivalOn', true, false],
    ['favoriteOn', 'rivalOff', false, true],
  ])('reads %s with %s as favorite=%p, rival=%p', (favorite, rival, isFavorite, isRival) => {
    const [friend] = parseFriends(page(makeFriendBlock({ favorite, rival })));
    expect([friend.favorite, friend.rival]).toEqual([isFavorite, isRival]);
  });

  it('reports a rival marked by the drop-rival button', () => {
    const card = makeFriendBlock({ rival: null }).replace(
      /<\/div>\s*$/,
      `<img src="${SEGA}/img/btn_friend_rivaldrop.png"></div>`
    );
    expect(parseFriends(page(card))[0].rival).toBe(true);
  });

  it('resolves relative images against the friend page', () => {
    const [friend] = parseFriends(page(makeFriendBlock({ icon: '../img/Icon/rel.png' })));
    expect(friend.icon).toBe(`${SEGA}/img/Icon/rel.png`);
  });

  it('returns nulls for missing images and title', () => {
    const [friend] = parseFriends(
      page(
        makeFriendBlock({
          icon: null,
          ratingPlate: null,
          course: null,
          classRank: null,
          title: null,
          stars: null,
        })
      )
    );
    expect(friend).toMatchObject({
      icon: null,
      rating: { value: 15234, color: null },
      title: { value: null },
      courseRank: null,
      classRank: null,
      stars: null,
    });
  });

  it('keeps a title with an unknown rarity, without a type', () => {
    const [friend] = parseFriends(page(makeFriendBlock({ trophy: 'trophy_Unknown' })));
    expect(friend.title).toEqual({ value: 'Title', typeUrl: null, type: null });
  });

  it('collapses whitespace in names', () => {
    const [friend] = parseFriends(page(makeFriendBlock({ name: '  mai \n  lover ' })));
    expect(friend.name).toBe('mai lover');
  });

  it('reads a star count written with a lowercase x', () => {
    const [friend] = parseFriends(page(makeFriendBlock({ stars: 'x7' })));
    expect(friend.stars).toBe(7);
  });

  it('reads only the count after the star icon, not other text in its container', () => {
    const card = makeFriendBlock({ name: 'Rex1', stars: null }).replace(
      '<div class="name_block t_l f_l f_16 underline">Rex1</div>',
      `<div class="name_block t_l f_l f_16 underline">Rex1</div><img src="${SEGA}/img/icon_star.png">×5`
    );
    const [friend] = parseFriends(page(card));
    expect([friend.name, friend.stars]).toEqual(['Rex1', 5]);
  });

  it('returns null stars when no count follows the star icon', () => {
    const card = makeFriendBlock({ stars: null }).replace(
      /<\/div>\s*$/,
      `<div><img src="${SEGA}/img/icon_star.png"><span>Max99</span></div></div>`
    );
    expect(parseFriends(page(card))[0].stars).toBeNull();
  });

  it('skips blocks without a friend code, name or numeric rating, keeping the rest in order', () => {
    const friends = parseFriends(
      page(
        makeFriendBlock({ code: '1', name: 'first' }),
        makeFriendBlock({ code: null, name: 'no code' }),
        makeFriendBlock({ code: 'abc', name: 'bad code' }),
        makeFriendBlock({ code: '2', name: '' }),
        makeFriendBlock({ code: '3', rating: '---' }),
        makeFriendBlock({ code: '4', rating: null }),
        makeFriendBlock({ code: '5', name: 'last' })
      )
    );
    expect(friends.map(({ friendCode, name }) => [friendCode, name])).toEqual([
      ['1', 'first'],
      ['5', 'last'],
    ]);
  });

  it('ignores see-through blocks that are not friends', () => {
    expect(parseFriends(page('<div class="see_through_block">FRIENDS 3/100</div>'))).toEqual([]);
  });

  it('ignores a block wrapping several friends, keeping each friend its own fields', () => {
    const html = page(
      `<div class="see_through_block">${makeFriendBlock({ code: '1', name: 'plain', favorite: 'favoriteOn' })}${makeFriendBlock({ code: '2', name: 'fav' })}</div>`
    );
    expect(
      parseFriends(html).map(({ friendCode, name, favorite }) => [friendCode, name, favorite])
    ).toEqual([
      ['1', 'plain', false],
      ['2', 'fav', true],
    ]);
  });

  it('reads a card that repeats its own code in several forms', () => {
    expect(parseFriends(page(makeFriendBlock())).map(({ friendCode }) => friendCode)).toEqual([
      CODE,
    ]);
  });

  it('does not take the pager page number for a friend code', () => {
    const card = makeFriendBlock().replace(
      /<\/div>\s*$/,
      '<form><input type="hidden" name="idx" value="2" class="pager"></form></div>'
    );
    expect(parseFriends(page(card)).map(({ friendCode }) => friendCode)).toEqual([CODE]);
  });
});

describe('parseFriendCount', () => {
  it('reads the friend total, not the favorite or rival totals', () => {
    const html = page(
      '<div>FAVORITE FRIENDS<span class="f_14 f_b">4</span>/20</div>',
      '<div>FRIENDS<span class="f_14 f_b">23</span>/100</div>',
      '<div>RIVAL<span class="f_14 f_b">1</span>/3</div>'
    );
    expect(parseFriendCount(html)).toBe(23);
  });

  it('returns null when the page shows no total', () => {
    expect(parseFriendCount(page(makeFriendBlock()))).toBeNull();
  });
});
