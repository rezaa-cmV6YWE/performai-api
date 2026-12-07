import type { MaintenanceSchedule } from '@/lib/shared/maintenance';

export const MAIMAI_URLS = {
  intl: 'https://maimaidx-eng.com/maimai-mobile',
  jp: 'https://maimaidx.jp/maimai-mobile',
  cn: 'https://maimai.wahlap.com/maimai-mobile',
} as const;

export type MaimaiServer = keyof typeof MAIMAI_URLS;

export const MAIMAI_BACK_URL = 'https://maimai.sega.com/';

/** Album photo ids, as in `/img/photo/user/<id>` (32 hex digits observed). No `/` or `.`. */
export const MAIMAI_PHOTO_ID_PATTERN = /^[0-9A-Za-z]+$/;

// Intl daily window since 2026-09-01; Wednesdays run until 04:00 JST.
export const MAIMAI_INTL_MAINTENANCE: MaintenanceSchedule = {
  name: 'maimai DX NET',
  startHour: 1,
  endHour: 2,
  weekdayEndHours: { 3: 4 },
};

export const OTOGEDB_INTL_URL =
  'https://raw.githubusercontent.com/zvuc/otoge-db/master/maimai/data/music-ex-intl.json';

/** zetaraku arcade-songs data, used when OtogeDB cannot be fetched. */
export const ZETARAKU_DATA_URL = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai/data.json';
export const ZETARAKU_COVER_URL = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover';

export type Difficulty = 'basic' | 'advanced' | 'expert' | 'master' | 'remaster';

export const DIFFICULTIES: readonly Difficulty[] = [
  'basic',
  'advanced',
  'expert',
  'master',
  'remaster',
] as const;

export const DIFFICULTY_MAP: Record<string, Difficulty> = {
  bas: 'basic',
  adv: 'advanced',
  exp: 'expert',
  mas: 'master',
  remas: 'remaster',
};

export const DIFFICULTY_SELECTORS: Record<number, string> = {
  0: '.music_basic_score_back',
  1: '.music_advanced_score_back',
  2: '.music_expert_score_back',
  3: '.music_master_score_back',
  4: '.music_remaster_score_back',
};

/**
 * Maps major version prefixes from otoge-db (e.g. "100", "200") to non-negative sequential integers.
 * Classic era (maimai -> FiNALE): 0 - 12
 * DX era (DX -> CiRCLE PLUS): 13 - 26
 */
export const VERSION_MAJOR_MAP: Record<number, number> = {
  100: 0, // maimai
  110: 1, // maimai PLUS
  120: 2, // GreeN
  130: 3, // GreeN PLUS
  140: 4, // ORANGE
  150: 5, // ORANGE PLUS
  160: 6, // PiNK
  170: 7, // PiNK PLUS
  180: 8, // MURASAKi
  185: 9, // MURASAKi PLUS
  190: 10, // MiLK
  195: 11, // MiLK PLUS
  199: 12, // FiNALE
  200: 13, // でらっくす (DX)
  205: 14, // でらっくす PLUS
  210: 15, // Splash
  215: 16, // Splash PLUS
  220: 17, // UNiVERSE
  225: 18, // UNiVERSE PLUS
  230: 19, // FESTiVAL
  235: 20, // FESTiVAL PLUS
  240: 21, // BUDDiES
  245: 22, // BUDDiES PLUS
  250: 23, // PRiSM
  255: 24, // PRiSM PLUS
  260: 25, // CiRCLE
  265: 26, // CiRCLE PLUS
};

export const MAIMAI_AP_BONUS_MIN_VERSION = 25; // CiRCLE (260)
export const MAIMAI_TWO_VERSION_NEW_THRESHOLD = 25; // CiRCLE (260)
export const MAIMAI_KIWAMI_MIN_VERSION = 26; // CiRCLE PLUS (265)
export const MAIMAI_DEFAULT_VERSION = 26; // CiRCLE PLUS (265)
/** Released INTL songs a version needs before it counts as launched (launches add 12+ at once). */
export const MAIMAI_VERSION_LAUNCH_MIN_SONGS = 10;

export const FC_ICON_FILES: Record<string, string | undefined> = {
  none: undefined,
  fc: 'fc',
  'fc+': 'fcp',
  ap: 'ap',
  'ap+': 'app',
};

export const FS_ICON_FILES: Record<string, string | undefined> = {
  none: undefined,
  fs: 'fs',
  'fs+': 'fsp',
  fdx: 'fdx',
  'fdx+': 'fdxp',
  sync: 'sync',
};

export const RATING_BADGE_THRESHOLDS = [
  { minRating: 15000, name: 'rainbow' },
  { minRating: 14500, name: 'platinum' },
  { minRating: 14000, name: 'gold' },
  { minRating: 13000, name: 'silver' },
  { minRating: 12000, name: 'bronze' },
  { minRating: 10000, name: 'purple' },
  { minRating: 7000, name: 'red' },
  { minRating: 4000, name: 'orange' },
  { minRating: 2000, name: 'green' },
  { minRating: 1, name: 'blue' },
] as const;

/** Version id for an unknown or missing OtogeDB version code; matches no version slug. */
export const MAIMAI_UNKNOWN_VERSION = -1;

/**
 * Version slugs for API filters; the index is the version id from VERSION_MAJOR_MAP /
 * versionCodeToId. A new game version needs its slug appended here as well as its
 * VERSION_MAJOR_MAP entry.
 */
export const MAIMAI_VERSION_SLUGS = [
  'maimai',
  'maimai-plus',
  'green',
  'green-plus',
  'orange',
  'orange-plus',
  'pink',
  'pink-plus',
  'murasaki',
  'murasaki-plus',
  'milk',
  'milk-plus',
  'finale',
  'dx',
  'dx-plus',
  'splash',
  'splash-plus',
  'universe',
  'universe-plus',
  'festival',
  'festival-plus',
  'buddies',
  'buddies-plus',
  'prism',
  'prism-plus',
  'circle',
  'circle-plus',
] as const;

export type MaimaiVersionSlug = (typeof MAIMAI_VERSION_SLUGS)[number];

/** Achievement grades, best first. */
export const MAIMAI_GRADES = [
  'SSS+',
  'SSS',
  'SS+',
  'SS',
  'S+',
  'S',
  'AAA',
  'AA',
  'A',
  'BBB',
  'BB',
  'B',
  'C',
  'D',
] as const;

export type MaimaiGrade = (typeof MAIMAI_GRADES)[number];

/** Minimum achievement (10000x, e.g. 1005000 for 100.5%) for each grade. */
export const MAIMAI_GRADE_THRESHOLDS: Record<MaimaiGrade, number> = {
  'SSS+': 1_005_000,
  SSS: 1_000_000,
  'SS+': 995_000,
  SS: 990_000,
  'S+': 980_000,
  S: 970_000,
  AAA: 940_000,
  AA: 900_000,
  A: 800_000,
  BBB: 750_000,
  BB: 700_000,
  B: 600_000,
  C: 500_000,
  D: 0,
};

/** Full combo lamps as returned by parseFcFromSrc, best first. */
export const MAIMAI_COMBO_STATUSES = ['ap+', 'ap', 'fc+', 'fc'] as const;

export type MaimaiComboStatus = (typeof MAIMAI_COMBO_STATUSES)[number];

/** Full sync lamps as returned by parseFsFromSrc, best first. */
export const MAIMAI_SYNC_STATUSES = ['fdx+', 'fdx', 'fs+', 'fs', 'sync'] as const;

export type MaimaiSyncStatus = (typeof MAIMAI_SYNC_STATUSES)[number];
