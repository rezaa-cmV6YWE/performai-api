import { FetchError } from '@/lib/errors';
import {
  DIFFICULTIES,
  type Difficulty,
  MAIMAI_UNKNOWN_VERSION,
  ZETARAKU_COVER_URL,
  ZETARAKU_DATA_URL,
} from '@/lib/games/maimai/consts';
import {
  getChartKey,
  latestLaunchedVersion,
  type OtogeDbChart,
  type OtogeDbSongs,
} from '@/lib/games/maimai/songs/otoge-db';
import { DEFAULT_HEADERS, SONG_DATA_TIMEOUT_MS } from '@/lib/shared/consts';
import { upstreamFetch } from '@/lib/shared/http';

interface ZetarakuSheet {
  type: string;
  difficulty: string;
  internalLevelValue: number;
  regions: { intl?: boolean };
  regionOverrides?: { intl?: { internalLevelValue?: number } };
}

interface ZetarakuSong {
  title: string;
  version: string;
  imageName?: string;
  sheets: ZetarakuSheet[];
}

export interface ZetarakuData {
  songs: ZetarakuSong[];
  /** Version names in release order; the index is the version id (as VERSION_MAJOR_MAP). */
  versions: { version: string }[];
}

function isChartType(type: string): type is 'std' | 'dx' {
  return type === 'std' || type === 'dx';
}

function isDifficulty(difficulty: string): difficulty is Difficulty {
  return (DIFFICULTIES as readonly string[]).includes(difficulty);
}

/**
 * Indexes INTL std/dx charts by name. zetaraku jacket names are content hashes that never equal
 * maimai DX NET's, so `byImage` stays empty; a name shared by two songs (same type and
 * difficulty) is left out rather than guessed. Without INTL release dates, INTL availability
 * counts as released for the current version.
 */
export function parseZetarakuSongs(data: ZetarakuData): OtogeDbSongs {
  const versionIds = new Map(data.versions.map(({ version }, id) => [version, id]));
  const charts = new Map<string, OtogeDbChart>();
  const ambiguous = new Set<string>();
  const releasedCounts = new Map<number, number>();

  for (const song of data.songs) {
    const addedVersion = versionIds.get(song.version) ?? MAIMAI_UNKNOWN_VERSION;
    const imageUrl = song.imageName ? `${ZETARAKU_COVER_URL}/${song.imageName}` : undefined;
    let indexed = false;

    for (const sheet of song.sheets) {
      const { type, difficulty } = sheet;
      if (!isChartType(type) || !isDifficulty(difficulty) || sheet.regions.intl !== true) continue;
      const internalLevel =
        sheet.regionOverrides?.intl?.internalLevelValue ?? sheet.internalLevelValue;
      if (!Number.isFinite(internalLevel)) continue;
      indexed = true;

      const key = getChartKey(song.title, type, difficulty);
      if (ambiguous.has(key)) continue;
      if (charts.has(key)) {
        charts.delete(key);
        ambiguous.add(key);
        continue;
      }
      charts.set(key, { title: song.title, internalLevel, addedVersion, imageUrl });
    }

    if (indexed) releasedCounts.set(addedVersion, (releasedCounts.get(addedVersion) ?? 0) + 1);
  }

  return {
    source: 'zetaraku',
    charts,
    byImage: new Map(),
    currentVersion: latestLaunchedVersion(releasedCounts),
  };
}

export async function fetchZetarakuSongs(): Promise<OtogeDbSongs> {
  const res = await upstreamFetch(ZETARAKU_DATA_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(SONG_DATA_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new FetchError(`failed to fetch zetaraku: ${res.status}`, res.status);
  }

  return parseZetarakuSongs((await res.json()) as ZetarakuData);
}
