-- gamatutor server schema (SQLite).
-- Applied every time the server opens the database; every statement is idempotent.
-- All timestamps are ISO 8601 UTC strings, e.g. 2026-12-03T06:17:00.000Z.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,           -- "scrypt$<salt>$<hash>", never the password itself
  created_at    TEXT    NOT NULL
);

-- Login tokens. Only a SHA-256 of each token is stored.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL,
  expires_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS projects (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,              -- copied from project.name on every save
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_user ON projects(user_id, updated_at);

-- One row per save. `data` is the file the editor's "Save a copy (.json)" produces:
--   {"app":"gamatutor","version":1,"project":{...}}
-- with one change: each embedded image (project.assets[].href = "data:image/...;base64,...")
-- is moved into the assets table and its href becomes "asset:<assets.id>".
-- Loading a version puts the data URLs back, so the client gets the original file.
CREATE TABLE IF NOT EXISTS project_versions (
  id         INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,              -- 1, 2, 3 ... within a project
  data       TEXT    NOT NULL CHECK (json_valid(data)),
  saved_at   TEXT    NOT NULL,
  UNIQUE (project_id, version_no)
);

-- Imported images, stored once per project (deduplicated by content hash).
-- Rows are never modified, so every old version can still be loaded.
CREATE TABLE IF NOT EXISTS assets (
  id         INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT    NOT NULL,              -- file name when first imported
  type       TEXT    NOT NULL,              -- MIME type: image/png, image/svg+xml, ...
  data       BLOB    NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256     TEXT    NOT NULL,
  created_at TEXT    NOT NULL,
  UNIQUE (project_id, sha256)
);

-- Usage log, append-only. project_id deliberately has no foreign key: events are
-- kept after their project is deleted, so the usage history stays complete.
CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER,
  type       TEXT    NOT NULL,              -- project_created, preview_played, export_video, ...
  timestamp  TEXT    NOT NULL,
  details    TEXT    CHECK (details IS NULL OR json_valid(details))
);
CREATE INDEX IF NOT EXISTS events_type_time ON events(type, timestamp);
CREATE INDEX IF NOT EXISTS events_user_time ON events(user_id, timestamp);

-- The newest version of every project (used by the project list and by analytics).
CREATE VIEW IF NOT EXISTS latest_versions AS
SELECT v.*
FROM project_versions v
WHERE v.version_no = (SELECT MAX(version_no) FROM project_versions WHERE project_id = v.project_id);
