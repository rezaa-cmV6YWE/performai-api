import { describe, expect, it, mock } from 'bun:test';

import { withSongDataFallback } from '@/lib/shared/song-data';

describe('withSongDataFallback', () => {
  it('returns the primary result without calling the fallback', async () => {
    const fallback = mock(async () => 'fallback');

    expect(await withSongDataFallback('maimai', async () => 'primary', fallback)).toBe('primary');
    expect(fallback).not.toHaveBeenCalled();
  });

  it('returns the fallback result when the primary rejects', async () => {
    const result = await withSongDataFallback(
      'maimai',
      async () => {
        throw new TypeError('network down');
      },
      async () => 'fallback'
    );

    expect(result).toBe('fallback');
  });

  it('rethrows the primary error when both fail', async () => {
    const primaryErr = new Error('otoge-db down');

    await expect(
      withSongDataFallback(
        'chunithm',
        async () => {
          throw primaryErr;
        },
        async () => {
          throw new Error('zetaraku down');
        }
      )
    ).rejects.toBe(primaryErr);
  });
});
