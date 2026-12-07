import { FetchError } from '@/lib/errors';
import { getJacketUrl } from '@/lib/games/chunithm/assets';
import {
  type ChunithmServer,
  DIFF_KEY_MAP,
  DIFFICULTIES,
  type Difficulty,
  OTOGEDB_INTL_URL,
} from '@/lib/games/chunithm/consts';
import { DEFAULT_HEADERS, SONG_DATA_TIMEOUT_MS } from '@/lib/shared/consts';
import { upstreamFetch } from '@/lib/shared/http';
import { normalizeName } from '@/lib/shared/name';
import type { SongDataSource } from '@/lib/shared/song-data';

export interface ChunithmChartMeta {
  title: string;
  level: string;
  internalLevel: number | null;
  /** True when the source has no chart constant and `internalLevel` comes from `level`. */
  internalLevelEstimated: boolean;
  imageUrl: string | null;
}

export interface ChunithmSongMeta {
  id: string;
  title: string;
  artist?: string;
  image?: string;
  charts: Partial<Record<Difficulty, ChunithmChartMeta>>;
}

export interface ChunithmOtogeDb {
  source: SongDataSource;
  /** Keyed by CHUNITHM-NET `idx` (OtogeDB). */
  byId: Map<string, ChunithmSongMeta>;
  /** Keyed by normalized title, for sources without an `idx` (zetaraku). */
  byTitle: Map<string, ChunithmSongMeta>;
}

interface OtogeDbRawSong {
  id: string;
  title: string;
  artist?: string;
  image?: string;
  lev_bas?: string;
  lev_adv?: string;
  lev_exp?: string;
  lev_mas?: string;
  lev_ult?: string;
  lev_bas_i?: string;
  lev_adv_i?: string;
  lev_exp_i?: string;
  lev_mas_i?: string;
  lev_ult_i?: string;
  [key: string]: unknown;
}

/** A chart constant such as "14.3", or null when blank or not a number. */
export function parseChartConstant(value: string | undefined): number | null {
  if (!value || value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function parseInternalLevel(internalVal?: string, displayVal?: string): number | null {
  const constant = parseChartConstant(internalVal);
  if (constant !== null) return constant;
  if (displayVal && displayVal.trim() !== '') {
    const trimmed = displayVal.trim();
    if (trimmed.endsWith('+')) {
      const base = Number(trimmed.slice(0, -1));
      if (Number.isFinite(base)) return base + 0.7;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

export async function fetchChunithmOtogeDb(
  server: ChunithmServer = 'intl'
): Promise<ChunithmOtogeDb> {
  const res = await upstreamFetch(OTOGEDB_INTL_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(SONG_DATA_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new FetchError(`failed to fetch chunithm otoge-db: ${res.status}`, res.status);
  }

  const rawSongs = (await res.json()) as OtogeDbRawSong[];
  const byId = new Map<string, ChunithmSongMeta>();

  for (const raw of rawSongs) {
    const id = String(raw.id);
    const imageUrl = getJacketUrl(raw.image, server);
    const charts: Partial<Record<Difficulty, ChunithmChartMeta>> = {};

    for (const diff of DIFFICULTIES) {
      const { displayKey, internalKey } = DIFF_KEY_MAP[diff];
      const displayVal = raw[displayKey];
      if (typeof displayVal === 'string' && displayVal.trim() !== '') {
        const rawInternal = raw[internalKey];
        const internalVal = typeof rawInternal === 'string' ? rawInternal : undefined;

        charts[diff] = {
          title: raw.title,
          level: displayVal.trim(),
          internalLevel: parseInternalLevel(internalVal, displayVal),
          internalLevelEstimated: parseChartConstant(internalVal) === null,
          imageUrl,
        };
      }
    }

    byId.set(id, {
      id,
      title: raw.title,
      artist: raw.artist,
      image: raw.image,
      charts,
    });
  }

  return { source: 'otoge-db', byId, byTitle: new Map() };
}

/** Whether `constant` is in the band of display level `level`: "13" is 13.0–13.4, "13+" 13.5–13.9. */
function isInLevelBand(constant: number, level: string): boolean {
  const plus = level.endsWith('+');
  const base = Number(plus ? level.slice(0, -1) : level) + (plus ? 0.5 : 0);
  // Constants have one decimal; the epsilon absorbs float error in `base + 0.5`.
  return constant >= base - 1e-9 && constant < base + 0.5 - 1e-9;
}

/**
 * The chart for a CHUNITHM-NET record: by `idx`, else by title. A title match also replaces an
 * estimated internal level of the `idx` match (keeping its INTL level and jacket), unless the
 * constant falls outside that INTL level (JP re-rated the chart).
 */
export function findChunithmChart(
  otogeDb: ChunithmOtogeDb,
  record: { id: string; title: string; difficulty: Difficulty }
): ChunithmChartMeta | undefined {
  const exact = otogeDb.byId.get(record.id)?.charts[record.difficulty];
  if (exact && !exact.internalLevelEstimated) return exact;
  const titled = otogeDb.byTitle.get(normalizeName(record.title))?.charts[record.difficulty];
  if (!exact) return titled;
  if (!titled || titled.internalLevelEstimated || titled.internalLevel === null) return exact;
  if (!isInLevelBand(titled.internalLevel, exact.level)) return exact;
  return { ...exact, internalLevel: titled.internalLevel, internalLevelEstimated: false };
}
