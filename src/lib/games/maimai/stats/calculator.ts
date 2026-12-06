import {
  MAIMAI_COMBO_STATUSES,
  MAIMAI_GRADE_THRESHOLDS,
  MAIMAI_GRADES,
  MAIMAI_SYNC_STATUSES,
  type MaimaiComboStatus,
  type MaimaiGrade,
  type MaimaiSyncStatus,
} from '@/lib/games/maimai/consts';

export interface StatsChart {
  level: string;
  /** 10000x (e.g. 1005000 for 100.5%); null when the chart has not been played. */
  achievement: number | null;
  fc: string | null;
  fs: string | null;
}

/** Exact counts: each played chart counts once, under its own grade and lamps. */
export interface StatsBucket {
  charts: number;
  played: number;
  grades: Record<MaimaiGrade, number>;
  combo: Record<MaimaiComboStatus, number>;
  sync: Record<MaimaiSyncStatus, number>;
}

export interface LevelStatsBucket extends StatsBucket {
  level: string;
}

export interface Stats {
  summary: StatsBucket;
  levels: LevelStatsBucket[];
}

export function getGrade(achievement: number): MaimaiGrade {
  return MAIMAI_GRADES.find((grade) => achievement >= MAIMAI_GRADE_THRESHOLDS[grade]) ?? 'D';
}

function zeroCounts<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

function emptyBucket(): StatsBucket {
  return {
    charts: 0,
    played: 0,
    grades: zeroCounts(MAIMAI_GRADES),
    combo: zeroCounts(MAIMAI_COMBO_STATUSES),
    sync: zeroCounts(MAIMAI_SYNC_STATUSES),
  };
}

function isOneOf<K extends string>(keys: readonly K[], value: string | null): value is K {
  return value !== null && (keys as readonly string[]).includes(value);
}

function addChart(bucket: StatsBucket, chart: StatsChart): void {
  bucket.charts++;
  if (chart.achievement === null) return;

  bucket.played++;
  bucket.grades[getGrade(chart.achievement)]++;
  if (isOneOf(MAIMAI_COMBO_STATUSES, chart.fc)) bucket.combo[chart.fc]++;
  if (isOneOf(MAIMAI_SYNC_STATUSES, chart.fs)) bucket.sync[chart.fs]++;
}

/** "14+" → 14.5; unparseable levels sort last. */
function levelValue(level: string): number {
  const value = parseFloat(level) + (level.endsWith('+') ? 0.5 : 0);
  return Number.isNaN(value) ? -Infinity : value;
}

export function computeStats(charts: StatsChart[]): Stats {
  const summary = emptyBucket();
  const byLevel = new Map<string, LevelStatsBucket>();

  for (const chart of charts) {
    addChart(summary, chart);
    let bucket = byLevel.get(chart.level);
    if (!bucket) {
      bucket = { level: chart.level, ...emptyBucket() };
      byLevel.set(chart.level, bucket);
    }
    addChart(bucket, chart);
  }

  const levels = [...byLevel.values()].toSorted(
    (a, b) => levelValue(b.level) - levelValue(a.level)
  );

  return { summary, levels };
}
