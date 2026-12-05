import { Elysia } from 'elysia';
import { z } from 'zod';

import {
  MAIMAI_COMBO_STATUSES,
  MAIMAI_GRADES,
  MAIMAI_PHOTO_ID_PATTERN,
  MAIMAI_SYNC_STATUSES,
  MAIMAI_VERSION_SLUGS,
} from '@/lib/games/maimai/consts';

export const MaimaiDifficulty = z.enum(['basic', 'advanced', 'expert', 'master', 'remaster']);

export const MaimaiVersion = z.enum(MAIMAI_VERSION_SLUGS);

export const MaimaiProfile = z.object({
  name: z.string().nullable().optional(),
  rating: z.object({
    value: z.number().int().nonnegative(),
    color: z.url().nullable().optional(),
  }),
  icon: z.url().nullable().optional(),
  title: z.object({
    value: z.string().nullable().optional(),
    typeUrl: z.url().nullable().optional(),
    type: z.enum(['rainbow', 'gold', 'silver', 'bronze', 'normal']).nullable().optional(),
  }),
  stars: z.number().int().nonnegative().nullable().optional(),
  playCount: z.object({
    versionPlayCount: z.number().int().nonnegative().nullable().optional(),
    totalPlayCount: z.number().int().nonnegative().nullable().optional(),
  }),
  courseRank: z.url().nullable().optional(),
  classRank: z.url().nullable().optional(),
});

export type MaimaiProfile = z.infer<typeof MaimaiProfile>;

export const Circle = z
  .object({
    name: z.string().nullable().optional(),
    class: z.url().nullable().optional(),
  })
  .nullable()
  .optional();

export type Circle = z.infer<typeof Circle>;

export const MaimaiProfileExtended = MaimaiProfile.extend({
  nameplate: z.url().nullable().optional(),
  frame: z.url().nullable().optional(),
  circle: Circle,
});

export type MaimaiProfileExtended = z.infer<typeof MaimaiProfileExtended>;

export const MaimaiRatingSong = z.object({
  name: z.string(),
  type: z.enum(['std', 'dx']),
  difficulty: MaimaiDifficulty,
  level: z.string(),
  internalLevel: z.number(),
  achievement: z.number(),
  dxScore: z.number(),
  rating: z.number().int(),
  jacket: z.url().nullable(),
  combo: z.object({
    type: z.string().nullable(),
    image: z.url().nullable(),
  }),
  sync: z.object({
    type: z.string().nullable(),
    image: z.url().nullable(),
  }),
});

export type MaimaiRatingSong = z.infer<typeof MaimaiRatingSong>;

export const MaimaiRating = z.object({
  rating: z.number().int(),
  newRatingSongs: z.array(MaimaiRatingSong),
  oldRatingSongs: z.array(MaimaiRatingSong),
});

export type MaimaiRating = z.infer<typeof MaimaiRating>;

const Count = z.number().int().nonnegative();

export const MaimaiStatsBucket = z.object({
  charts: Count,
  played: Count,
  grades: z.record(z.enum(MAIMAI_GRADES), Count),
  combo: z.record(z.enum(MAIMAI_COMBO_STATUSES), Count),
  sync: z.record(z.enum(MAIMAI_SYNC_STATUSES), Count),
});

export const MaimaiStats = z.object({
  summary: MaimaiStatsBucket,
  levels: z.array(MaimaiStatsBucket.extend({ level: z.string() })),
});

export type MaimaiStats = z.infer<typeof MaimaiStats>;

/** Album photos can be of UTAGE charts, which the record pages (and MaimaiDifficulty) omit. */
export const MaimaiAlbumDifficulty = z.enum([...MaimaiDifficulty.options, 'utage']);

export type MaimaiAlbumDifficulty = z.infer<typeof MaimaiAlbumDifficulty>;

const MaimaiPhotoId = z.string().regex(MAIMAI_PHOTO_ID_PATTERN);

export const MaimaiAlbumPhoto = z.object({
  name: z.string(),
  type: z.enum(['std', 'dx']),
  difficulty: MaimaiAlbumDifficulty,
  takenAt: z.iso.datetime({ offset: true }),
  photoId: MaimaiPhotoId,
  /** Signed relative link to `/album/{photoId}?token=…`; expires after 1 hour. */
  image: z.string().startsWith('/v1/'),
  sourceUrl: z.url(),
  venue: z.string().nullable(),
});

export type MaimaiAlbumPhoto = z.infer<typeof MaimaiAlbumPhoto>;

export const MaimaiAlbum = z.object({ photos: z.array(MaimaiAlbumPhoto) });

export type MaimaiAlbum = z.infer<typeof MaimaiAlbum>;

// Elysia parses `a=x` to a string and `a=x,y` / `a=x&a=y` to an array. No transform here:
// the OpenAPI generator cannot represent one.
const oneOrMany = <T extends z.ZodType>(item: T) =>
  z.union([z.array(item).min(1), item]).optional();

export const MaimaiStatsQuery = z.object({
  version: oneOrMany(MaimaiVersion),
  difficulty: oneOrMany(MaimaiDifficulty),
});

export type MaimaiStatsQuery = z.infer<typeof MaimaiStatsQuery>;

export const MaimaiServerParams = z.object({
  server: z.enum(['intl', 'jp', 'cn']),
});

export type MaimaiServerParams = z.infer<typeof MaimaiServerParams>;

export const MaimaiAlbumPhotoParams = MaimaiServerParams.extend({ photoId: MaimaiPhotoId });

export type MaimaiAlbumPhotoParams = z.infer<typeof MaimaiAlbumPhotoParams>;

export const MaimaiPhotoLinkQuery = z.object({ token: z.string().min(1) });

export type MaimaiPhotoLinkQuery = z.infer<typeof MaimaiPhotoLinkQuery>;

export const MaimaiCookieHeaders = z.object({
  'x-maimai-cookie': z.string().min(1),
});

export type MaimaiCookieHeaders = z.infer<typeof MaimaiCookieHeaders>;

export const MaimaiProfileResponse = z.object({ data: MaimaiProfileExtended });

export type MaimaiProfileResponse = z.infer<typeof MaimaiProfileResponse>;

export const MaimaiRatingResponse = z.object({ data: MaimaiRating });

export type MaimaiRatingResponse = z.infer<typeof MaimaiRatingResponse>;

export const MaimaiStatsResponse = z.object({ data: MaimaiStats });

export type MaimaiStatsResponse = z.infer<typeof MaimaiStatsResponse>;

export const MaimaiAlbumResponse = z.object({ data: MaimaiAlbum });

export type MaimaiAlbumResponse = z.infer<typeof MaimaiAlbumResponse>;

export const maimaiModel = new Elysia({ name: 'maimai.model' }).model({
  MaimaiProfileResponse,
  MaimaiRatingResponse,
  MaimaiStatsResponse,
  MaimaiAlbumResponse,
});
