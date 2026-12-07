# AGENTS.md

Compact orientation for coding sessions on `performai-api`.

## Stack & runtime

- Standalone **Bun** backend built with **Elysia + Zod + Cheerio**; uses `@elysiajs/openapi` for docs (Scalar UI) and custom cookie handling.
- **Bun** is the package manager, runtime, and test runner. Use `bun install`; do not add `package-lock.json`/`yarn.lock`/`pnpm-lock.yaml`.
- TypeScript, `module: ESNext`, `moduleResolution: Bundler`, `strict: true`.
- Import alias `@/*` maps to `./src/*`. Prefer `@/` imports over relative `../` paths.

## Daily commands

| Command            | What it does                                               |
| ------------------ | ---------------------------------------------------------- |
| `bun start`        | `bun run src/index.ts` — start server in production.       |
| `bun dev`          | `bun run --watch src/index.ts` on `http://localhost:3000`. |
| `bun lint`         | `oxlint .` — lint check.                                   |
| `bun lint:fix`     | `oxlint --fix .` — lint with auto-fix.                     |
| `bun format`       | `oxfmt .` — format files.                                  |
| `bun format:check` | `oxfmt --check .` — check formatting.                      |
| `bun check`        | `oxlint . && oxfmt --check .` — lint and format check.     |
| `bun check:fix`    | `oxlint --fix . && oxfmt .` — auto-fix lint and format.    |
| `bun test`         | Run unit tests with Bun test runner.                       |
| `bun typecheck`    | `tsc --noEmit` — TypeScript type check.                    |

## Entrypoints

- App: `src/app.ts` exports the Elysia `app` (no `.listen`, safe to import in tests); it mounts maimai module at `/v1/:server/maimai`, chunithm module at `/v1/:server/chunithm`, redirects `GET /` to `/docs`, and serves OpenAPI spec and Scalar docs via `@elysiajs/openapi`.
- Server entry: `src/index.ts` imports `app` and listens on port 3000 locally (configurable via `PORT` env var).
- Maimai module: `src/modules/maimai/index.ts` (controller), `src/modules/maimai/service.ts` (service), `src/modules/maimai/model.ts` (validation schemas).
- Chunithm module: `src/modules/chunithm/index.ts` (controller), `src/modules/chunithm/service.ts` (service), `src/modules/chunithm/model.ts` (validation schemas).

## API shape & Implemented features

- Base path: `/v1/:server/:game`.
- Valid params: `server ∈ {intl, jp, cn}`, `game ∈ {maimai, chunithm, ongeki}`.
- Currently, **`intl/maimai`** is fully implemented, and **`intl/chunithm`** supports login, profile, and rating. All other combos return `501` with error code `NOT_IMPLEMENTED` (or 422 if server is unlisted for the game).
- Response envelope:
  - Success: `{ "data": ... }`
  - Error: `{ "error": { "code": "...", "message": "..." } }`
- Validation errors return HTTP 422 (Elysia default).

### Implemented Endpoints

1. `GET /`: Redirects to `/docs` (interactive API documentation).
2. `GET /docs`: Interactive API documentation powered by Scalar.
3. `GET /docs/json`: OpenAPI specification in JSON format.
4. `POST /v1/intl/maimai/login`: Authenticates with SEGA ID credentials and returns `{ data: { cookie: "..." } }`.
5. `GET /v1/intl/maimai/profile`: Requires `x-maimai-cookie` header. Fetches player profile data.
6. `GET /v1/intl/maimai/rating`: Requires `x-maimai-cookie` header. Calculates New 15 + Old 35 rating breakdown (50 songs total).
7. `GET /v1/intl/maimai/stats`: Requires `x-maimai-cookie` header. Exact grade / full combo / full sync counts over every chart (played or not), as `summary` plus per-level `levels`. Optional `version` (slug from `MAIMAI_VERSION_SLUGS`, e.g. `prism-plus`) and `difficulty` filters; each takes one value, a comma list, or repeated keys.
8. `GET /v1/intl/maimai/album`: Requires `x-maimai-cookie` header. Lists album photos in page order (`name`, `type`, `difficulty` incl. `utage`, `takenAt` JST ISO datetime, `photoId`, `image` signed relative link valid 1 hour, `sourceUrl` maimai DX NET photo URL, `venue`).
9. `GET /v1/intl/maimai/album/:photoId?token=…`: No header; the signed link from `/album` (`image`). Returns the photo JPEG fetched with the sealed session (maimai DX NET answers requests without the session with an empty body). 401 `AUTH_ERROR` for an invalid, mismatched or expired token or a rejected session; 404 `NOT_FOUND` for an unknown photo.
10. `GET /v1/intl/maimai/friends`: Requires `x-maimai-cookie` header. Lists the player's friends in page order across all friend list pages: `friendCode`, `name`, `icon`, plus profile-shaped `rating` (`value`, `color` plate) and `title` (`value`, `typeUrl`, `type` rarity), `courseRank` (dan), `classRank`, `stars`, `favorite`, `rival`. Optional `name` (1–100 chars) filters the existing list by case-insensitive, NFKC-normalized substring; it never uses SEGA's add-friend search.
11. `POST /v1/intl/chunithm/login`: Authenticates with SEGA ID credentials and returns `{ data: { cookie: "..." } }`.
12. `GET /v1/intl/chunithm/profile`: Requires `x-chunithm-cookie` header. Fetches player profile data.
13. `GET /v1/intl/chunithm/rating`: Requires `x-chunithm-cookie` header. Calculates New 20 + Old 30 rating breakdown (50 songs total).

## Architecture & Subsystems

- **Elysia MVC Pattern**: Controller (Elysia instance = `src/modules/{game}/index.ts`, a `guard` holding shared error responses and the server check (chunithm's guard also holds `params`; maimai declares `params` per route, see Editing guidance), instance-level OpenAPI `tags`), Service (`abstract class {Game}Service` with static methods returning domain data in `src/modules/{game}/service.ts`), Model (Zod schemas + types + a `.model()` plugin registering reference models = `src/modules/{game}/model.ts`; shared `ErrorResponse`/`LoginBody`/`LoginResponse`/`errorBody` in `src/modules/common/model.ts`).
- **Global Error Handler (`src/plugins/error-handler.ts`):** `GameError` instances (and subclasses `AuthError`, `FetchError`, `ParseError`, `MaintenanceError`) → their status; `MaintenanceError` also sets `Retry-After` when it carries `retryAfterSeconds`; `VALIDATION` → 422; `NOT_FOUND` → 404; `PARSE` (malformed body) → 400; anything else is logged and returns 500 `INTERNAL_ERROR` with a generic message. All return `{ error: { code, message } }`.
- **Maintenance detection (`src/lib/shared/maintenance.ts`):** `assertNotMaintenance` runs on every SEGA response (inside `followRedirects` and on the direct gateway calls in `sega-auth.ts`): an upstream 503 or a redirect to a `/maintenance` page (e.g. `common_auth/maintenance.html`) throws `MaintenanceError` → 503 `MAINTENANCE`. Per-game `MaintenanceSchedule`s (`MAIMAI_INTL_MAINTENANCE`, `CHUNITHM_INTL_MAINTENANCE` in each game's `consts.ts`) only describe a detected outage (message + `Retry-After` when inside the window); requests are never refused by clock alone.
- **Logging (`src/lib/shared/logger.ts`, `src/plugins/request-logger.ts`):** pino `logger`; JSON lines when `NODE_ENV=production` (set by `bun start`), pino-pretty otherwise; `silent` under `bun test`; `LOG_LEVEL` overrides. `requestLogger` sets `x-request-id`, logs one `request completed` line per request; `requestLog(request)` returns the per-request child logger (used by the error handler: `GameError` → warn, unhandled → error). Upstream calls go through `upstreamFetch` in `src/lib/shared/http.ts` (debug, warn on ≥400/network failure; URL logged without query). Never log cookies, passwords, headers or bodies.
- **OpenAPI Plugin (`src/plugins/openapi.ts`):** `@elysiajs/openapi` configured with Scalar provider at `/docs` and OpenAPI JSON at `/docs/json`. Tagged for Maimai and Chunithm endpoints.
- **Shared SEGA Auth (`src/lib/shared/sega-auth.ts`):** Performs 3-step SEGA ID redirect dance parameterized by `SegaAuthConfig` (`siteId`, `redirectUrl`, `backUrl`, `allowedCookies`); preserves session cookies including `clal` token; provides `refreshSegaSession` to exchange `clal` for fresh IP-bound session cookies (`_t`, `userId`) and `ensureSegaSession` to do so only when the cookie has `clal` but no `_t` (wrapped per game as `ensureMaimaiSession` / `ensureChunithmSession`). Concurrent `ensureSegaSession` calls with the same `clal` share one in-flight exchange: SEGA revokes a `clal` exchanged concurrently.
- **Chunithm lamps (`src/lib/games/chunithm/lamps.ts`):** Fetches per-difficulty record pages to fill combo/chain lamps missing from the rating pages.
- **Friends parser (`src/lib/games/maimai/parser/friends.ts`):** Scrapes `/friend/` `.see_through_block`s with exactly one distinct friend code (`input[name=idx]`, the `.pager` input excluded); images are matched by path (`/img/Icon/`, `rating_base_`, `/img/course/`, `/img/class/`), title via `parseTitle` shared with the profile parser, favorite = `favoriteOff` form, rival = `rivalOff` form or `btn_friend_rivaldrop`. Pages sequentially with `/friend/pages/?idx=N&type=next` (N = the page being left) until the `FRIENDS n/100` total is reached (or a page adds no new code when the total is missing), max 10 pages, deduping by friend code; logs a warning when the list ends short of the total. maimai DX NET rotates `_t` on every response and redirects a pager request with an older `_t` to the pager without its query (page 1 again), so each page request sends the cookie from the previous response (`maimaiSessionFetch`). Checked live: the `_t` bounce, and a full 100-friend list across 10 pages. Card field selectors come from community clients (derakkuma, maimainet-tools, JiETNG).
- **Shared Cookie handling (`src/lib/shared/cookies.ts`):** Custom Set-Cookie parser, cookie bag formatter, and cookie merger avoiding library bugs with comma-containing cookie values (e.g. `Expires`).
- **Shared HTTP client (`src/lib/shared/http.ts`):** `followRedirects` (redirect chasing, cookie jar preservation, `User-Agent`, auth-redirect detection), `createGameFetch(referer)` factory for per-game fetchers, `createGameSessionFetch` (same, also returns the cookie updated by `Set-Cookie`, for stateful pages), and `assertResponsesOk(game, responses)` (401/403 → `AuthError`, other non-ok → `FetchError` with upstream status).
- **Chunithm Rating calculation (`src/lib/games/chunithm/rating/calculator.ts`):** Exact rating formulas mapping score and internal level to individual song rating, and aggregating New 20 + Old 30 (divided by 50) into the overall player rating.
- **Chunithm OtogeDB Integration (`src/lib/games/chunithm/songs/otoge-db.ts`):** Fetches song metadata from OtogeDB (`music-ex-intl.json`) matching song `id` directly to Chunithm-Net's `idx`, resolving chart internal levels and jacket images. Charts without a constant get one estimated from the display level (`internalLevelEstimated`). `findChunithmChart` uses the `idx` chart unless it is missing or estimated, then `byTitle` (normalized title, zetaraku only): a missing chart is taken whole, an estimated one only takes zetaraku's constant, and only when it lies in the INTL level's band ("13" = 13.0–13.4, "13+" = 13.5–13.9; outside means JP re-rated it).
- **Song data fallback and supplement (`src/lib/shared/song-data.ts`, `src/lib/games/{maimai,chunithm}/songs/{catalog,zetaraku}.ts`):** Source is zetaraku arcade-songs (`dp4p6x0xfi5o9.cloudfront.net/{game}/data.json`, as derakkuma/JiETNG/chuni-penguin). (1) Fallback: `fetchMaimaiSongs` / `fetchChunithmSongs` use OtogeDB and, when it throws (incl. the `SONG_DATA_TIMEOUT_MS` 10 s timeout), zetaraku, logging a warning; if both fail the OtogeDB error is rethrown. (2) Supplement: OtogeDB lags new songs/constants, so `completeMaimaiSongs` (rating, version-filtered stats) / `completeChunithmSongs` (rating, concurrent with lamps) fetch zetaraku only when a player chart is missing (CHUNITHM: or has an estimated constant) and the set is not already zetaraku (`source`); a failed supplement is logged and ignored. OtogeDB charts with a constant always win. zetaraku has no CHUNITHM `idx` and hashed maimai jacket names, so charts match by normalized title only; titles shared by several songs are left unmatched. maimai: INTL charts via `regions.intl`, INTL constant overrides, version id = index in `versions`, current version from INTL availability (no INTL dates); supplemented charts keep the maimai DX NET jacket. CHUNITHM constants are JP. zetaraku jackets are absolute cover URLs (`getJacketUrl` passes absolute URLs through).
- **Chunithm Rating parser (`src/lib/games/chunithm/parser/rating.ts`):** Scrapes New 20 and Old 30 entries (`id`, `difficulty`, `score`, `title`) from Chunithm-net HTML.
- **Profile parser (`src/lib/games/maimai/parser/profile.ts`):** Scrapes player details (rating, title, stars, counts) and collection items (nameplate and frame) from HTML using Cheerio selectors.
- **Chunithm Profile parser (`src/lib/games/chunithm/parser/profile.ts`):** Scrapes Chunithm player details (rating, highest rating, level, reborn, overpower, titles, character, frame, team with emblem, play count, currency) and collection items (nameplate) from HTML using Cheerio selectors.
- **Score parser (`src/lib/games/maimai/parser/scores.ts`):** Scrapes score cards across all 5 difficulties (`basic`, `advanced`, `expert`, `master`, `remaster`); `parseChartRecords` / `fetchChartRecords` also keep unplayed charts (`score: null`).
- **Album parser (`src/lib/games/maimai/parser/album.ts`):** Scrapes `playerData/photo/` blocks (song, chart type, difficulty incl. `utage`, JST time taken, photo id from `/img/photo/user/<id>`, arcade) in page order; malformed blocks are skipped. `fetchAlbumPhoto` fetches the bytes; an empty body means unknown photo (404) unless the album page shows the session is invalid (401).
- **Signed photo links (`src/lib/games/maimai/photo-link.ts`):** `photoLink` seals `{ session (clal stripped), photoId, expiry (1 h) }` with AES-256-GCM under a key derived from `PHOTO_URL_SECRET` (≥32 chars, required; `src/index.ts` checks it at startup); `openPhotoLink` rejects forged, other-photo or expired tokens with `AuthError`. Tests set the secret themselves.
- **Stats calculation (`src/lib/games/maimai/stats/calculator.ts`):** Grade thresholds (`MAIMAI_GRADE_THRESHOLDS`), exact grade/combo/sync counts per level for `/stats`; the version filter matches charts to OtogeDB added versions.
- **Name normalizer (`src/lib/shared/name.ts`, `src/lib/games/maimai/parser/name.ts`):** `normalizeName` (shared by both games) converts full-width characters to ASCII (NFKC), lowercases and normalizes whitespace; the maimai file extracts URL basenames.
- **Rating calculation (`src/lib/games/maimai/rating/calculator.ts`):** Accuracy factor table, AP bonus (+1 on version >= 25), New 15 + Old 35 selection.
- **OtogeDB Integration (`src/lib/games/maimai/songs/otoge-db.ts`):** Fetches and matches chart metadata from OtogeDB (`music-ex-intl.json`), maps version codes to internal numbers, and detects current version based on release dates (`latestLaunchedVersion`, shared with the zetaraku source).
- **Asset resolution (`src/lib/games/maimai/assets.ts`):** Resolves absolute URLs for jackets, FC/FS combo badges, and rating tier plates.
- **HTTP clients (`src/lib/games/{maimai,chunithm}/http.ts`):** `maimaiFetch` / `chunithmFetch` built with `createGameFetch` and the game's `Referer`.

## Editing guidance

- **Elysia key concepts**: Method chaining required for types, plugins isolated by default (use `as: 'global'` to export), named plugins for deduplication, order matters.
- **Route params**: declare `params` on each route, not in a `guard`: once the module is `.use()`d, a guard `params` schema replaces a route's own (extra path params like `photoId` get stripped and go unvalidated).
- **Profile/Score parsers**: Uses Cheerio CSS selectors. Adjust selectors in parser files if maimai updates its DOM.
- **User-Agent & Constants**: Centralized in `src/lib/games/maimai/consts.ts`.

## Lint / format

- **Oxlint** ^1.82.0 for linting. Config in `.oxlintrc.json`.
  - Import lint rules enabled: `sort-imports` (member sorting), `import/first`, `import/newline-after-import`, `import/no-duplicates`.
- **Oxfmt** ^0.67.0 for formatting. Config in `.oxfmtrc.json`: single quotes, 2-space indent, `printWidth: 100`, `trailingComma: "es5"`.
  - Built-in `sortImports` enabled with grouping (`builtin` -> `external` -> `internal (@/)` -> `parent/sibling/index`).
- **Husky** ^9.1.7 + **lint-staged** ^17.5.1: pre-commit hook runs `oxlint --fix` and `oxfmt` on staged files. Config in `.lintstagedrc.json`.
- Oxlint and oxfmt ignore `node_modules` and `dist`.

## Operational notes

- Daily maintenance windows (JST, start inclusive/end exclusive): maimai Intl **01:00–02:00**, Wednesdays until 04:00 (since 2026-09-01); CHUNITHM Intl **04:00–07:00**. Unscheduled/emergency maintenance is detected the same way and returned without `Retry-After`.

## References

- [OtogeDB](https://github.com/zvuc/otoge-db)
- [arcade-songs (zetaraku)](https://github.com/zetaraku/arcade-songs)
- [Tomomai](https://github.com/shedaniel/tomomai)
- [Chuni Penguin](https://github.com/beer-psi/chuni-penguin)
- [derakkuma](https://tangled.org/t1c.dev/derakkuma)
- [maimainet-tools](https://github.com/xtpor/maimainet-tools)
- [JiETNG maimai DX bot](https://github.com/Matsuk1/JiETNG-maimai-dx-bot)
- [ElysiaJS](https://elysiajs.com)
