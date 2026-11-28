import { describe, expect, it } from 'bun:test';

import { MaintenanceError } from '@/lib/errors';
import { CHUNITHM_INTL_MAINTENANCE } from '@/lib/games/chunithm/consts';
import { MAIMAI_INTL_MAINTENANCE } from '@/lib/games/maimai/consts';
import { assertNotMaintenance, getMaintenanceWindow } from '@/lib/shared/maintenance';

describe('getMaintenanceWindow', () => {
  it.each([
    ['2026-09-08T00:59:59.999+09:00', false],
    ['2026-09-08T01:00:00+09:00', true],
    ['2026-09-08T01:59:59.999+09:00', true],
    ['2026-09-08T02:00:00+09:00', false],
    // Wednesday runs until 04:00 JST
    ['2026-09-09T03:59:59.999+09:00', true],
    ['2026-09-09T04:00:00+09:00', false],
  ])('maimai intl at %s is active=%p', (at, active) => {
    expect(getMaintenanceWindow(MAIMAI_INTL_MAINTENANCE, new Date(at)).active).toBe(active);
  });

  it.each([
    ['2026-09-08T03:59:59.999+09:00', false],
    ['2026-09-08T04:00:00+09:00', true],
    ['2026-09-08T07:00:00+09:00', false],
  ])('chunithm intl at %s is active=%p', (at, active) => {
    expect(getMaintenanceWindow(CHUNITHM_INTL_MAINTENANCE, new Date(at)).active).toBe(active);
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
});

function thrown(fn: () => void): unknown {
  try {
    fn();
  } catch (err) {
    return err;
  }
  return undefined;
}

describe('assertNotMaintenance', () => {
  it('reports a 503 inside the scheduled window with its end as Retry-After', () => {
    const err = thrown(() =>
      assertNotMaintenance(
        new Response('', { status: 503 }),
        MAIMAI_INTL_MAINTENANCE,
        new Date('2026-09-08T01:30:00+09:00')
      )
    );
    expect(err).toBeInstanceOf(MaintenanceError);
    expect(err).toMatchObject({
      statusCode: 503,
      code: 'MAINTENANCE',
      message: 'maimai DX NET is under scheduled maintenance (01:00-02:00 JST)',
      retryAfterSeconds: 1800,
    });
  });

  it('reports a 503 outside the window as unscheduled maintenance without Retry-After', () => {
    const err = thrown(() =>
      assertNotMaintenance(
        new Response('', { status: 503 }),
        MAIMAI_INTL_MAINTENANCE,
        new Date('2026-09-08T12:00:00+09:00')
      )
    );
    expect(err).toBeInstanceOf(MaintenanceError);
    expect(err).toMatchObject({
      message: 'maimai DX NET is under maintenance',
      retryAfterSeconds: undefined,
    });
  });

  it('treats a redirect to the gateway maintenance page as maintenance', () => {
    const res = new Response('', {
      status: 302,
      headers: { Location: 'https://lng-tgk-aime-gw.am-all.net/common_auth/maintenance.html' },
    });
    expect(() => assertNotMaintenance(res, CHUNITHM_INTL_MAINTENANCE)).toThrow(MaintenanceError);
  });

  it('leaves error-page redirects and normal pages alone', () => {
    const errorRedirect = new Response('', {
      status: 302,
      headers: { Location: '/maimai-mobile/error/' },
    });
    expect(() => assertNotMaintenance(errorRedirect, MAIMAI_INTL_MAINTENANCE)).not.toThrow();
    expect(() =>
      assertNotMaintenance(new Response('ok', { status: 200 }), MAIMAI_INTL_MAINTENANCE)
    ).not.toThrow();
  });
});
