import { describe, expect, it } from 'bun:test';

import { computeStats, getGrade } from '@/lib/games/maimai/stats/calculator';

describe('getGrade', () => {
  it.each([
    [1_010_000, 'SSS+'],
    [1_005_000, 'SSS+'],
    [1_004_999, 'SSS'],
    [970_000, 'S'],
    [969_999, 'AAA'],
    [799_999, 'BBB'],
    [499_999, 'D'],
    [0, 'D'],
  ] as const)('%i → %s', (achievement, grade) => {
    expect(getGrade(achievement)).toBe(grade);
  });
});

describe('computeStats', () => {
  it('counts charts, played charts, grades and lamps overall and per level', () => {
    const { summary, levels } = computeStats([
      { level: '14+', achievement: 1_005_000, fc: 'ap+', fs: 'fdx+' },
      { level: '14+', achievement: null, fc: null, fs: null },
      { level: '13', achievement: 970_000, fc: null, fs: 'sync' },
    ]);

    expect(summary.charts).toBe(3);
    expect(summary.played).toBe(2);
    expect(summary.grades).toEqual({
      'SSS+': 1,
      SSS: 0,
      'SS+': 0,
      SS: 0,
      'S+': 0,
      S: 1,
      AAA: 0,
      AA: 0,
      A: 0,
      BBB: 0,
      BB: 0,
      B: 0,
      C: 0,
      D: 0,
    });
    expect(summary.combo).toEqual({ 'ap+': 1, ap: 0, 'fc+': 0, fc: 0 });
    expect(summary.sync).toEqual({ 'fdx+': 1, fdx: 0, 'fs+': 0, fs: 0, sync: 1 });

    expect(levels.map((l) => l.level)).toEqual(['14+', '13']);
    expect(levels[0]).toMatchObject({ charts: 2, played: 1 });
    expect(levels[0].grades['SSS+']).toBe(1);
    expect(levels[1]).toMatchObject({ charts: 1, played: 1 });
    expect(levels[1].sync.sync).toBe(1);
  });

  it('orders levels by value with "+" above the plain level and unparseable levels last', () => {
    const { levels } = computeStats(
      ['13', '?', '14', '13+', '15'].map((level) => ({
        level,
        achievement: null,
        fc: null,
        fs: null,
      }))
    );
    expect(levels.map((l) => l.level)).toEqual(['15', '14', '13+', '13', '?']);
  });

  it('returns a zero summary and no levels for no charts', () => {
    const { summary, levels } = computeStats([]);
    expect(summary.charts).toBe(0);
    expect(summary.played).toBe(0);
    expect(Object.values(summary.grades).every((count) => count === 0)).toBe(true);
    expect(levels).toEqual([]);
  });
});
