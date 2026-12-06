import { load } from 'cheerio';

import { MAIMAI_URLS } from '@/lib/games/maimai/consts';
import { maimaiSessionFetch } from '@/lib/games/maimai/http';
import { parseStars, parseTitle } from '@/lib/games/maimai/parser/profile';
import { assertResponsesOk } from '@/lib/shared/http';
import { logger } from '@/lib/shared/logger';
import type { MaimaiFriend } from '@/modules/maimai/model';

export const FRIENDS_URL = `${MAIMAI_URLS.intl}/friend/`;

/** The friend list page after page `page` (1-based); the site's pager submits `type=next`. */
export function nextFriendPageUrl(page: number): string {
  return `${FRIENDS_URL}pages/?idx=${page}&type=next`;
}

// 100 friends at most, 10 per page.
const MAX_FRIEND_PAGES = 10;

const FRIEND_CODE = /^\d+$/;

// "FAVORITE FRIENDS n/20" also contains "FRIENDS".
const FRIEND_COUNT = /(?<!FAVORITE\s*)FRIENDS\s*(\d+)\s*\/\s*\d+/i;

/** The friend total shown on a friend list page (`FRIENDS n/100`), or null when absent. */
export function parseFriendCount(html: string): number | null {
  const match = load(html)('body').text().replace(/\s+/g, ' ').match(FRIEND_COUNT);
  return match ? Number(match[1]) : null;
}

/**
 * Friends in page order; blocks without a friend code, name or rating are skipped. Not deduped:
 * `fetchFriends` drops repeats across nested blocks and pages.
 */
export function parseFriends(html: string): MaimaiFriend[] {
  const $ = load(html);
  const friends: MaimaiFriend[] = [];
  const imageUrl = (src: string | undefined) => (src ? new URL(src, FRIENDS_URL).href : null);

  $('.see_through_block').each((_, element) => {
    const block = $(element);

    // A block wrapping several friends would mix their fields; one card may repeat its own code
    // across forms, so count distinct codes. The pager's page number is also named `idx`.
    const codes = new Set(
      block
        .find('input[name="idx"]:not(.pager)')
        .map((_i, input) => $(input).attr('value')?.trim())
        .get()
    );
    if (codes.size !== 1) return;
    const [friendCode] = codes;
    if (!friendCode || !FRIEND_CODE.test(friendCode)) return;

    const name = block.find('.name_block').first().text().replace(/\s+/g, ' ').trim();
    if (!name) return;

    // `Number('')` is 0, so check the text: a missing rating must skip the block.
    const ratingText = block.find('.rating_block').first().text().trim();
    if (!/^\d+$/.test(ratingText)) return;

    const titleElement = block.find('.trophy_block').first();
    // The count is the text right after the star icon (`<img …icon_star.png>×42`); the icon's
    // parent may hold other text, such as a name ending in "x1".
    const afterStar = block.find('img[src*="icon_star"]').get(0)?.next;

    friends.push({
      friendCode,
      name,
      rating: {
        value: Number(ratingText),
        color: imageUrl(block.find('img[src*="rating_base_"]').first().attr('src')),
      },
      icon: imageUrl(block.find('img[src*="/img/Icon/"]').first().attr('src')),
      title: parseTitle(titleElement.attr('class'), titleElement.text().replace(/\s+/g, ' ')),
      stars: afterStar?.type === 'text' ? parseStars(afterStar.data) : null,
      courseRank: imageUrl(block.find('img[src*="/img/course/"]').first().attr('src')),
      classRank: imageUrl(block.find('img[src*="/img/class/"]').first().attr('src')),
      favorite: block.find('form[action*="/friend/favoriteOff/"]').length > 0,
      rival:
        block.find('form[action*="/friend/rivalOff/"], img[src*="btn_friend_rivaldrop"]').length >
        0,
    });
  });

  return friends;
}

/** One page's HTML and the session cookie to send with the next request. */
async function fetchPage(url: string, cookie: string): Promise<{ html: string; cookie: string }> {
  const { response, cookie: nextCookie } = await maimaiSessionFetch(url, cookie);
  assertResponsesOk('maimai', [response]);
  return { html: await response.text(), cookie: nextCookie };
}

/**
 * Every friend, deduped by friend code in page order. Follows the pager until the `FRIENDS n/100`
 * total is reached, or, when the total is missing, until a page adds no new friend.
 *
 * maimai DX NET rotates `_t` on every response, and answers a pager request carrying an older
 * `_t` with a redirect to the pager URL without its query (page 1 again). So each request sends
 * the cookie returned by the previous one.
 */
export async function fetchFriends(cookie: string): Promise<MaimaiFriend[]> {
  let current = await fetchPage(FRIENDS_URL, cookie);
  const total = parseFriendCount(current.html) ?? Number.POSITIVE_INFINITY;
  const byCode = new Map<string, MaimaiFriend>();

  const addPage = (html: string) => {
    const before = byCode.size;
    for (const friend of parseFriends(html)) {
      if (!byCode.has(friend.friendCode)) byCode.set(friend.friendCode, friend);
    }
    return byCode.size > before;
  };

  addPage(current.html);
  // Sequential: each request needs the previous response's cookie.
  for (let page = 1; page < MAX_FRIEND_PAGES && byCode.size < total; page++) {
    // oxlint-disable-next-line no-await-in-loop
    current = await fetchPage(nextFriendPageUrl(page), current.cookie);
    if (!addPage(current.html)) break;
  }
  if (byCode.size < total && Number.isFinite(total)) {
    logger.warn({ total, found: byCode.size }, 'maimai friend list shorter than its FRIENDS total');
  }
  return [...byCode.values()];
}
