import { logger } from '@/lib/shared/logger';

/** Where a song data set came from; zetaraku data is never supplemented with itself. */
export type SongDataSource = 'otoge-db' | 'zetaraku';

/**
 * Song metadata from OtogeDB (`primary`), or from zetaraku (`fallback`) when OtogeDB fails.
 * When both fail, the OtogeDB error is rethrown so clients see the same error as before.
 */
export async function withSongDataFallback<T>(
  game: string,
  primary: () => Promise<T>,
  fallback: () => Promise<T>
): Promise<T> {
  try {
    return await primary();
  } catch (primaryErr) {
    logger.warn({ err: primaryErr, game }, 'otoge-db unavailable, falling back to zetaraku');
    try {
      return await fallback();
    } catch (fallbackErr) {
      logger.warn({ err: fallbackErr, game }, 'zetaraku fallback failed');
      throw primaryErr;
    }
  }
}

/**
 * zetaraku data to fill in charts OtogeDB lacks (not added yet, or no constant yet).
 * Undefined when it cannot be fetched: the request keeps what OtogeDB had.
 */
export async function fetchSongDataSupplement<T>(
  game: string,
  missing: number,
  fetchSupplement: () => Promise<T>
): Promise<T | undefined> {
  logger.debug({ game, missing }, 'charts missing from otoge-db, supplementing from zetaraku');
  try {
    return await fetchSupplement();
  } catch (err) {
    logger.warn({ err, game }, 'zetaraku supplement failed');
    return undefined;
  }
}
