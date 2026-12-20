-- Scanner filters a member wants to run again. `filters` is the JSON the scanner takes; `notify` asks for an in-app
-- notification when a new fixture matches.
CREATE TABLE saved_searches (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  filters     TEXT NOT NULL,
  notify      INTEGER NOT NULL DEFAULT 0,
  -- Match ids already reported by an alert.
  notified    TEXT NOT NULL DEFAULT '[]',
  -- When the alert job last looked at this search.
  checked_at  TEXT,
  last_run_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX saved_searches_user_idx ON saved_searches (user_id, created_at DESC);
