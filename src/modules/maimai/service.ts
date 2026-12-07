import { getFcImageUrl, getFsImageUrl, getJacketUrl } from '@/lib/games/maimai/assets';
import { ensureMaimaiSession, loginMaimaiIntl } from '@/lib/games/maimai/auth';
import {
  DIFFICULTIES,
  MAIMAI_URLS,
  MAIMAI_VERSION_SLUGS,
  type MaimaiServer,
} from '@/lib/games/maimai/consts';
import { maimaiFetch } from '@/lib/games/maimai/http';
import { fetchAlbumPhoto, fetchAlbumPhotos } from '@/lib/games/maimai/parser/album';
import { fetchFriends } from '@/lib/games/maimai/parser/friends';
import {
  parseActiveCollection,
  parseCircle,
  parseProfile,
} from '@/lib/games/maimai/parser/profile';
import {
  fetchAllScoreData,
  fetchChartRecords,
  type ScoreData,
} from '@/lib/games/maimai/parser/scores';
import { openPhotoLink, photoLink } from '@/lib/games/maimai/photo-link';
import {
  calculateSongRating,
  computeRatingSongs,
  type RatedScore,
} from '@/lib/games/maimai/rating/calculator';
import { completeMaimaiSongs, fetchMaimaiSongs } from '@/lib/games/maimai/songs/catalog';
import { findChart, type OtogeDbChart } from '@/lib/games/maimai/songs/otoge-db';
import { computeStats } from '@/lib/games/maimai/stats/calculator';
import { assertResponsesOk } from '@/lib/shared/http';
import { normalizeName } from '@/lib/shared/name';
import type { LoginBody } from '@/modules/common/model';
import type {
  MaimaiAlbum,
  MaimaiFriends,
  MaimaiFriendsQuery,
  MaimaiProfileExtended,
  MaimaiRating,
  MaimaiRatingSong,
  MaimaiStats,
  MaimaiStatsQuery,
} from '@/modules/maimai/model';

const PROFILE_PATHS = ['/playerData/', '/collection/nameplate/', '/collection/frame/', '/circle/'];

export abstract class MaimaiService {
  static login({ segaId, password }: LoginBody): Promise<string> {
    return loginMaimaiIntl(segaId, password);
  }

  static async profile(server: MaimaiServer, cookie: string): Promise<MaimaiProfileExtended> {
    const session = await ensureMaimaiSession(cookie);
    const baseUrl = MAIMAI_URLS[server];

    const responses = await Promise.all(
      PROFILE_PATHS.map((path) => maimaiFetch(`${baseUrl}${path}`, session))
    );
    assertResponsesOk('maimai', responses);

    const [profileHtml, nameplateHtml, frameHtml, circleHtml] = await Promise.all(
      responses.map((res) => res.text())
    );

    return {
      ...parseProfile(profileHtml, server),
      nameplate: parseActiveCollection(nameplateHtml, server),
      frame: parseActiveCollection(frameHtml, server),
      circle: parseCircle(circleHtml, server),
    };
  }

  static async rating(cookie: string): Promise<MaimaiRating> {
    const session = await ensureMaimaiSession(cookie);

    const [otogeDb, scores] = await Promise.all([fetchMaimaiSongs(), fetchAllScoreData(session)]);
    await completeMaimaiSongs(otogeDb, scores);

    const ratedScores: RatedScore[] = [];
    for (const score of scores) {
      const chart = findChart(otogeDb, score);
      if (!chart) continue;
      ratedScores.push(rateScore(score, chart, otogeDb.currentVersion));
    }

    const { newRatingSongs, oldRatingSongs, rating } = computeRatingSongs(
      ratedScores,
      otogeDb.currentVersion
    );

    return {
      rating,
      newRatingSongs: newRatingSongs.map(toRatingSong),
      oldRatingSongs: oldRatingSongs.map(toRatingSong),
    };
  }

  static async stats(cookie: string, query: MaimaiStatsQuery): Promise<MaimaiStats> {
    const session = await ensureMaimaiSession(cookie);

    const difficulties =
      query.difficulty === undefined ? DIFFICULTIES : new Set([query.difficulty].flat());
    const difficultyNumbers = [...difficulties].map((d) => DIFFICULTIES.indexOf(d));
    const versionIds =
      query.version === undefined
        ? undefined
        : new Set([query.version].flat().map((slug) => MAIMAI_VERSION_SLUGS.indexOf(slug)));

    // Added versions come from OtogeDB, so it is only needed when filtering by version.
    const [otogeDb, records] = await Promise.all([
      versionIds ? fetchMaimaiSongs() : null,
      fetchChartRecords(session, difficultyNumbers),
    ]);
    if (otogeDb) await completeMaimaiSongs(otogeDb, records);

    const charts = records.filter((record) => {
      if (!versionIds || !otogeDb) return true;
      const chart = findChart(otogeDb, record);
      return chart !== undefined && versionIds.has(chart.addedVersion);
    });

    return computeStats(
      charts.map(({ level, score }) => ({
        level,
        achievement: score?.achievement ?? null,
        fc: score?.fc ?? null,
        fs: score?.fs ?? null,
      }))
    );
  }

  static async album(cookie: string): Promise<MaimaiAlbum> {
    const session = await ensureMaimaiSession(cookie);
    const photos = await fetchAlbumPhotos(session);
    return {
      photos: photos.map((photo) => ({ ...photo, image: photoLink(session, photo.photoId) })),
    };
  }

  static async albumPhoto(token: string, photoId: string): Promise<Blob> {
    return fetchAlbumPhoto(openPhotoLink(token, photoId), photoId);
  }

  static async friends(cookie: string, { name }: MaimaiFriendsQuery): Promise<MaimaiFriends> {
    const friends = await fetchFriends(await ensureMaimaiSession(cookie));
    if (name === undefined) return { friends };
    const needle = normalizeName(name);
    return { friends: friends.filter((friend) => normalizeName(friend.name).includes(needle)) };
  }
}

function rateScore(score: ScoreData, chart: OtogeDbChart, currentVersion: number): RatedScore {
  return {
    ...score,
    internalLevel: chart.internalLevel,
    addedVersion: chart.addedVersion,
    rating: calculateSongRating(score.achievement, chart.internalLevel, currentVersion, score.fc),
    jacket: getJacketUrl(chart.imageUrl),
  };
}

function toRatingSong(score: RatedScore): MaimaiRatingSong {
  return {
    name: score.songName,
    type: score.type,
    difficulty: score.difficulty,
    level: score.level,
    internalLevel: score.internalLevel,
    achievement: score.achievement / 10000,
    dxScore: score.dxScore,
    rating: score.rating,
    jacket: score.jacket,
    combo: {
      type: score.fc,
      image: getFcImageUrl(score.fc),
    },
    sync: {
      type: score.fs,
      image: getFsImageUrl(score.fs),
    },
  };
}
