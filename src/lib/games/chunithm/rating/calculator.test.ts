import { describe, expect, it } from 'bun:test';

import {
  calculateSongRating,
  calculateWholeRating,
  computeTotalRating,
} from '@/lib/games/chunithm/rating/calculator';

// Single-song rating (VERSE era). Anchors, with IL = internal level:
// SSS+ 1,009,000 IL+2.15 | SSS 1,007,500 IL+2.0 | SS+ 1,005,000 IL+1.5 | SS 1,000,000 IL+1.0
// S+ 990,000 IL+0.6 | S 975,000 IL | A 900,000 IL-5.0 | BBB 800,000 (IL-5)/2 | C 500,000 0
// Between S and A the rating is linear from IL-5 (A) to IL (S), so AAA 950,000 = IL-1.67 and
// AA 925,000 = IL-3.34 (not IL-3.0 as the rounded English tables suggest).
describe('Chunithm rating calculator', () => {
  describe('calculateWholeRating (hundredths of a rating point x 100)', () => {
    it('hits every rank anchor exactly for IL 14.5', () => {
      expect(calculateWholeRating(1_009_000, 14.5)).toBe(166_500); // +2.15
      expect(calculateWholeRating(1_007_500, 14.5)).toBe(165_000); // +2.0
      expect(calculateWholeRating(1_005_000, 14.5)).toBe(160_000); // +1.5
      expect(calculateWholeRating(1_000_000, 14.5)).toBe(155_000); // +1.0
      expect(calculateWholeRating(990_000, 14.5)).toBe(151_000); // +0.6
      expect(calculateWholeRating(975_000, 14.5)).toBe(145_000); // +0
      expect(calculateWholeRating(900_000, 14.5)).toBe(95_000); // -5.0
      expect(calculateWholeRating(800_000, 14.5)).toBe(47_500); // (IL-5)/2
      expect(calculateWholeRating(500_000, 14.5)).toBe(0);
    });

    it('is capped at IL+2.15 above 1,009,000', () => {
      expect(calculateWholeRating(1_009_001, 14.5)).toBe(166_500);
      expect(calculateWholeRating(1_010_000, 14.5)).toBe(166_500);
    });

    it('interpolates linearly with the per-segment slope', () => {
      // SSS..SSS+: +0.01 per 100 points
      expect(calculateWholeRating(1_008_500, 14.5)).toBe(166_000);
      // SS+..SSS: +0.01 per 50 points
      expect(calculateWholeRating(1_006_250, 14.5)).toBe(162_500);
      // SS..SS+: +0.01 per 100 points
      expect(calculateWholeRating(1_002_500, 14.5)).toBe(157_500);
      // S..SS (S+ included): +0.01 per 250 points
      expect(calculateWholeRating(987_500, 14.5)).toBe(150_000);
      // A..S: linear from IL-5 to IL
      expect(calculateWholeRating(937_500, 14.5)).toBe(120_000);
    });

    it('truncates fractional hundredths instead of rounding', () => {
      // 975,003 -> 145,001.2
      expect(calculateWholeRating(975_003, 14.5)).toBe(145_001);
      // 974,999 -> 144,999.33 (just below S)
      expect(calculateWholeRating(974_999, 14.5)).toBe(144_999);
      // AAA 950,000: IL-1.67 (128,333.33)
      expect(calculateWholeRating(950_000, 14.5)).toBe(128_333);
      // AA 925,000: IL-3.34 (111,666.67)
      expect(calculateWholeRating(925_000, 14.5)).toBe(111_666);
      // 650,000: 150,000/300,000 * 47,500 = 23,750 exactly
      expect(calculateWholeRating(650_000, 14.5)).toBe(23_750);
      // 899,999 is just below A: 47,500 + 99,999/100,000 * 47,500 = 94,999.5
      expect(calculateWholeRating(899_999, 14.5)).toBe(94_999);
    });

    it('treats internal levels as exact tenths despite float representation', () => {
      // 12.6 * 10000 = 126000.00000000001 in floating point
      expect(calculateWholeRating(1_000_000, 12.6)).toBe(136_000);
      expect(calculateWholeRating(975_000, 12.6)).toBe(126_000);
      expect(calculateWholeRating(975_000, 13.7)).toBe(137_000);
    });

    it('clamps the A-range base to 0 for internal levels below 5', () => {
      // IL 3.0: A = max(IL-5, 0) = 0, so 900,000 yields 0 and S (975,000) yields IL
      expect(calculateWholeRating(900_000, 3)).toBe(0);
      expect(calculateWholeRating(937_500, 3)).toBe(15_000);
      expect(calculateWholeRating(975_000, 3)).toBe(30_000);
      expect(calculateWholeRating(800_000, 3)).toBe(0);
      expect(calculateWholeRating(700_000, 3)).toBe(0);
    });

    it('returns 0 below 500,000 and for missing or non-positive internal levels', () => {
      expect(calculateWholeRating(499_999, 14.5)).toBe(0);
      expect(calculateWholeRating(0, 14.5)).toBe(0);
      expect(calculateWholeRating(1_009_000, null)).toBe(0);
      expect(calculateWholeRating(1_009_000, undefined)).toBe(0);
      expect(calculateWholeRating(1_009_000, 0)).toBe(0);
      expect(calculateWholeRating(1_009_000, -1)).toBe(0);
    });

    it('is non-decreasing in score and continuous across every rank boundary', () => {
      const il = 14.5;
      let previous = calculateWholeRating(0, il);
      let decreases = 0;
      let jumps = 0;
      for (let score = 1; score <= 1_010_000; score += 1) {
        const current = calculateWholeRating(score, il);
        if (current < previous) decreases += 1;
        // steepest segment (SS+..SSS) gains 2 per point; more means a discontinuity
        if (current - previous > 2) jumps += 1;
        previous = current;
      }
      expect(decreases).toBe(0);
      expect(jumps).toBe(0);
      expect(previous).toBe(166_500);
    });
  });

  describe('calculateSongRating', () => {
    it('returns the rating truncated to 2 decimals at every anchor for IL 14.5', () => {
      expect(calculateSongRating(1_009_000, 14.5)).toBe(16.65);
      expect(calculateSongRating(1_010_000, 14.5)).toBe(16.65);
      expect(calculateSongRating(1_007_500, 14.5)).toBe(16.5);
      expect(calculateSongRating(1_005_000, 14.5)).toBe(16.0);
      expect(calculateSongRating(1_000_000, 14.5)).toBe(15.5);
      expect(calculateSongRating(990_000, 14.5)).toBe(15.1);
      expect(calculateSongRating(975_000, 14.5)).toBe(14.5);
      expect(calculateSongRating(950_000, 14.5)).toBe(12.83);
      expect(calculateSongRating(925_000, 14.5)).toBe(11.16);
      expect(calculateSongRating(900_000, 14.5)).toBe(9.5);
      expect(calculateSongRating(800_000, 14.5)).toBe(4.75);
      expect(calculateSongRating(650_000, 14.5)).toBe(2.37);
      expect(calculateSongRating(500_000, 14.5)).toBe(0);
      expect(calculateSongRating(499_999, 14.5)).toBe(0);
    });

    it('interpolates inside segments', () => {
      expect(calculateSongRating(1_008_500, 14.5)).toBe(16.6);
      expect(calculateSongRating(1_006_250, 14.5)).toBe(16.25);
      expect(calculateSongRating(1_002_500, 14.5)).toBe(15.75);
      expect(calculateSongRating(987_500, 14.5)).toBe(15.0);
    });

    it('truncates (never rounds up) to the hundredth', () => {
      // whole = 165,050 and 165,099 -> still 16.50
      expect(calculateSongRating(1_007_550, 14.5)).toBe(16.5);
      expect(calculateSongRating(1_007_599, 14.5)).toBe(16.5);
      // 974,999 -> 144,999 whole -> 14.49, not 14.5
      expect(calculateSongRating(974_999, 14.5)).toBe(14.49);
    });

    it('returns 0 when internal level is missing or non-positive', () => {
      expect(calculateSongRating(1_009_000, null)).toBe(0);
      expect(calculateSongRating(1_009_000, undefined)).toBe(0);
      expect(calculateSongRating(1_009_000, 0)).toBe(0);
      expect(calculateSongRating(1_009_000, -1)).toBe(0);
    });
  });

  describe('computeTotalRating', () => {
    it('averages 20 new + 30 old slots', () => {
      const newRatingScores = Array(20).fill(15.5);
      const oldRatingScores = Array(30).fill(16.0);
      // (20 * 15.5 + 30 * 16.0) / 50 = 790 / 50 = 15.80
      expect(computeTotalRating(newRatingScores, oldRatingScores)).toBe(15.8);
    });

    it('truncates the average to 2 decimals instead of rounding', () => {
      // 49 * 16.00 + 16.99 = 800.99 -> /50 = 16.0198 -> 16.01
      expect(computeTotalRating(Array(20).fill(16), [...Array(29).fill(16), 16.99])).toBe(16.01);
    });

    it('does not lose a hundredth to floating-point drift in the sum', () => {
      // Exact average is 14.30xx; naive float summation lands just below 14.30 and yields 14.29
      const newRatingScores = [
        13.71, 14.82, 12.26, 14.95, 14.45, 15.95, 13.91, 13.49, 16.04, 12.17, 14.1, 15.27, 15.88,
        13.05, 13.27, 13.61, 15.11, 13.74, 14.17, 15.88,
      ];
      const oldRatingScores = [
        14.75, 15.8, 12.04, 15.58, 15.99, 16.23, 12.5, 13.06, 14.74, 12.68, 13.2, 13.92, 15.1,
        12.24, 15.77, 13, 13.49, 15.26, 14, 13.13, 13.68, 15.1, 16.06, 13.53, 15.58, 13.67, 12.55,
        15.29, 15.95, 15.28,
      ];
      expect(computeTotalRating(newRatingScores, oldRatingScores)).toBe(14.3);
    });

    it('divides by 50 even when fewer than 50 charts were played', () => {
      expect(computeTotalRating(Array(10).fill(16), [])).toBe(3.2);
    });

    it('handles empty lists', () => {
      expect(computeTotalRating([], [])).toBe(0);
    });
  });
});
