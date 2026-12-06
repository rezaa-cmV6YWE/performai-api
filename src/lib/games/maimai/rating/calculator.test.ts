import { describe, expect, it } from 'bun:test';

import {
  calculateSongRating,
  computeRatingSongs,
  getRatingFactor,
  type RatedScore,
} from '@/lib/games/maimai/rating/calculator';

// ---------------------------------------------------------------------------
// getRatingFactor
// ---------------------------------------------------------------------------

// Each bracket's lower bound and the value one step (0.0001%) below it. 100.4999, 99.9999,
// 98.9999, 96.9999 and 79.9999 are border brackets of their own; the others fall into the
// bracket below.
describe('getRatingFactor', () => {
  it.each([
    [101.0, 0.224],
    [100.5, 0.224],
    [100.4999, 0.222],
    [100.4998, 0.216],
    [100.0, 0.216],
    [99.9999, 0.214],
    [99.9998, 0.211],
    [99.5, 0.211],
    [99.4999, 0.208],
    [99.0, 0.208],
    [98.9999, 0.206],
    [98.9998, 0.203],
    [98.0, 0.203],
    [97.9999, 0.2],
    [97.0, 0.2],
    [96.9999, 0.176],
    [96.9998, 0.168],
    [94.0, 0.168],
    [93.9999, 0.152],
    [90.0, 0.152],
    [89.9999, 0.136],
    [80.0, 0.136],
    [79.9999, 0.128],
    [79.9998, 0.12],
    [75.0, 0.12],
    [74.9999, 0.112],
    [70.0, 0.112],
    [69.9999, 0.096],
    [60.0, 0.096],
    [59.9999, 0.08],
    [50.0, 0.08],
    [49.9999, 0.064],
    [40.0, 0.064],
    [39.9999, 0.048],
    [30.0, 0.048],
    [29.9999, 0.032],
    [20.0, 0.032],
    [19.9999, 0.016],
    [10.0, 0.016],
    [9.9999, 0],
    [0, 0],
  ] as const)('accuracy %f → factor %f', (accuracy, factor) => {
    expect(getRatingFactor(accuracy)).toBe(factor);
  });
});

// ---------------------------------------------------------------------------
// calculateSongRating
// ---------------------------------------------------------------------------

describe('calculateSongRating', () => {
  // Hand-computed floor(factor * min(accuracy, 100.5) * level) for a 14.0 chart, e.g.
  // 100.4999% → 0.222 * 100.4999 * 14 = 312.35 → 312.
  it.each([
    [1_010_000, 315], // capped at 100.5 → 0.224 * 100.5 * 14 = 315.17
    [1_005_000, 315],
    [1_004_999, 312],
    [1_000_000, 302], // 0.216 * 100 * 14 = 302.4
    [999_999, 299], // 0.214 * 99.9999 * 14 = 299.6
    [995_000, 293], // 0.211 * 99.5 * 14 = 293.9
    [990_000, 288], // 0.208 * 99 * 14 = 288.3
    [989_999, 285], // 0.206 * 98.9999 * 14 = 285.5
    [980_000, 278], // 0.203 * 98 * 14 = 278.5
    [970_000, 271], // 0.2 * 97 * 14 = 271.6
    [969_999, 239], // 0.176 * 96.9999 * 14 = 239.01
    [940_000, 221], // 0.168 * 94 * 14 = 221.09
    [900_000, 191], // 0.152 * 90 * 14 = 191.5
    [800_000, 152], // 0.136 * 80 * 14 = 152.3
    [799_999, 143], // 0.128 * 79.9999 * 14 = 143.35
    [750_000, 126], // 0.12 * 75 * 14 = 126
    [0, 0],
  ] as const)('achievement %i on a 14.0 chart → %i', (achievement, rating) => {
    expect(calculateSongRating(achievement, 14.0, 26, null)).toBe(rating);
  });

  it('floors products that are exact integers instead of dropping below them in floating point', () => {
    // 0.12 * 77.5 * 10 = 93 and 0.152 * 90 * 12.5 = 171 exactly; naive float math lands under.
    expect(calculateSongRating(775_000, 10.0, 26, null)).toBe(93);
    expect(calculateSongRating(900_000, 12.5, 26, null)).toBe(171);
  });

  it('uses the internal level fractionally (14.5 vs 14.0)', () => {
    // 0.224 * 100.5 * 14.5 = 326.42
    expect(calculateSongRating(1_005_200, 14.5, 26, 'fc')).toBe(326);
  });

  it('applies +1 AP bonus on version >= 25 for ap', () => {
    expect(calculateSongRating(1_005_000, 14.5, 25, 'ap')).toBe(327);
  });

  it('applies +1 AP bonus on version >= 25 for ap+', () => {
    expect(calculateSongRating(1_005_000, 14.5, 26, 'ap+')).toBe(327);
  });

  it('does NOT apply AP bonus for fc, fc+ or no lamp (only ap/ap+ get it)', () => {
    expect(calculateSongRating(1_005_000, 14.5, 26, 'fc')).toBe(326);
    expect(calculateSongRating(1_005_000, 14.5, 26, 'fc+')).toBe(326);
    expect(calculateSongRating(1_005_000, 14.5, 26, null)).toBe(326);
  });

  it('does NOT apply AP bonus on versions < 25', () => {
    expect(calculateSongRating(1_005_000, 14.5, 24, 'ap')).toBe(326);
    expect(calculateSongRating(1_005_000, 14.5, 20, 'ap+')).toBe(326);
  });

  it('adds the AP bonus on top of the base rating at lower achievements', () => {
    // AP is possible below SSS+ too (achievement 100.0% → 302 + 1).
    expect(calculateSongRating(1_000_000, 14.0, 26, 'ap')).toBe(303);
  });
});

// ---------------------------------------------------------------------------
// computeRatingSongs
// ---------------------------------------------------------------------------

function makeScore(
  overrides: Partial<RatedScore> & { songName: string; addedVersion: number; rating: number }
): RatedScore {
  return {
    type: 'dx',
    difficulty: 'master',
    difficultyNumber: 3,
    level: '14',
    achievement: 1000000,
    dxScore: 1000,
    fc: 'fc',
    fs: 'fs',
    internalLevel: 14.0,
    jacket: null,
    ...overrides,
  };
}

describe('computeRatingSongs', () => {
  it('takes the top 15 new and top 35 old songs, never spilling one pool into the other', () => {
    const scores: RatedScore[] = [];
    for (let i = 1; i <= 20; i++) {
      scores.push(makeScore({ songName: `New ${i}`, addedVersion: 25, rating: 300 + i }));
    }
    for (let i = 1; i <= 40; i++) {
      scores.push(makeScore({ songName: `Old ${i}`, addedVersion: 20, rating: 200 + i }));
    }

    const { newRatingSongs, oldRatingSongs, rating } = computeRatingSongs(scores, 26);
    // New 6..20 (306..320) and Old 6..40 (206..240); the leftovers are dropped, not carried over.
    expect(newRatingSongs.map((s) => s.songName)).toEqual(
      Array.from({ length: 15 }, (_, i) => `New ${20 - i}`)
    );
    expect(oldRatingSongs.map((s) => s.songName)).toEqual(
      Array.from({ length: 35 }, (_, i) => `Old ${40 - i}`)
    );
    expect(rating).toBe(4695 + 7805);
  });

  it('keeps fewer than 15/35 songs when the player has fewer', () => {
    const scores = [
      makeScore({ songName: 'New', addedVersion: 26, rating: 300 }),
      makeScore({ songName: 'Old', addedVersion: 10, rating: 200 }),
    ];
    const { newRatingSongs, oldRatingSongs, rating } = computeRatingSongs(scores, 26);
    expect(newRatingSongs.map((s) => s.songName)).toEqual(['New']);
    expect(oldRatingSongs.map((s) => s.songName)).toEqual(['Old']);
    expect(rating).toBe(500);
  });

  it('picks the highest-rated songs first', () => {
    const scores: RatedScore[] = [
      makeScore({ songName: 'Low', addedVersion: 25, rating: 100 }),
      makeScore({ songName: 'High', addedVersion: 25, rating: 500 }),
      makeScore({ songName: 'Mid', addedVersion: 25, rating: 300 }),
    ];
    const { newRatingSongs } = computeRatingSongs(scores, 26);
    expect(newRatingSongs.map((s) => s.songName)).toEqual(['High', 'Mid', 'Low']);
  });

  it('breaks rating ties by achievement (higher achievement comes first)', () => {
    const scores: RatedScore[] = [
      makeScore({ songName: 'A', addedVersion: 25, rating: 300, achievement: 990000 }),
      makeScore({ songName: 'B', addedVersion: 25, rating: 300, achievement: 1000000 }),
    ];
    const { newRatingSongs } = computeRatingSongs(scores, 26);
    expect(newRatingSongs.map((s) => s.songName)).toEqual(['B', 'A']);
  });

  it('does not mutate the input array', () => {
    const scores = [
      makeScore({ songName: 'Low', addedVersion: 25, rating: 100 }),
      makeScore({ songName: 'High', addedVersion: 25, rating: 500 }),
    ];
    computeRatingSongs(scores, 26);
    expect(scores.map((s) => s.songName)).toEqual(['Low', 'High']);
  });

  it('counts the current and previous version as new from MAIMAI_TWO_VERSION_NEW_THRESHOLD on', () => {
    // currentVersion 26 → versionThreshold 25: 25 and 26 are new, 24 is old.
    const scores = [
      makeScore({ songName: 'v26', addedVersion: 26, rating: 300 }),
      makeScore({ songName: 'v25', addedVersion: 25, rating: 299 }),
      makeScore({ songName: 'v24', addedVersion: 24, rating: 298 }),
    ];
    const { newRatingSongs, oldRatingSongs } = computeRatingSongs(scores, 26);
    expect(newRatingSongs.map((s) => s.songName)).toEqual(['v26', 'v25']);
    expect(oldRatingSongs.map((s) => s.songName)).toEqual(['v24']);
  });

  it('applies the two-version window at exactly MAIMAI_TWO_VERSION_NEW_THRESHOLD', () => {
    // currentVersion 25 → versionThreshold 24.
    const scores = [
      makeScore({ songName: 'v25', addedVersion: 25, rating: 300 }),
      makeScore({ songName: 'v24', addedVersion: 24, rating: 299 }),
      makeScore({ songName: 'v23', addedVersion: 23, rating: 298 }),
    ];
    const { newRatingSongs, oldRatingSongs } = computeRatingSongs(scores, 25);
    expect(newRatingSongs.map((s) => s.songName)).toEqual(['v25', 'v24']);
    expect(oldRatingSongs.map((s) => s.songName)).toEqual(['v23']);
  });

  it('treats currentVersion < MAIMAI_TWO_VERSION_NEW_THRESHOLD as single-version window', () => {
    // currentVersion 24 (< 25) → versionThreshold 24: only addedVersion >= 24 is new.
    const scores: RatedScore[] = [
      makeScore({ songName: 'Exactly 24', addedVersion: 24, rating: 300 }),
      makeScore({ songName: 'Older', addedVersion: 23, rating: 300 }),
    ];
    const { newRatingSongs, oldRatingSongs } = computeRatingSongs(scores, 24);
    expect(newRatingSongs.map((s) => s.songName)).toEqual(['Exactly 24']);
    expect(oldRatingSongs.map((s) => s.songName)).toEqual(['Older']);
  });

  it('returns empty arrays and zero rating for empty input', () => {
    const { newRatingSongs, oldRatingSongs, rating } = computeRatingSongs([], 26);
    expect(newRatingSongs).toEqual([]);
    expect(oldRatingSongs).toEqual([]);
    expect(rating).toBe(0);
  });
});
