import { load } from 'cheerio';

import { ParseError } from '@/lib/errors';
import { MAIMAI_URLS, type MaimaiServer } from '@/lib/games/maimai/consts';
import type { Circle, MaimaiProfile, MaimaiTitle } from '@/modules/maimai/model';

function resolveUrl(src: string | undefined, server: MaimaiServer): string | null {
  if (!src) return null;
  const origin = new URL(MAIMAI_URLS[server]).origin;
  return src.startsWith('http') ? src : `${origin}${src}`;
}

function parseTitleType(className: string | undefined): MaimaiProfile['title']['type'] {
  if (!className) return null;
  if (className.includes('trophy_Rainbow')) return 'rainbow';
  if (className.includes('trophy_Gold')) return 'gold';
  if (className.includes('trophy_Silver')) return 'silver';
  if (className.includes('trophy_Bronze')) return 'bronze';
  if (className.includes('trophy_Normal')) return 'normal';
  return null;
}

/** A title from its `.trophy_block` class (rarity) and text, with the rarity's plate image. */
export function parseTitle(className: string | undefined, text: string): MaimaiTitle {
  const type = parseTitleType(className);
  return {
    value: text.trim() || null,
    typeUrl: type ? `${MAIMAI_URLS.intl}/img/trophy_${type}.png` : null,
    type,
  };
}

/** The star count from a card's star element text (`×42`, or `x42`); null without one. */
export function parseStars(text: string): number | null {
  const match = text.match(/[×x](\d+)/);
  return match ? Number(match[1]) : null;
}

function parsePlayCounts(text: string): {
  versionPlayCount: number | null;
  totalPlayCount: number | null;
} {
  const versionMatch = text.match(/play count of current version[:：]\s*([\d,]+)/i);
  const totalMatch = text.match(/maimaiDX total play count[:：]\s*([\d,]+)/i);

  return {
    versionPlayCount: versionMatch ? Number(versionMatch[1].replace(/,/g, '')) : null,
    totalPlayCount: totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : null,
  };
}

export function parseProfile(html: string, server: MaimaiServer): MaimaiProfile {
  const $ = load(html);
  const block = $('.see_through_block');

  if (block.length === 0) {
    throw new ParseError('player page did not contain expected profile content');
  }

  const nameElement = block.find('.name_block');
  if (nameElement.length === 0) {
    throw new ParseError('could not find .name_block in player data');
  }
  const name = nameElement.text().trim() || null;

  const ratingElement = block.find('.rating_block');
  if (ratingElement.length === 0) {
    throw new ParseError('could not find .rating_block in player data');
  }
  const ratingText = ratingElement.text().trim();
  const rating = Number(ratingText);
  if (!Number.isFinite(rating) || rating < 0) {
    throw new ParseError(`invalid rating format: ${ratingText}`);
  }
  const ratingColor = ratingElement.siblings('img').attr('src') ?? null;

  const iconElement = block.find('img.w_112');
  const icon = resolveUrl(iconElement.attr('src'), server);

  const titleElement = block.find('.trophy_block');
  const title = parseTitle(titleElement.attr('class'), titleElement.text());

  const stars = parseStars(block.find('.p_l_10.f_l.f_14').text());

  const playCountText = block.find('.t_r.f_12').text().trim();
  const playcounts = parsePlayCounts(playCountText);

  const rankElements = block.find('.h_35.f_l');
  const courseRank = resolveUrl(rankElements.eq(0).attr('src'), server);
  const classRank = resolveUrl(rankElements.eq(1).attr('src'), server);

  return {
    name,
    rating: { value: rating, color: ratingColor },
    icon,
    title,
    stars,
    playCount: {
      ...playcounts,
    },
    courseRank,
    classRank,
  };
}

export function parseActiveCollection(html: string, server: MaimaiServer): string | null {
  const $ = load(html);
  const block = $('.town_block.m_15.p_15.t_l');

  if (block.length === 0) {
    throw new ParseError('collection page did not contain expected content');
  }

  const activeCollectionElement = block.find('.w_396.m_r_10');
  if (activeCollectionElement.length === 0) {
    throw new ParseError('could not find active collection image in collections data');
  }
  const activeCollectionSrc = activeCollectionElement.attr('src');

  return resolveUrl(activeCollectionSrc, server);
}

export function parseCircle(html: string, server: MaimaiServer): Circle {
  const $ = load(html);
  const name = $('.circle_profile_circle_name').text().trim() || null;
  const circleClass = $('.circle_profile_class').children('img').attr('src');

  return {
    name,
    class: resolveUrl(circleClass, server),
  };
}
