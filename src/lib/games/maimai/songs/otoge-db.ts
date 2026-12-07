import { FetchError } from '@/lib/errors';
import {
  DIFFICULTY_MAP,
  MAIMAI_DEFAULT_VERSION,
  MAIMAI_UNKNOWN_VERSION,
  MAIMAI_VERSION_LAUNCH_MIN_SONGS,
  OTOGEDB_INTL_URL,
  VERSION_MAJOR_MAP,
} from '@/lib/games/maimai/consts';
import { basenameFromUrl } from '@/lib/games/maimai/parser/name';
import { DEFAULT_HEADERS, SONG_DATA_TIMEOUT_MS } from '@/lib/shared/consts';
import { upstreamFetch } from '@/lib/shared/http';
import { normalizeName } from '@/lib/shared/name';
import type { SongDataSource } from '@/lib/shared/song-data';

export interface OtogeDbChart {
  title: string;
  internalLevel: number;
  addedVersion: number;
  /** maimai DX NET jacket file name, or an absolute jacket URL (zetaraku fallback). */
  imageUrl?: string;
}

export interface OtogeDbSongs {
  source: SongDataSource;
  charts: Map<string, OtogeDbChart>;
  byImage: Map<string, OtogeDbChart>;
  currentVersion: number;
}

/** A chart as maimai DX NET lists it. */
export interface ChartRef {
  songName: string;
  imageUrl?: string;
  type: 'std' | 'dx';
  difficulty: string;
}

interface OtogeDbRawSong {
  title: string;
  artist?: string;
  image_url?: string;
  version?: string;
  date_intl_added?: string;
  [key: string]: unknown;
}

export function getChartKey(name: string, type: 'std' | 'dx', difficulty: string): string {
  return `${normalizeName(name)}@${type}@${difficulty}`;
}

export function getImageKey(
  imageUrl: string | undefined,
  type: 'std' | 'dx',
  difficulty: string
): string | undefined {
  const basename = basenameFromUrl(imageUrl);
  if (!basename) return undefined;
  return `${basename}@${type}@${difficulty}`;
}

export function versionCodeToId(code: string): number {
  const major = code.length >= 3 ? Number(code.slice(0, 3)) : NaN;
  if (Number.isNaN(major)) return MAIMAI_UNKNOWN_VERSION;
  return (
    VERSION_MAJOR_MAP[major] ??
    (major > 265 ? 26 + Math.floor((major - 265) / 5) : MAIMAI_UNKNOWN_VERSION)
  );
}

function getTodayYyyymmdd(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/**
 * The current INTL version is the newest one that has launched there. A launch adds a batch of
 * songs at once, while a newer version's songs can trickle in early (collabs, events), so a
 * version only counts once at least MAIMAI_VERSION_LAUNCH_MIN_SONGS of its songs are released.
 */
export function detectCurrentVersion(rawSongs: OtogeDbRawSong[]): number {
  const today = getTodayYyyymmdd();
  const releasedCounts = new Map<number, number>();

  for (const song of rawSongs) {
    const added = song.date_intl_added;
    if (!added || added === '000000' || added > today) continue;
    const id = versionCodeToId(song.version ?? '');
    releasedCounts.set(id, (releasedCounts.get(id) ?? 0) + 1);
  }

  return latestLaunchedVersion(releasedCounts);
}

/** Newest version with at least MAIMAI_VERSION_LAUNCH_MIN_SONGS released songs. */
export function latestLaunchedVersion(releasedCounts: Map<number, number>): number {
  let maxVersion = 0;
  for (const [id, count] of releasedCounts) {
    if (count >= MAIMAI_VERSION_LAUNCH_MIN_SONGS && id > maxVersion) maxVersion = id;
  }

  return maxVersion > 0 ? maxVersion : MAIMAI_DEFAULT_VERSION;
}

const CHART_TYPES = [
  { type: 'std' as const, prefix: 'lev_' },
  { type: 'dx' as const, prefix: 'dx_lev_' },
] as const;

export async function fetchOtogeDbSongs(): Promise<OtogeDbSongs> {
  const res = await upstreamFetch(OTOGEDB_INTL_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(SONG_DATA_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new FetchError(`failed to fetch otoge-db: ${res.status}`, res.status);
  }

  const songs = (await res.json()) as OtogeDbRawSong[];
  const charts = new Map<string, OtogeDbChart>();
  const byImage = new Map<string, OtogeDbChart>();

  for (const song of songs) {
    const baseName = normalizeName(song.title);
    const addedVersion = versionCodeToId(song.version ?? '');
    const imageBasename = basenameFromUrl(song.image_url);

    for (const [suffix, difficulty] of Object.entries(DIFFICULTY_MAP)) {
      for (const { type, prefix } of CHART_TYPES) {
        const levelVal = song[`${prefix}${suffix}_i`];
        if (typeof levelVal === 'string' && levelVal.trim() !== '') {
          const internalLevel = Number(levelVal);
          if (Number.isFinite(internalLevel)) {
            const chart: OtogeDbChart = {
              title: song.title,
              internalLevel,
              addedVersion,
              imageUrl: song.image_url,
            };
            charts.set(getChartKey(baseName, type, difficulty), chart);
            if (imageBasename) {
              const imageKey = getImageKey(imageBasename, type, difficulty);
              if (imageKey) {
                byImage.set(imageKey, chart);
              }
            }
          }
        }
      }
    }
  }

  const currentVersion = detectCurrentVersion(songs);
  return { source: 'otoge-db', charts, byImage, currentVersion };
}

export function findChart(otogeDb: OtogeDbSongs, score: ChartRef): OtogeDbChart | undefined {
  if (score.imageUrl) {
    const imageKey = getImageKey(score.imageUrl, score.type, score.difficulty);
    if (imageKey) {
      const byImage = otogeDb.byImage.get(imageKey);
      if (byImage) return byImage;
    }
  }
  return otogeDb.charts.get(getChartKey(score.songName, score.type, score.difficulty));
}
