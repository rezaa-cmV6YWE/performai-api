import { MaintenanceError } from '@/lib/errors';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const JST_OFFSET_MS = 9 * HOUR_MS;

/** Where the Aime gateway and the game sites send requests during maintenance. */
const MAINTENANCE_REDIRECT = /\/maintenance(?:\.html|\/|$)/;

export interface MaintenanceSchedule {
  /** Display name used in error messages, e.g. 'maimai DX NET'. */
  name: string;
  /** JST hour the daily window opens (inclusive). */
  startHour: number;
  /** JST hour the daily window closes (exclusive). */
  endHour: number;
  /** End-hour overrides by JST weekday (0 = Sunday). */
  weekdayEndHours?: Partial<Record<number, number>>;
}

export interface MaintenanceWindow {
  active: boolean;
  startsAt: Date;
  endsAt: Date;
}

/** The current daily window, or the next one once today's has ended. */
export function getMaintenanceWindow(
  schedule: MaintenanceSchedule,
  now = new Date()
): MaintenanceWindow {
  const time = now.getTime();
  const jst = new Date(time + JST_OFFSET_MS);
  let midnight =
    Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()) - JST_OFFSET_MS;
  let weekday = jst.getUTCDay();
  let endHour = schedule.weekdayEndHours?.[weekday] ?? schedule.endHour;
  if (time >= midnight + endHour * HOUR_MS) {
    midnight += DAY_MS;
    weekday = (weekday + 1) % 7;
    endHour = schedule.weekdayEndHours?.[weekday] ?? schedule.endHour;
  }
  const startsAt = new Date(midnight + schedule.startHour * HOUR_MS);
  const endsAt = new Date(midnight + endHour * HOUR_MS);
  return { active: time >= startsAt.getTime() && time < endsAt.getTime(), startsAt, endsAt };
}

function jstTime(date: Date): string {
  return new Date(date.getTime() + JST_OFFSET_MS).toISOString().slice(11, 16);
}

/**
 * Describes detected maintenance: inside the scheduled window it names the window and when it
 * ends; outside it (emergency maintenance) the end is unknown.
 */
export function maintenanceError(
  schedule: MaintenanceSchedule,
  now = new Date()
): MaintenanceError {
  const window = getMaintenanceWindow(schedule, now);
  if (!window.active) return new MaintenanceError(`${schedule.name} is under maintenance`);
  return new MaintenanceError(
    `${schedule.name} is under scheduled maintenance (${jstTime(window.startsAt)}-${jstTime(window.endsAt)} JST)`,
    Math.ceil((window.endsAt.getTime() - now.getTime()) / 1000)
  );
}

/** Throws MaintenanceError when a SEGA response is a 503 or a redirect to a maintenance page. */
export function assertNotMaintenance(
  res: Response,
  schedule: MaintenanceSchedule,
  now = new Date()
): void {
  const location = res.headers.get('location');
  if (res.status === 503 || (location !== null && MAINTENANCE_REDIRECT.test(location))) {
    throw maintenanceError(schedule, now);
  }
}
