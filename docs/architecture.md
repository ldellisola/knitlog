# Architecture

One person, one container, no accounts. The app is local-first: it reads and writes IndexedDB on the device, works fully offline, and syncs with the server when it can.

```
packages/core   format types, checks, sizing, row guidance, merging. Used by everything
apps/api        Hono on Node (runs the TypeScript directly), SQLite through Drizzle. Serves the API and the built web app
apps/web        React + Vite, installable (PWA)
skill/          Claude skill that turns a pattern into our JSON, with a bundled checker
```

Business rules live in `packages/core` only. The API and the app never re-implement a check or a merge.

Phones close installed apps in the background. The app therefore opens at the page where it was left (`ui/lastPlace.ts`), behind a launch screen that matches the iPhone launch images. After changing the icon or the list of iPhones in `vite.config.ts`, run `node apps/web/launch-images.mjs`.

## API

JSON only. Errors are `{ "error": string }`, or `{ "problems": Problem[] }` with status 422.

| Request | Does |
| --- | --- |
| `GET /api/health` | `200 { "ok": true }` once the database is usable |
| `GET /api/state` | `ServerState`: everything, in one read |
| `PUT /api/patterns/:id/:version` | Body: `Pattern`. 422 if `checkPattern` finds problems or the ids do not match the URL. 409 if that version exists with different content. Repeating it is harmless. Returns `StoredPattern` |
| `DELETE /api/patterns/:id` | Deletes all versions. 409 if a project uses it. 204 also when it is already gone |
| `PUT /api/projects/:id` | Body: `ProjectUpdate`. Merged with `mergeSettings`. Its progress only counts when the project is new here, with the times in `progressAt`. 422 for problems that are not `isWarning`; 409 if the pattern version is not stored. Returns the merged `ProjectRecord` |
| `PATCH /api/projects/:id/progress` | Body: `ProgressPatch`. Merged with `mergeProgress`. 422 for unknown steps or bad values, 404 if the project is gone. Returns the merged `ProjectRecord` |
| `DELETE /api/projects/:id` | 204, also when it is already gone |

`ServerState.database` identifies the database. When it changes, the server lost its data, and each device sends everything it has instead of deleting it.

Every write is safe to repeat, because the app retries after losing its connection.

Types are in [`packages/core/src/sync.ts`](../packages/core/src/sync.ts).

## Configuration

| Variable | Default | |
| --- | --- | --- |
| `PORT` | `3000` | |
| `KNITLOG_DATA` | `./data` | Folder for `knitlog.db` |
| `KNITLOG_WEB` | `apps/web/dist` | Built web app |

There is no login in the app. Anything that can reach it can read and change everything, so put it behind the reverse proxy's login.
