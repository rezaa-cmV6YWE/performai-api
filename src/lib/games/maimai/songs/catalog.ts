import {
  type ChartRef,
  fetchOtogeDbSongs,
  findChart,
  getChartKey,
  type OtogeDbSongs,
} from '@/lib/games/maimai/songs/otoge-db';
import { fetchZetarakuSongs } from '@/lib/games/maimai/songs/zetaraku';
import { fetchSongDataSupplement, withSongDataFallback } from '@/lib/shared/song-data';

/** Chart metadata from OtogeDB, or from zetaraku when OtogeDB cannot be fetched. */
export function fetchMaimaiSongs(): Promise<OtogeDbSongs> {
  return withSongDataFallback('maimai', fetchOtogeDbSongs, fetchZetarakuSongs);
}

/**
 * Adds to `songs` the zetaraku charts for `refs` it has no chart for (songs OtogeDB has not
 * added yet, or charts without a constant there). zetaraku is only fetched when one is missing.
 * The added chart keeps the maimai DX NET jacket when the ref has one.
 */
export async function completeMaimaiSongs(
  songs: OtogeDbSongs,
  refs: readonly ChartRef[]
): Promise<void> {
  if (songs.source === 'zetaraku') return;
  const missing = refs.filter((ref) => !findChart(songs, ref));
  if (missing.length === 0) return;

  const zetaraku = await fetchSongDataSupplement('maimai', missing.length, fetchZetarakuSongs);
  if (!zetaraku) return;

  for (const ref of missing) {
    const chart = findChart(zetaraku, ref);
    if (!chart) continue;
    songs.charts.set(getChartKey(ref.songName, ref.type, ref.difficulty), {
      ...chart,
      imageUrl: ref.imageUrl ?? chart.imageUrl,
    });
  }
}
