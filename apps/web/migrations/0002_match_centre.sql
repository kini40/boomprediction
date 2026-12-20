-- What the goals model worked from when it predicted a match, so pages quote it instead of recomputing it.
ALTER TABLE matches ADD COLUMN home_xg REAL;
ALTER TABLE matches ADD COLUMN away_xg REAL;
-- JSON {source: 'ratings'|'form', rho, mu, hfa, home: {att, def, games} | null, away: ... }
ALTER TABLE matches ADD COLUMN model_inputs TEXT;
ALTER TABLE matches ADD COLUMN injuries_synced_at TEXT;

-- Players the data provider lists as missing or doubtful for a fixture.
CREATE TABLE match_injuries (
  match_id  TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side      TEXT NOT NULL CHECK (side IN ('home','away')),
  player    TEXT NOT NULL,
  kind      TEXT NOT NULL CHECK (kind IN ('out','doubtful')),
  reason    TEXT,
  photo_url TEXT,
  PRIMARY KEY (match_id, side, player)
);

-- A row each time a market's price or consensus changes. Past prices cannot be downloaded later, so they are kept from now.
CREATE TABLE odds_history (
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  market      TEXT NOT NULL,
  odds        REAL NOT NULL,
  implied     REAL NOT NULL,
  books       INTEGER NOT NULL,
  captured_at TEXT NOT NULL,
  PRIMARY KEY (match_id, market, captured_at)
);
