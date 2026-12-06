import { describe, expect, it } from 'bun:test';

import { computeStats, getGrade } from '@/lib/games/maimai/stats/calculator';

describe('getGrade', () => {
  // Every grade's minimum achievement and the value one step (0.0001%) below it.
  it.each([
    [1_010_000, 'SSS+'],
    [1_005_000, 'SSS+'],
    [1_004_999, 'SSS'],
    [1_000_000, 'SSS'],
    [999_999, 'SS+'],
    [995_000, 'SS+'],
    [994_999, 'SS'],
    [990_000, 'SS'],
    [989_999, 'S+'],
    [980_000, 'S+'],
    [979_999, 'S'],
    [970_000, 'S'],
    [969_999, 'AAA'],
    [940_000, 'AAA'],
    [939_999, 'AA'],
    [900_000, 'AA'],
    [899_999, 'A'],
    [800_000, 'A'],
    [799_999, 'BBB'],
    [750_000, 'BBB'],
    [749_999, 'BB'],
    [700_000, 'BB'],
    [699_999, 'B'],
    [600_000, 'B'],
    [599_999, 'C'],
    [500_000, 'C'],
    [499_999, 'D'],
    [0, 'D'],
  ] as const)('%i → %s', (achievement, grade) => {
    expect(getGrade(achievement)).toBe(grade);
  });
});

const zeroGrades = {
  'SSS+': 0,
  SSS: 0,
  'SS+': 0,
  SS: 0,
  'S+': 0,
  S: 0,
  AAA: 0,
  AA: 0,
  A: 0,
  BBB: 0,
  BB: 0,
  B: 0,
  C: 0,
  D: 0,
};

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

  it('counts an unplayed chart only in charts, never in grades or lamps', () => {
    const { summary, levels } = computeStats([
      { level: '12', achievement: null, fc: null, fs: null },
    ]);
    expect(summary).toMatchObject({ charts: 1, played: 0, grades: zeroGrades });
    expect(levels[0]).toMatchObject({ level: '12', charts: 1, played: 0, grades: zeroGrades });
  });

  it('counts a 0% play as played with grade D (distinct from unplayed)', () => {
    const { summary } = computeStats([{ level: '12', achievement: 0, fc: null, fs: null }]);
    expect(summary).toMatchObject({ charts: 1, played: 1, grades: { ...zeroGrades, D: 1 } });
  });

  it('counts each lamp under its own status and ignores unknown lamp values', () => {
    const { summary } = computeStats([
      { level: '13', achievement: 1_000_000, fc: 'ap', fs: 'fdx' },
      { level: '13', achievement: 1_000_000, fc: 'fc+', fs: 'fs+' },
      { level: '13', achievement: 1_000_000, fc: 'fc', fs: 'fs' },
      { level: '13', achievement: 1_000_000, fc: 'none', fs: 'none' },
    ]);
    expect(summary.combo).toEqual({ 'ap+': 0, ap: 1, 'fc+': 1, fc: 1 });
    expect(summary.sync).toEqual({ 'fdx+': 0, fdx: 1, 'fs+': 1, fs: 1, sync: 0 });
  });

  it('keeps per-level buckets independent of each other', () => {
    const { levels } = computeStats([
      { level: '14', achievement: 1_005_000, fc: 'ap+', fs: null },
      { level: '13', achievement: 940_000, fc: null, fs: null },
    ]);
    expect(levels[0]).toMatchObject({ level: '14', combo: { 'ap+': 1 }, grades: { 'SSS+': 1 } });
    expect(levels[0].grades.AAA).toBe(0);
    expect(levels[1]).toMatchObject({ level: '13', grades: { AAA: 1 } });
    expect(levels[1].combo['ap+']).toBe(0);
  });

  it('returns a zero summary and no levels for no charts', () => {
    const { summary, levels } = computeStats([]);
    expect(summary.charts).toBe(0);
    expect(summary.played).toBe(0);
    expect(summary.grades).toEqual(zeroGrades);
    expect(summary.combo).toEqual({ 'ap+': 0, ap: 0, 'fc+': 0, fc: 0 });
    expect(summary.sync).toEqual({ 'fdx+': 0, fdx: 0, 'fs+': 0, fs: 0, sync: 0 });
    expect(levels).toEqual([]);
  });
});
