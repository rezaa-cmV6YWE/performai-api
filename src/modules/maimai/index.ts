import { Elysia } from 'elysia';

import { commonModel, errorBody } from '@/modules/common/model';
import {
  MaimaiAlbumPhotoParams,
  MaimaiCookieHeaders,
  MaimaiFriendsQuery,
  maimaiModel,
  MaimaiPhotoLinkQuery,
  MaimaiServerParams,
  MaimaiStatsQuery,
} from '@/modules/maimai/model';
import { MaimaiService } from '@/modules/maimai/service';

// A photo id always names the same image; the session decides who may see it.
const PHOTO_CACHE_CONTROL = 'private, max-age=86400';

export const maimaiModule = new Elysia({
  name: 'maimai',
  prefix: '/v1/:server/maimai',
  tags: ['Maimai'],
})
  .use(commonModel)
  .use(maimaiModel)
  // Params live on each route: a guard `params` schema replaces a route's own (`/album/:photoId`)
  // once the module is `.use()`d.
  .guard({
    response: {
      401: 'ErrorResponse',
      422: 'ErrorResponse',
      500: 'ErrorResponse',
      501: 'ErrorResponse',
      503: 'ErrorResponse',
    },
    beforeHandle({ params: { server }, status }) {
      if (server !== 'intl') {
        return status(
          501,
          errorBody('NOT_IMPLEMENTED', `server '${server}' not yet supported for maimai`)
        );
      }
    },
  })
  .post('/login', async ({ body }) => ({ data: { cookie: await MaimaiService.login(body) } }), {
    params: MaimaiServerParams,
    body: 'LoginBody',
    response: { 200: 'LoginResponse' },
    detail: {
      summary: 'Login to Maimai DX Intl',
      description: 'Authenticates with SEGA ID and returns a cookie for accessing other endpoints.',
    },
  })
  .get(
    '/profile',
    async ({ params: { server }, headers }) => ({
      data: await MaimaiService.profile(server, headers['x-maimai-cookie']),
    }),
    {
      params: MaimaiServerParams,
      headers: MaimaiCookieHeaders,
      response: { 200: 'MaimaiProfileResponse' },
      detail: {
        summary: 'Get Player Profile',
        description: 'Fetches the player profile including rating, title, and stars.',
      },
    }
  )
  .get(
    '/rating',
    async ({ headers }) => ({ data: await MaimaiService.rating(headers['x-maimai-cookie']) }),
    {
      params: MaimaiServerParams,
      headers: MaimaiCookieHeaders,
      response: { 200: 'MaimaiRatingResponse' },
      detail: {
        summary: 'Get Player Rating',
        description: 'Fetches the top 50 songs that make up the player rating.',
      },
    }
  )
  .get(
    '/stats',
    async ({ headers, query }) => ({
      data: await MaimaiService.stats(headers['x-maimai-cookie'], query),
    }),
    {
      params: MaimaiServerParams,
      headers: MaimaiCookieHeaders,
      query: MaimaiStatsQuery,
      response: { 200: 'MaimaiStatsResponse' },
      detail: {
        summary: 'Get Player Stats',
        description:
          'Counts achievement grades, full combo and full sync lamps over every chart (played or not), with a per-level breakdown. Counts are exact per grade/lamp, not cumulative. Filter with `version` (version slug, e.g. `prism-plus`) and `difficulty`; each accepts one value, a comma-separated list, or repeated keys (not both in one parameter). Omitted filters include everything.',
      },
    }
  )
  .get(
    '/album',
    async ({ headers }) => ({ data: await MaimaiService.album(headers['x-maimai-cookie']) }),
    {
      params: MaimaiServerParams,
      headers: MaimaiCookieHeaders,
      response: { 200: 'MaimaiAlbumResponse' },
      detail: {
        summary: 'Get Player Album',
        description:
          'Lists the photos in the player album (result screens saved at the cabinet), newest first as shown on maimai DX NET: song, chart type, difficulty (including `utage`), time taken (JST) and arcade. `image` is a relative link (`/v1/intl/maimai/album/{photoId}?token=…`) that serves the JPEG without the cookie header, so it works as a plain `<img src>` after prefixing the API origin; it expires after 1 hour, and anyone holding it can load that photo until then. `sourceUrl` is the maimai DX NET URL, which serves the photo only to the player session.',
      },
    }
  )
  .get(
    '/friends',
    async ({ headers, query }) => ({
      data: await MaimaiService.friends(headers['x-maimai-cookie'], query),
    }),
    {
      params: MaimaiServerParams,
      headers: MaimaiCookieHeaders,
      query: MaimaiFriendsQuery,
      response: { 200: 'MaimaiFriendsResponse' },
      detail: {
        summary: 'Get Friends',
        description:
          "Lists the player's friends on maimai DX NET in page order, across every friend list page: friend code, name, icon, rating with its plate color, title with its rarity, dan (course) and class rank badges, stars, and whether they are a favorite or a rival. `name` filters this list by a case-insensitive substring of the friend name (full-width characters match their ASCII form); it does not search for new players to add.",
      },
    }
  )
  .get(
    '/album/:photoId',
    async ({ params: { photoId }, query: { token } }) =>
      new Response(await MaimaiService.albumPhoto(token, photoId), {
        headers: { 'cache-control': PHOTO_CACHE_CONTROL },
      }),
    {
      params: MaimaiAlbumPhotoParams,
      query: MaimaiPhotoLinkQuery,
      response: { 404: 'ErrorResponse' },
      detail: {
        summary: 'Get Album Photo',
        // No 200 entry: @elysiajs/openapi rebuilds `responses` from the route schemas and only
        // emits JSON or text content.
        description:
          'Responds with one album photo (`image/jpeg`) using the session sealed in `token`; no cookie header. `GET /album` returns this link as `image` (relative: prefix the API origin). Returns 401 `AUTH_ERROR` when the link is invalid, for another photo, or expired (1 hour), and 404 `NOT_FOUND` when the player has no photo with that id.',
      },
    }
  );
