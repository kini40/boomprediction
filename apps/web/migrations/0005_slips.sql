-- Saved prediction slips. A slip is an analysis record: no money is taken or paid anywhere.
CREATE TABLE slips (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  -- A hypothetical stake, only used to show what the listed odds would have returned.
  stake       REAL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','won','lost','void')),
  share_token TEXT UNIQUE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX slips_user_idx ON slips (user_id, created_at DESC);

-- Names, kickoff, probability and odds are copied in, so a slip keeps what it said when it was saved.
CREATE TABLE slip_selections (
  slip_id     TEXT NOT NULL REFERENCES slips(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  match_id    TEXT REFERENCES matches(id) ON DELETE SET NULL,
  market      TEXT NOT NULL,
  probability INTEGER NOT NULL,
  odds        REAL,
  home        TEXT NOT NULL,
  away        TEXT NOT NULL,
  league      TEXT NOT NULL,
  kickoff_at  TEXT NOT NULL,
  outcome     TEXT NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending','won','lost','void')),
  PRIMARY KEY (slip_id, position)
);
CREATE INDEX slip_selections_match_idx ON slip_selections (match_id);
CREATE INDEX slip_selections_pending_idx ON slip_selections (outcome, kickoff_at);
