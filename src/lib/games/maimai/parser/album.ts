import { load } from 'cheerio';

import { GameError } from '@/lib/errors';
import { MAIMAI_URLS } from '@/lib/games/maimai/consts';
import { maimaiFetch } from '@/lib/games/maimai/http';
import { musicTypeFromIcon } from '@/lib/games/maimai/parser/scores';
import { assertResponsesOk } from '@/lib/shared/http';
import type { MaimaiAlbumDifficulty, MaimaiAlbumPhoto } from '@/modules/maimai/model';

export const ALBUM_URL = `${MAIMAI_URLS.intl}/playerData/photo/`;

/** A parsed album photo; the service adds the signed `image` link. */
export type AlbumPhotoRecord = Omit<MaimaiAlbumPhoto, 'image'>;

const PHOTO_PATH = /\/img\/photo\/user\/([0-9A-Za-z]+)$/;

/** maimai DX NET only serves the photo bytes to the player session. */
export function albumPhotoUrl(photoId: string): string {
  return `${MAIMAI_URLS.intl}/img/photo/user/${photoId}`;
}

// `remaster` contains `master`, so it must be tested first.
const DIFFICULTY_CLASSES: readonly MaimaiAlbumDifficulty[] = [
  'utage',
  'remaster',
  'master',
  'expert',
  'advanced',
  'basic',
];

const TAKEN_AT = /(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})/;

/** Album photos in page order; blocks missing a name, difficulty, time or photo are skipped. */
export function parseAlbumPhotos(html: string): AlbumPhotoRecord[] {
  const $ = load(html);
  const photos: AlbumPhotoRecord[] = [];

  $('.m_10.p_5.f_0').each((_, element) => {
    const block = $(element);

    const name = block.find('.black_block').text().replace(/\s+/g, ' ').trim();
    if (!name) return;

    const cls = block.find('.p_r').attr('class') ?? '';
    const difficulty = DIFFICULTY_CLASSES.find((d) => cls.includes(d));
    if (!difficulty) return;

    const type =
      difficulty === 'utage'
        ? 'dx'
        : (musicTypeFromIcon(block.find('.music_kind_icon').attr('src')) ?? 'std');

    const time = block.find('.block_info').text().match(TAKEN_AT);
    if (!time) return;
    const [, y, mo, d, h, mi] = time;
    // The page shows JST.
    const takenAt = `${y}-${mo}-${d}T${h}:${mi}:00+09:00`;

    // The first `img.w_430` pointing at a user photo; the page uses the class for dividers too.
    const photoId = block
      .find('img.w_430')
      .map(
        (_i, img) => new URL($(img).attr('src') ?? '', ALBUM_URL).pathname.match(PHOTO_PATH)?.[1]
      )
      .get()
      .find(Boolean);
    if (!photoId) return;

    const venue = block.find('.see_through_block').text().trim() || null;

    photos.push({
      name,
      type,
      difficulty,
      takenAt,
      photoId,
      sourceUrl: albumPhotoUrl(photoId),
      venue,
    });
  });

  return photos;
}

export async function fetchAlbumPhotos(cookie: string): Promise<AlbumPhotoRecord[]> {
  const res = await maimaiFetch(ALBUM_URL, cookie);
  assertResponsesOk('maimai', [res]);
  return parseAlbumPhotos(await res.text());
}

/** The JPEG bytes of one album photo; 404 NOT_FOUND when the player has no such photo. */
export async function fetchAlbumPhoto(cookie: string, photoId: string): Promise<Blob> {
  const res = await maimaiFetch(albumPhotoUrl(photoId), cookie);
  assertResponsesOk('maimai', [res]);
  const photo = await res.blob();
  if (photo.size > 0) return photo;

  // The photo URL answers 200 with an empty body both for an unknown photo and for a session
  // it does not accept. The album page redirects a bad session to login (AuthError).
  const album = await maimaiFetch(ALBUM_URL, cookie);
  assertResponsesOk('maimai', [album]);
  await album.body?.cancel();
  throw new GameError('photo not found', 'NOT_FOUND', 404);
}
