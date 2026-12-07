# Performai API

![kaleidxscope](./assets/kaleidx-scope.jpeg)

art by: [@Resetovo](https://x.com/Resetovo/status/1946531307456249995?s=20)

---

Scraper and rating calculation API for SEGA arcade rhythm games (maimai, CHUNITHM, O.N.G.E.K.I). Standalone Bun backend built with **Elysia + Zod + Cheerio**.

Currently supports **maimai International (`intl`)** (full authentication, profile, score parsing, New 15 + Old 35 DX Rating, stats, album, friends) and **CHUNITHM International (`intl`)** (login, profile, New 20 + Old 30 Rating). JP and CN servers and other rhythm games are planned.

## Tech Stack

<a href="https://elysiajs.com"><img src="https://elysiajs.com/assets/elysia_v.webp" alt="Elysia" width="240"></a>

| Area                | Tools                                                                                                                                           |
| :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime & tooling   | [Bun](https://bun.sh/) (runtime, package manager, test runner), [TypeScript](https://www.typescriptlang.org/) (strict)                          |
| Web framework       | [Elysia](https://elysiajs.com/)                                                                                                                 |
| Validation          | [Zod](https://zod.dev/)                                                                                                                         |
| API docs            | [@elysiajs/openapi](https://elysiajs.com/plugins/openapi) with [Scalar](https://scalar.com/)                                                    |
| Scraping            | [Cheerio](https://cheerio.js.org/)                                                                                                              |
| Logging             | [pino](https://getpino.io/), [pino-pretty](https://github.com/pinojs/pino-pretty)                                                               |
| Lint & format       | [Oxlint](https://oxc.rs/docs/guide/usage/linter), [Oxfmt](https://oxc.rs/docs/guide/usage/formatter)                                            |
| Git hooks & commits | [Husky](https://typicode.github.io/husky/), [lint-staged](https://github.com/lint-staged/lint-staged), [commitlint](https://commitlint.js.org/) |
| CI & releases       | GitHub Actions, [semantic-release](https://semantic-release.gitbook.io/)                                                                        |

---

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) (v1.1+)

### Installation

```bash
bun install
```

### Development

Start the local development server with auto-reload:

```bash
bun dev
```

The API will be available at `http://localhost:3000`.

### Configuration

| Variable           | Default                                                       | Description                                                                                                                                                                        |
| :----------------- | :------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`             | `3000`                                                        | Port the server listens on.                                                                                                                                                        |
| `NODE_ENV`         | unset (`production` with `bun start`)                         | `production` emits JSON log lines; otherwise logs are pretty-printed.                                                                                                              |
| `LOG_LEVEL`        | `info` in production, `debug` otherwise, `silent` under tests | Overrides the pino log level.                                                                                                                                                      |
| `PHOTO_URL_SECRET` | **required**, no default                                      | At least 32 characters (e.g. `openssl rand -base64 32`). Encrypts the signed album photo links; changing it invalidates outstanding links. The server refuses to start without it. |

### Production

Start the production server:

```bash
bun start
```

### Testing

Run unit tests with the Bun test runner, and type-check with `tsc`:

```bash
bun test
bun run typecheck
```

### Lint & Format

Configured with **Oxlint** and **Oxfmt** (with Husky + lint-staged on pre-commit):

```bash
bun run check        # oxlint . && oxfmt --check . (lint and format check)
bun run check:fix    # oxlint --fix . && oxfmt . (auto-fix lint and format)
bun run lint         # oxlint .
bun run lint:fix     # oxlint --fix .
bun run format       # oxfmt .
bun run format:check # oxfmt --check .
```

---

## API Documentation

### OpenAPI Specification

- **Scalar UI:** [https://performai.pastelrain.com/docs](https://performai.pastelrain.com/docs)
- **OpenAPI JSON:** [https://performai.pastelrain.com/docs/json](https://performai.pastelrain.com/docs/json)

### Local Development

- **Root Redirect:** Visiting `http://localhost:3000/` redirects automatically to `/docs`.
- **Interactive API Reference (Scalar):** `http://localhost:3000/docs`
- **OpenAPI Specification (JSON):** `http://localhost:3000/docs/json`

---

## Endpoints

Base path: `/v1/:server/:game`

| Method | Path                               | Auth header         | Description                                                              |
| :----- | :--------------------------------- | :------------------ | :----------------------------------------------------------------------- |
| `POST` | `/v1/intl/maimai/login`            | none                | Log in with `{ "segaId", "password" }`; returns a session cookie         |
| `GET`  | `/v1/intl/maimai/profile`          | `x-maimai-cookie`   | Player profile (rating, title, stars, nameplate, frame)                  |
| `GET`  | `/v1/intl/maimai/rating`           | `x-maimai-cookie`   | New 15 + Old 35 rating breakdown                                         |
| `GET`  | `/v1/intl/maimai/stats`            | `x-maimai-cookie`   | Grade / FC / FS counts per level; `?version=&difficulty=` filter         |
| `GET`  | `/v1/intl/maimai/album`            | `x-maimai-cookie`   | Album photos (song, chart, time taken, arcade) with signed image links   |
| `GET`  | `/v1/intl/maimai/album/:id?token=` | none (signed link)  | Album photo JPEG from the `image` link of `/album`; expires after 1 hour |
| `GET`  | `/v1/intl/maimai/friends?name=`    | `x-maimai-cookie`   | Friends (rating, title, ranks, stars, favorite, rival); `name` filters   |
| `POST` | `/v1/intl/chunithm/login`          | none                | Log in with `{ "segaId", "password" }`; returns a session cookie         |
| `GET`  | `/v1/intl/chunithm/profile`        | `x-chunithm-cookie` | Player profile (rating, level, overpower, team, nameplate…)              |
| `GET`  | `/v1/intl/chunithm/rating`         | `x-chunithm-cookie` | New 20 + Old 30 rating breakdown, with combo/chain lamps                 |

### Responses

- Success: `{ "data": ... }`
- Error: `{ "error": { "code": "...", "message": "..." } }`

Every response carries an `x-request-id` header.

| Status | Code                                             | When                                                                         |
| :----- | :----------------------------------------------- | :--------------------------------------------------------------------------- |
| 400    | `BAD_REQUEST`                                    | Malformed request body                                                       |
| 401    | `AUTH_ERROR`                                     | Login failed or the session cookie is invalid/expired                        |
| 404    | `NOT_FOUND`                                      | Unknown route                                                                |
| 422    | `VALIDATION_ERROR`                               | Invalid params, headers or body                                              |
| 500\*  | `FETCH_ERROR` / `PARSE_ERROR` / `INTERNAL_ERROR` | Upstream request failed, page could not be parsed, or unexpected error       |
| 501    | `NOT_IMPLEMENTED`                                | Server accepted by the route but not yet supported                           |
| 503    | `MAINTENANCE`                                    | SEGA NET is under maintenance; `Retry-After` is set during scheduled windows |

\* `FETCH_ERROR` passes through the upstream error status (e.g. `404`, `502`) when SEGA returns one.

---

## Supported Games & Servers

| Server | Game       | Status    | Current response                                 |
| :----- | :--------- | :-------- | :----------------------------------------------- |
| `intl` | `maimai`   | Supported | Login, profile, rating, stats, album, friends    |
| `jp`   | `maimai`   | Planned   | `501 NOT_IMPLEMENTED`                            |
| `cn`   | `maimai`   | Planned   | `501 NOT_IMPLEMENTED`                            |
| `intl` | `chunithm` | Supported | Login, profile, and rating / New 20 + Old 30     |
| `jp`   | `chunithm` | Planned   | `422 VALIDATION_ERROR` (only `intl` is accepted) |
| any    | `ongeki`   | Planned   | `404 NOT_FOUND` (no routes yet)                  |

---

## Project Structure

```
src/
├── index.ts                           # Server entrypoint (listens on PORT, default 3000)
├── app.ts                             # Elysia app: plugins + game modules (no .listen, importable in tests)
├── app.test.ts                        # Route & OpenAPI integration tests
├── modules/
│   ├── common/                        # Shared schemas (ErrorResponse, LoginBody, LoginResponse)
│   ├── chunithm/                      # CHUNITHM controller, schemas, service
│   └── maimai/                        # maimai controller, schemas, service
├── plugins/
│   ├── error-handler.ts               # Global onError handler → { error: { code, message } }
│   ├── openapi.ts                     # @elysiajs/openapi (Scalar UI at /docs, spec at /docs/json, / → /docs)
│   └── request-logger.ts              # x-request-id + one log line per request
└── lib/
    ├── errors.ts                      # GameError, AuthError, FetchError, ParseError, MaintenanceError
    ├── shared/                        # HTTP client, cookies, SEGA ID auth, maintenance detection, logger
    └── games/
        ├── chunithm/
        │   ├── parser/                # Profile and rating HTML parsers
        │   ├── rating/                # Rating calculation (New 20 + Old 30)
        │   ├── songs/                 # OtogeDB (zetaraku fallback) data fetching and matching
        │   ├── lamps.ts               # Combo/chain lamps from per-difficulty record pages
        │   └── assets.ts, auth.ts, consts.ts, http.ts
        └── maimai/
            ├── parser/                # Name normalization, profile, score, album, friend parsers
            ├── rating/                # Rating formulas, AP bonus, New 15 + Old 35 selection
            ├── stats/                 # Grade, combo and sync counts per level
            ├── songs/                 # OtogeDB (zetaraku fallback) data fetching and matching
            └── assets.ts, auth.ts, consts.ts, http.ts
```

---

## Operational Notes

- **Stateless Design:** No persistent database is used; all operations are performed on-the-fly directly against upstream game services and OtogeDB (or its zetaraku fallback).
- **Song Data Fallback:** Chart constants come from OtogeDB, with [zetaraku arcade-songs](https://github.com/zetaraku/arcade-songs) filling the gaps: it replaces OtogeDB when OtogeDB cannot be fetched (error or 10 s timeout), and supplies charts OtogeDB has not added yet (and CHUNITHM constants it only estimates from the display level). zetaraku is only downloaded when such a chart is in the player's data, and a failed download leaves those charts unrated. zetaraku charts are matched by title (names shared by several songs stay unmatched), its CHUNITHM constants are the JP ones, and its jackets point at the arcade-songs CDN. If OtogeDB and zetaraku both fail, the OtogeDB error is returned.
- **Session Lifetime & Refresh:** `retention=1` is sent during authentication to maximize session lifetime. The returned cookie preserves the `clal` token, so when it has no IP-bound session cookies (`_t`, `userId`) they are re-issued automatically from `clal` before fetching.
- **Maintenance Detection:** An upstream `503` or a redirect to a SEGA `/maintenance` page returns `503 MAINTENANCE`. Requests are never refused by the clock alone; the schedule below only shapes the error message and `Retry-After`. Unscheduled maintenance returns `503` without `Retry-After`.
- **Maintenance Windows (JST, start inclusive / end exclusive):**
  - maimai DX NET: daily **01:00–02:00**, Wednesdays until **04:00**.
  - CHUNITHM-NET: daily **04:00–07:00**.
- **Logging:** Structured pino logs; passwords and cookies are redacted, and upstream URLs are logged without their query string.

---

## References & Acknowledgments

- [OtogeDB](https://github.com/zvuc/otoge-db)
- [arcade-songs (zetaraku)](https://github.com/zetaraku/arcade-songs)
- [Tomomai](https://github.com/shedaniel/tomomai)
- [Chuni Penguin](https://github.com/beer-psi/chuni-penguin)
- [derakkuma](https://tangled.org/t1c.dev/derakkuma)
- [maimainet-tools](https://github.com/xtpor/maimainet-tools)
- [JiETNG maimai DX bot](https://github.com/Matsuk1/JiETNG-maimai-dx-bot)
