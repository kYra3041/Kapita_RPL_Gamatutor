# gamatutor server

A small backend for the Animation Studio. It provides accounts, saves projects to a database with a full version history, records usage events and turns them into analytics. The editor uses it when you sign in (see [How the editor uses it](#how-the-editor-uses-it)), and still works without it.

It has no dependencies, so there is no `npm install` step. It uses only what ships with Node.js: `node:http`, `node:crypto` and the built-in SQLite module `node:sqlite`.

## Run it

You need **Node.js 22.13 or newer** (`node --version`).

```sh
cd server
npm run seed     # optional: sample users, projects and a month of usage events
npm start        # API on http://localhost:3000
```

The database is a single file, `server/data/gamatutor.db`, created on first start. It is git-ignored.

Run the editor as before, from the project root with `python -m http.server`, then open <http://localhost:8000>. The API allows cross-origin requests, so the page on port 8000 can call port 3000.

To turn on the analytics endpoint, start the server with an admin key:

```sh
ADMIN_KEY=choose-a-secret npm start                       # macOS / Linux / Git Bash
$env:ADMIN_KEY = "choose-a-secret"; npm start             # Windows PowerShell
```

### Commands

| Command | What it does |
| --- | --- |
| `npm start` | Start the API |
| `npm run dev` | Same as start, but restarts when a file changes |
| `npm run seed` | Fill an **empty** database with sample data (refuses if there are users already) |
| `npm run reset` | **Delete everything** in the database, then seed |
| `npm run analytics` | Print the analytics report (see [Analytics](#analytics)) |
| `npm test` | Run the end-to-end tests on a throwaway in-memory database |

### Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` | Interface to listen on. Use `0.0.0.0` to allow other devices on your network |
| `DB_PATH` | `server/data/gamatutor.db` | Database file. Seed, analytics and the server all use it |
| `ADMIN_KEY` | *(empty: off)* | Turns on `GET /analytics` and is required in its `X-Admin-Key` header |
| `CORS_ORIGIN` | `*` | Value of `Access-Control-Allow-Origin`, e.g. `http://localhost:8000` |
| `MAX_BODY_MB` | `25` | Largest request body. Images are sent inside the project JSON |

## Sample data

`npm run seed` creates the following. The data is generated from a fixed random seed, so you get the same data every time, with dates relative to today.

| Email | Name | What they did |
| --- | --- | --- |
| aisyah@example.com | Aisyah Putri | The Euclid proof from `examples/` (2 versions) and *Sine wave intro* (3 versions) |
| budi@example.com | Budi Santoso | *Bouncing ball* (3 versions) and *Orbit loop* (2 versions); exports the most |
| citra@example.com | Citra Lestari | *Logo reveal*, with an imported SVG logo (stored once in `assets`) |
| dimas@example.com | Dimas Pratama | *Title card*, plus an *Untitled animation* that was deleted after two days |
| eka@example.com | Eka Wijaya | New user: opened a file from disk and exported once, no server projects |

**Every account's password is `gamatutor123`.** The seed also creates about 190 events over the last 30 days. Every sample project uses the editor's own file format, so you can load it and open it in the editor.

## Database

```mermaid
erDiagram
    users ||--o{ sessions : "logs in with"
    users ||--o{ projects : owns
    users ||--o{ events : generates
    projects ||--|{ project_versions : "is saved as"
    projects ||--o{ assets : "has images"
    project_versions }o..o{ assets : "points to (href asset:id)"
    projects |o..o{ events : "is about (no FK)"

    users {
        INTEGER id PK
        TEXT email UK "case-insensitive"
        TEXT name
        TEXT password_hash "scrypt, salted"
        TEXT created_at
    }
    sessions {
        TEXT token_hash PK "SHA-256 of the login token"
        INTEGER user_id FK
        TEXT created_at
        TEXT expires_at "30 days"
    }
    projects {
        INTEGER id PK
        INTEGER user_id FK
        TEXT name "from project.name"
        TEXT created_at
        TEXT updated_at
    }
    project_versions {
        INTEGER id PK
        INTEGER project_id FK
        INTEGER version_no "1, 2, 3 per project"
        TEXT data "the editor's .json file"
        TEXT saved_at
    }
    assets {
        INTEGER id PK
        INTEGER project_id FK
        TEXT name
        TEXT type "MIME type"
        BLOB data
        INTEGER size_bytes
        TEXT sha256 "unique per project"
        TEXT created_at
    }
    events {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER project_id "nullable, no FK"
        TEXT type
        TEXT timestamp
        TEXT details "JSON"
    }
```

Solid lines are foreign keys. Dotted lines are links the database doesn't enforce. GitHub renders this diagram. In VS Code you need a Mermaid preview extension. The full definitions, with comments, are in [schema.sql](schema.sql).

How the tables work:

- **`project_versions.data`** holds exactly what *File › Save a copy (.json)* produces: `{"app":"gamatutor","version":1,"project":{...}}`. Every save adds a row, and old rows are never changed, so every earlier version can be loaded.
- **Images go to `assets`.** The editor embeds each imported image in `project.assets[].href` as a base64 `data:` URL. Storing that in every version would copy the image on every save. Instead, the server stores each image once per project (matched by SHA-256 hash) and writes `"href": "asset:12"` in the version. When a version is loaded, the original `data:` URL is put back. The client always gets the same JSON it sent, and the tests check this.
- **`sessions`** was not in the original brief. It holds login tokens. Only a hash of each token is stored, so a copy of the database can't be used to log in.
- **`events.project_id` has no foreign key on purpose.** Deleting a project removes its versions and assets through `ON DELETE CASCADE`, but keeps its events, so the usage history stays complete.
- Timestamps are ISO 8601 strings in UTC (`2026-12-03T06:17:00.000Z`).
- The view `latest_versions` (in [schema.sql](schema.sql)) returns the newest version of each project.

## API

The base URL is `http://localhost:3000`. Request and response bodies are JSON with camelCase fields. Errors look like `{ "error": "message" }` with a matching HTTP status code. Every route except `/health`, `/auth/register` and `/auth/login` needs the header `Authorization: Bearer <token>`. Another user's project always returns `404`, so the API never reveals that it exists.

| Method and path | Body | Response |
| --- | --- | --- |
| `GET /health` | | `{ ok: true }` |
| `POST /auth/register` | `{ email, name, password }` (password: 8+ characters) | `201 { user, token }` |
| `POST /auth/login` | `{ email, password }` | `{ user, token }` |
| `POST /auth/logout` | | `204` (that token stops working) |
| `GET /auth/me` | | `{ user }` |
| `GET /projects` | | `{ projects: [summary] }`, most recently saved first |
| `POST /projects` | `{ data }` | `201 { project: summary }` (`data` becomes version 1) |
| `GET /projects/:id` | | `{ project, versionNo, savedAt, data }` (latest version) |
| `GET /projects/:id?version=2` | | the same for an older version |
| `POST /projects/:id/versions` | `{ data, baseVersion? }` | **Save:** `201 { project: summary }` |
| `GET /projects/:id/versions` | | `{ versions: [{ versionNo, savedAt, duration, objectCount }] }` |
| `DELETE /projects/:id` | | `204` |
| `GET /projects/:id/assets` | | `{ assets: [{ id, name, type, sizeBytes, sha256, createdAt }] }` |
| `GET /projects/:id/assets/:assetId` | | the image file itself |
| `POST /events` | one event, or an array of up to 100 | `201 { recorded: n }` |
| `GET /analytics?days=30` | header `X-Admin-Key` | the report (see [Analytics](#analytics)) |

Notes on these routes:

- **`data`** is the object that *Save a copy (.json)* downloads: `{ app: "gamatutor", version: 1, project: P }`. A bare `P` (what the editor keeps in `localStorage`) is also accepted and gets wrapped. The server checks the same things *File › Open* does: `project.objects` must be an array, and `project.w` and `project.h` must be positive.
- **A project summary** looks like `{ id, name, createdAt, updatedAt, latestVersion, width, height, fps, duration, objectCount }`. The name always comes from `project.name` in the latest version.
- **`baseVersion` is optional.** Send the version you loaded. If someone saved in the meantime (another tab, for example), nothing is saved and you get `409 { error, latestVersion }`. Leave it out to always save.

### Events

An event is `{ type, projectId?, details?, timestamp? }`:

- `type` is snake_case.
- `projectId` must be one of your projects, or `null`.
- `details` is any JSON object up to 4 KB.
- `timestamp` is an optional ISO date, for events that were queued while offline. It defaults to the time the server receives the event.

Rejected events tell you why. In a batch, either every event is stored or none is.

| Type | Sent by | When | Suggested `details` |
| --- | --- | --- | --- |
| `project_created` | **server** | `POST /projects` | `{ version: 1 }` |
| `project_saved` | **server** | `POST /projects/:id/versions` | `{ version }` |
| `project_deleted` | **server** | `DELETE /projects/:id` | `{ name, versions }` |
| `project_opened` | editor | a project is opened (`startEditor`, `openProjectFile`) | |
| `preview_played` | editor | `openPreview()` | |
| `export_video` | editor | `exportVideo()` finished | `{ format: "webm", durationSec, width, height, droppedFramesPct }` |
| `export_html` | editor | `exportHTML()` | |
| `export_svg` | editor | `exportSVG()` | `{ atSec }` |
| `export_json` | editor | `exportJSON()` | |

The server writes the three `project_*` lifecycle events itself and rejects them on `POST /events`, so they can't be counted twice. Any other snake_case type is accepted, so the editor can start tracking a new feature without a server change.

### How the editor uses it

The editor is connected in [js/api.js](../js/api.js) (HTTP client and login session) and [js/cloud.js](../js/cloud.js) (accounts, cloud save and open, version history, events). The server address comes from `<meta name="gamatutor-api">` in `index.html` and defaults to `http://localhost:3000`.

- **Signing in** stores `{ token, user }` in `localStorage` (`gamatutor.session.v1`). On every page load the editor checks the token with `GET /auth/me`. A `401` from any call signs the user out.
- **The link to a server project.** The project open in the browser remembers which server project and version it is (`gamatutor.cloud.v1`: `{ userId, projectId, versionNo, dirty }`). Starting a new project or opening a file from disk clears the link.
- **Save to cloud** sends `{ app: "gamatutor", version: 1, project: P }`, the same object as *Save a copy*. The first save goes to `POST /projects`, and later saves go to `POST /projects/:id/versions` with `baseVersion`. A `409` asks the user whether to open the newer version or save theirs on top (the request is resent without `baseVersion`).
- **Open** calls `GET /projects/:id` and passes `data.project` to `startEditor()`. Opening an older version (`?version=n`) marks the project as having unsaved changes on top of the latest version, so saving makes it the newest.
- **Events.** `project_opened`, `preview_played` and the `export_*` events are sent with `track()` while signed in. Sending never blocks the editor, and failures are ignored.

### Trying it with curl

```sh
curl -s -X POST localhost:3000/auth/login -H "Content-Type: application/json" \
     -d '{"email":"budi@example.com","password":"gamatutor123"}'
# copy the token, then:
curl -s localhost:3000/projects -H "Authorization: Bearer <token>"
curl -s -X POST localhost:3000/projects -H "Authorization: Bearer <token>" \
     -H "Content-Type: application/json" -d "{\"data\": $(cat ../examples/pythagoras-euclid.json)}"
```

## Analytics

The pipeline goes **raw tables → SQL aggregates ([src/analytics.js](src/analytics.js)) → a report**. The report comes in three forms:

```sh
npm run analytics                        # readable tables in the terminal
npm run analytics -- --days 14           # exports per day for the last 14 days (default 30)
npm run analytics -- --json              # the whole report as JSON
npm run analytics -- --out reports       # also write reports/analytics.json and one CSV per table
```

The same report is also available from `GET /analytics?days=30` with the header `X-Admin-Key: <ADMIN_KEY>`. Both read the database and never change it.

| Metric | How it is calculated |
| --- | --- |
| **Overview** | Counts of users, projects, versions, assets and events, plus users with any event in the last 7 days |
| **Projects per user** | For each user: projects they own now (`projects`), and how many they created, deleted, saved and exported (`events`), plus when they were last active. Also the average per user |
| **Most-used features** | Events grouped by `type`: count, number of distinct users and share of all events |
| **Exports per day** | `export_*` events per UTC day over the last *N* days, split by format. Days with no exports are listed as 0 |
| **Average project length** | From the latest version of each current project: average, median, min and max **animation duration** (`project.dur`, in seconds), in buckets. Also the average number of objects, keyframes and saved versions |

Sample output from the seed data (shortened):

```text
Most-used features (events by type)
===================================
  Event            Count  Users  Share
  ---------------  -----  -----  -----
  preview_played      76      5  40.6%
  project_opened      44      5  23.5%
  export_video        19      5  10.2%
  export_json         16      4   8.6%
  ...

Exports per day (last 7 days, UTC)
==================================
  Day         Total  video  html  svg  json
  ----------  -----  -----  ----  ---  ----  ------
  2026-11-28      5      1     1    2     1  #####
  2026-11-29      6      4     0    1     1  ######
  2026-11-30      6      3     2    0     1  ######
  ...

Project length (latest version of each project)
===============================================
  Projects  Avg duration (s)  Median (s)  Min (s)  Max (s)  Avg objects  Avg keyframes  Avg versions
         6              14.2           7        4       47          4.7           16.7           2.3
```

## Tests

`npm test` starts the real HTTP server on an in-memory database and checks:

- registration, login and logout
- that saving and loading returns the identical file, including images
- that version history and `baseVersion` conflicts work
- that users can't reach each other's projects
- event validation
- that deleting a project cascades but keeps its events
- the admin key on `/analytics`
- that the seed data produces the same report every time

## Files

```text
server/
├── schema.sql            tables, indexes and the latest_versions view
├── src/
│   ├── server.js         entry point (npm start): reads settings, starts HTTP
│   ├── routes.js         every API route
│   ├── http.js           tiny router, JSON body parsing, HttpError
│   ├── db.js             opens SQLite, applies schema.sql, transactions
│   ├── auth.js           register, login, password hashing, session tokens
│   ├── projects.js       create/save/load/delete projects, image extraction
│   ├── events.js         event validation and logging
│   └── analytics.js      the metrics (SQL)
├── scripts/
│   ├── seed.js           npm run seed / reset
│   ├── seed-data.js      the sample users, projects and events
│   └── analytics.js      npm run analytics
└── test/api.test.js
```

## Limits

- No password reset, email verification or rate limiting on login.
- `node:sqlite` is marked experimental by Node.js. The npm scripts hide its warning. It works on Node 22.13 and newer.
- SQLite in a single process is fine for a class project or a small team. A larger deployment would move to PostgreSQL. The schema is plain SQL and carries over except for the `json_*` functions.
- There are no migrations. `schema.sql` only creates what is missing, so changing an existing table needs an `ALTER TABLE` or `npm run reset`.
