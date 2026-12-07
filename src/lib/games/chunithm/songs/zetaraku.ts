import { FetchError } from '@/lib/errors';
import {
  DIFFICULTIES,
  type Difficulty,
  ZETARAKU_COVER_URL,
  ZETARAKU_DATA_URL,
} from '@/lib/games/chunithm/consts';
import {
  type ChunithmChartMeta,
  type ChunithmOtogeDb,
  type ChunithmSongMeta,
  parseChartConstant,
  parseInternalLevel,
} from '@/lib/games/chunithm/songs/otoge-db';
import { DEFAULT_HEADERS, SONG_DATA_TIMEOUT_MS } from '@/lib/shared/consts';
import { upstreamFetch } from '@/lib/shared/http';
import { normalizeName } from '@/lib/shared/name';

interface ZetarakuSheet {
  type: string;
  difficulty: string;
  level: string;
  internalLevel: string | null;
  regions: { intl?: boolean };
}

interface ZetarakuSong {
  songId: string;
  title: string;
  artist?: string;
  imageName?: string;
  sheets: ZetarakuSheet[];
}

export interface ZetarakuData {
  songs: ZetarakuSong[];
}

function isDifficulty(difficulty: string): difficulty is Difficulty {
  return (DIFFICULTIES as readonly string[]).includes(difficulty);
}

/**
 * Indexes songs with INTL standard charts by normalized title (zetaraku has no CHUNITHM-NET
 * `idx`). A title shared by two such songs is left out rather than guessed. World's End sheets
 * are skipped (not rated). Constants are JP ones; zetaraku has no INTL overrides for CHUNITHM.
 */
export function parseChunithmZetaraku(data: ZetarakuData): ChunithmOtogeDb {
  const byTitle = new Map<string, ChunithmSongMeta>();
  const ambiguous = new Set<string>();

  for (const song of data.songs) {
    const imageUrl = song.imageName ? `${ZETARAKU_COVER_URL}/${song.imageName}` : null;
    const charts: Partial<Record<Difficulty, ChunithmChartMeta>> = {};
    let hasCharts = false;

    for (const sheet of song.sheets) {
      const level = sheet.level.trim();
      if (sheet.type !== 'std' || sheet.regions.intl !== true || level === '') continue;
      if (!isDifficulty(sheet.difficulty)) continue;
      charts[sheet.difficulty] = {
        title: song.title,
        level,
        internalLevel: parseInternalLevel(sheet.internalLevel ?? undefined, level),
        internalLevelEstimated: parseChartConstant(sheet.internalLevel ?? undefined) === null,
        imageUrl,
      };
      hasCharts = true;
    }
    if (!hasCharts) continue;

    const key = normalizeName(song.title);
    if (ambiguous.has(key)) continue;
    if (byTitle.has(key)) {
      byTitle.delete(key);
      ambiguous.add(key);
      continue;
    }
    byTitle.set(key, {
      id: song.songId,
      title: song.title,
      artist: song.artist,
      image: song.imageName,
      charts,
    });
  }

  return { source: 'zetaraku', byId: new Map(), byTitle };
}

export async function fetchChunithmZetaraku(): Promise<ChunithmOtogeDb> {
  const res = await upstreamFetch(ZETARAKU_DATA_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(SONG_DATA_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new FetchError(`failed to fetch chunithm zetaraku: ${res.status}`, res.status);
  }

  return parseChunithmZetaraku((await res.json()) as ZetarakuData);
}
