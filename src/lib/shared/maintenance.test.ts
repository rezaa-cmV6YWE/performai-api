import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';

import { MaintenanceError } from '@/lib/errors';
import { CHUNITHM_INTL_MAINTENANCE } from '@/lib/games/chunithm/consts';
import { MAIMAI_INTL_MAINTENANCE } from '@/lib/games/maimai/consts';
import { assertNotMaintenance, getMaintenanceWindow } from '@/lib/shared/maintenance';

// 2026-09-08 is a Tuesday (JST), 09-09 a Wednesday, 09-10 a Thursday.
afterEach(() => {
  setSystemTime();
});

describe('getMaintenanceWindow', () => {
  it.each([
    ['2026-09-08T00:59:59.999+09:00', false],
    ['2026-09-08T01:00:00+09:00', true],
    ['2026-09-08T01:59:59.999+09:00', true],
    ['2026-09-08T02:00:00+09:00', false],
    ['2026-09-08T04:00:00+09:00', false],
    // Wednesday runs until 04:00 JST
    ['2026-09-09T00:59:59.999+09:00', false],
    ['2026-09-09T01:00:00+09:00', true],
    ['2026-09-09T02:00:00+09:00', true],
    ['2026-09-09T03:59:59.999+09:00', true],
    ['2026-09-09T04:00:00+09:00', false],
    // Thursday is back to 02:00
    ['2026-09-10T01:30:00+09:00', true],
    ['2026-09-10T02:00:00+09:00', false],
    ['2026-09-10T03:00:00+09:00', false],
  ])('maimai intl at %s is active=%p', (at, active) => {
    expect(getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date(at)).active).toBe(active);
  });

  it.each([
    ['2026-09-08T03:59:59.999+09:00', false],
    ['2026-09-08T04:00:00+09:00', true],
    ['2026-09-08T06:59:59.999+09:00', true],
    ['2026-09-08T07:00:00+09:00', false],
    // no Wednesday override
    ['2026-09-09T07:00:00+09:00', false],
  ])('chunithm intl at %s is active=%p', (at, active) => {
    expect(getMaintenanceWindow(CHUNITHM_INTL_MAINTENANCE, new Date(at)).active).toBe(active);
  });

  it('returns the current window with its bounds while inside it', () => {
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T01:30:00+09:00'))
    ).toEqual({
      active: true,
      startsAt: new Date('2026-09-08T01:00:00+09:00'),
      endsAt: new Date('2026-09-08T02:00:00+09:00'),
    });
  });

  it("returns today's upcoming window before it opens", () => {
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T00:30:00+09:00'))
    ).toEqual({
      active: false,
      startsAt: new Date('2026-09-08T01:00:00+09:00'),
      endsAt: new Date('2026-09-08T02:00:00+09:00'),
    });
  });

  it('moves to the next window at exactly the end instant (end exclusive)', () => {
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T02:00:00+09:00'))
    ).toEqual({
      active: false,
      startsAt: new Date('2026-09-09T01:00:00+09:00'),
      endsAt: new Date('2026-09-09T04:00:00+09:00'),
    });
  });

  it("uses the next JST day's Wednesday end once Tuesday's window has passed", () => {
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T12:00:00+09:00'))
    ).toEqual({
      active: false,
      startsAt: new Date('2026-09-09T01:00:00+09:00'),
      endsAt: new Date('2026-09-09T04:00:00+09:00'),
    });
  });

  it('drops back to the normal end after the Wednesday window', () => {
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-09T04:00:00+09:00'))
    ).toEqual({
      active: false,
      startsAt: new Date('2026-09-10T01:00:00+09:00'),
      endsAt: new Date('2026-09-10T02:00:00+09:00'),
    });
  });

  it('determines the day in JST, not UTC', () => {
    // 15:30Z on Tuesday is already 00:30 Wednesday in JST.
    expect(getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T15:30:00Z'))).toEqual(
      {
        active: false,
        startsAt: new Date('2026-09-08T16:00:00Z'),
        endsAt: new Date('2026-09-08T19:00:00Z'),
      }
    );
    // 16:00Z is exactly 01:00 JST on Wednesday.
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T16:00:00Z')).active
    ).toBe(true);
    expect(
      getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date('2026-09-08T15:59:59.999Z')).active
    ).toBe(false);
  });

  it('rolls over month and year boundaries', () => {
    expect(
      getMaintenanceWindow(CHUNITHM_INTL_MAINTENANCE, new Date('2026-12-31T12:00:00+09:00'))
    ).toEqual({
      active: false,
      startsAt: new Date('2027-01-01T04:00:00+09:00'),
      endsAt: new Date('2027-01-01T07:00:00+09:00'),
    });
  });

  it('applies the override of Sunday when rolling over from Saturday', () => {
    const schedule = { name: 'Test NET', startHour: 1, endHour: 2, weekdayEndHours: { 0: 5 } };
    // Saturday 2026-09-12 afternoon -> Sunday 2026-09-13
    expect(getMaintenanceWindow(schedule, new Date('2026-09-12T12:00:00+09:00'))).toEqual({
      active: false,
      startsAt: new Date('2026-09-13T01:00:00+09:00'),
      endsAt: new Date('2026-09-13T05:00:00+09:00'),
    });
  });

  it('defaults to the current time', () => {
    setSystemTime(new Date('2026-09-08T01:30:00+09:00'));
    expect(getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE).active).toBe(true);
    setSystemTime(new Date('2026-09-08T12:00:00+09:00'));
    expect(getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE).active).toBe(false);
  });
});

function thrown(fn: () => void): unknown {
  try {
    fn();
  } catch (err) {
    return err;
  }
  return undefined;
}

function check503(schedule: typeof MAIMAI_INTL_MAINTENANCE, at: string): unknown {
  return thrown(() =>
    assertNotMaintenance(new Response('', { status: 503 }), schedule, new Date(at))
  );
}

describe('assertNotMaintenance', () => {
  it('reports a 503 inside the scheduled window with its end as Retry-After', () => {
    const err = check503(MAIMAI_INTL_MAINTENANCE, '2026-09-08T01:30:00+09:00');
    expect(err).toBeInstanceOf(MaintenanceError);
    expect(err).toMatchObject({
      statusCode: 503,
      code: 'MAINTENANCE',
      message: 'maimai DX NET is under scheduled maintenance (01:00-02:00 JST)',
      retryAfterSeconds: 1800,
    });
  });

  it('counts the window start as inside, with the full window as Retry-After', () => {
    expect(check503(MAIMAI_INTL_MAINTENANCE, '2026-09-08T01:00:00+09:00')).toMatchObject({
      message: 'maimai DX NET is under scheduled maintenance (01:00-02:00 JST)',
      retryAfterSeconds: 3600,
    });
  });

  it('rounds Retry-After up to whole seconds', () => {
    expect(check503(MAIMAI_INTL_MAINTENANCE, '2026-09-08T01:59:59.500+09:00')).toMatchObject({
      retryAfterSeconds: 1,
    });
  });

  it('describes the extended Wednesday window', () => {
    expect(check503(MAIMAI_INTL_MAINTENANCE, '2026-09-09T03:00:00+09:00')).toMatchObject({
      message: 'maimai DX NET is under scheduled maintenance (01:00-04:00 JST)',
      retryAfterSeconds: 3600,
    });
  });

  it('describes the CHUNITHM window', () => {
    expect(check503(CHUNITHM_INTL_MAINTENANCE, '2026-09-08T05:00:00+09:00')).toMatchObject({
      message: 'CHUNITHM-NET is under scheduled maintenance (04:00-07:00 JST)',
      retryAfterSeconds: 7200,
    });
  });

  it.each([
    ['2026-09-08T12:00:00+09:00'],
    // the window end is exclusive
    ['2026-09-08T02:00:00+09:00'],
    // Thursday is not extended like Wednesday
    ['2026-09-10T03:00:00+09:00'],
  ])('reports a 503 at %s as unscheduled maintenance without Retry-After', (at) => {
    const err = check503(MAIMAI_INTL_MAINTENANCE, at);
    expect(err).toBeInstanceOf(MaintenanceError);
    expect(err).toMatchObject({
      statusCode: 503,
      code: 'MAINTENANCE',
      message: 'maimai DX NET is under maintenance',
      retryAfterSeconds: undefined,
    });
  });

  it('uses the current time by default', () => {
    setSystemTime(new Date('2026-09-08T01:30:00+09:00'));
    const err = thrown(() =>
      assertNotMaintenance(new Response('', { status: 503 }), MAIMAI_INTL_MAINTENANCE)
    );
    expect(err).toMatchObject({ retryAfterSeconds: 1800 });
  });

  it.each([
    'https://lng-tgk-aime-gw.am-all.net/common_auth/maintenance.html',
    'https://lng-tgk-aime-gw.am-all.net/common_auth/maintenance.html?back=1',
    'https://maimaidx-eng.com/maintenance/',
    '/maintenance',
  ])('treats a redirect to %s as maintenance', (location) => {
    const res = new Response('', { status: 302, headers: { Location: location } });
    const err = thrown(() =>
      assertNotMaintenance(res, CHUNITHM_INTL_MAINTENANCE, new Date('2026-09-08T05:00:00+09:00'))
    );
    expect(err).toBeInstanceOf(MaintenanceError);
    expect(err).toMatchObject({
      statusCode: 503,
      message: 'CHUNITHM-NET is under scheduled maintenance (04:00-07:00 JST)',
      retryAfterSeconds: 7200,
    });
  });

  it.each([500, 502, 404, 429])('does not treat a plain %d as maintenance', (status) => {
    expect(() =>
      assertNotMaintenance(new Response('', { status }), MAIMAI_INTL_MAINTENANCE)
    ).not.toThrow();
  });

  it('leaves error-page and login redirects and normal pages alone', () => {
    for (const location of [
      '/maimai-mobile/error/',
      'https://lng-tgk-aime-gw.am-all.net/common_auth/login?alof=1',
      '/maimai-mobile/home/',
    ]) {
      const res = new Response('', { status: 302, headers: { Location: location } });
      expect(() => assertNotMaintenance(res, MAIMAI_INTL_MAINTENANCE)).not.toThrow();
    }
    expect(() =>
      assertNotMaintenance(new Response('ok', { status: 200 }), MAIMAI_INTL_MAINTENANCE)
    ).not.toThrow();
  });
});
