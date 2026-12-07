import type { ChunithmServer, Difficulty } from '@/lib/games/chunithm/consts';
import {
  type ChunithmOtogeDb,
  fetchChunithmOtogeDb,
  findChunithmChart,
} from '@/lib/games/chunithm/songs/otoge-db';
import { fetchChunithmZetaraku } from '@/lib/games/chunithm/songs/zetaraku';
import { fetchSongDataSupplement, withSongDataFallback } from '@/lib/shared/song-data';

/** Chart metadata from OtogeDB, or from zetaraku when OtogeDB cannot be fetched. */
export function fetchChunithmSongs(server: ChunithmServer = 'intl'): Promise<ChunithmOtogeDb> {
  return withSongDataFallback(
    'chunithm',
    () => fetchChunithmOtogeDb(server),
    fetchChunithmZetaraku
  );
}

/**
 * `songs` plus zetaraku's charts by title, when a record has no chart in it (songs OtogeDB has
 * not added yet) or only an estimated internal level. zetaraku is only fetched in that case.
 */
export async function completeChunithmSongs(
  songs: ChunithmOtogeDb,
  records: readonly { id: string; title: string; difficulty: Difficulty }[]
): Promise<ChunithmOtogeDb> {
  if (songs.source === 'zetaraku') return songs;
  const missing = records.filter(
    (record) => findChunithmChart(songs, record)?.internalLevelEstimated !== false
  ).length;
  if (missing === 0) return songs;

  const zetaraku = await fetchSongDataSupplement('chunithm', missing, fetchChunithmZetaraku);
  return zetaraku ? { ...songs, byTitle: zetaraku.byTitle } : songs;
}
