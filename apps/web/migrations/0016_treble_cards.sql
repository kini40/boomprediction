-- Weekend trebles and doubles an admin has set by hand. A weekend day with no row here gets the automatic pick.
CREATE TABLE treble_cards (
  day        TEXT PRIMARY KEY,                                  -- the UTC date the card is for, e.g. 2026-12-19 (a Saturday or Sunday)
  mode       TEXT NOT NULL CHECK (mode IN ('custom', 'hidden')), -- custom: the admin's own legs; hidden: no card that day
  title      TEXT,                                              -- optional headline, e.g. "Premier League BTTS Multiple"
  legs       TEXT NOT NULL DEFAULT '[]',                        -- JSON [{"matchId", "market", "price"}], two or three
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
