import { MAIMAI_INTL_MAINTENANCE, MAIMAI_URLS } from '@/lib/games/maimai/consts';
import { createGameFetch, createGameSessionFetch } from '@/lib/shared/http';

export const maimaiFetch = createGameFetch(`${MAIMAI_URLS.intl}/home/`, MAIMAI_INTL_MAINTENANCE);

/**
 * `maimaiFetch` that also returns the updated cookie. maimai DX NET rotates `_t` on every
 * response; stateful pages (the friend list pager) need the latest one.
 */
export const maimaiSessionFetch = createGameSessionFetch(
  `${MAIMAI_URLS.intl}/home/`,
  MAIMAI_INTL_MAINTENANCE
);
