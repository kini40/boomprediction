-- Premier Predictz schema for Cloudflare D1 (SQLite).
-- Instants are ISO-8601 UTC text with milliseconds ('2026-01-31T18:45:00.000Z'), so comparing text compares times.
-- Booleans are 0/1 and structured values are JSON text.

CREATE TABLE users (
  id                    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  name                  TEXT NOT NULL,
  email                 TEXT NOT NULL,
  password_hash         TEXT NOT NULL,
  role                  TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  trial_used_at         TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_login_at         TEXT
);
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

CREATE TABLE refresh_tokens (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE otp_codes (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  email       TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TEXT NOT NULL,
  consumed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX otp_codes_email_idx ON otp_codes (email, created_at DESC);

-- One subscription row per user. "Active Pro" = status in (trialing, active)
-- AND (current_period_end IS NULL OR current_period_end > now).
CREATE TABLE subscriptions (
  id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id              TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_interval        TEXT NOT NULL CHECK (plan_interval IN ('monthly','yearly')),
  status               TEXT NOT NULL CHECK (status IN ('trialing','active','canceled','expired','revoked')),
  source               TEXT NOT NULL CHECK (source IN ('trial','admin','payment')),
  trial_ends_at        TEXT,
  current_period_end   TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE leagues (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  slug               TEXT NOT NULL UNIQUE,
  name               TEXT NOT NULL,
  sport              TEXT NOT NULL,
  country            TEXT,
  is_top5            INTEGER NOT NULL DEFAULT 0,
  sort_order         INTEGER NOT NULL DEFAULT 0,
  ext_id             INTEGER UNIQUE,   -- the football data provider's id
  logo_url           TEXT,
  flag_url           TEXT,
  season             INTEGER,
  training_synced_at TEXT
);

CREATE TABLE teams (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  short_name      TEXT,
  sport           TEXT NOT NULL,
  color_primary   TEXT NOT NULL DEFAULT '#3B4252',
  color_secondary TEXT NOT NULL DEFAULT '#E5E9F0',
  league_id       INTEGER REFERENCES leagues(id) ON DELETE SET NULL,
  ext_id          INTEGER UNIQUE,
  logo_url        TEXT
);
-- Clubs in different countries share names; a name is unique only for hand-seeded rows.
CREATE UNIQUE INDEX teams_name_sport_seed_idx ON teams (name, sport) WHERE ext_id IS NULL;

CREATE TABLE matches (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  sport             TEXT NOT NULL,
  league_id         INTEGER NOT NULL REFERENCES leagues(id),
  home_team_id      INTEGER NOT NULL REFERENCES teams(id),
  away_team_id      INTEGER NOT NULL REFERENCES teams(id),
  kickoff_at        TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming','live','ended')),
  home_score        INTEGER,
  away_score        INTEGER,
  clock             TEXT,
  tip_outcome       TEXT NOT NULL DEFAULT 'pending' CHECK (tip_outcome IN ('pending','won','lost')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ext_id            INTEGER UNIQUE,
  -- NULL = not reviewed yet, 'picked' = a tip was published, 'no_pick' = nothing cleared the bar,
  -- 'insufficient' = not enough form data to model.
  analysis_status   TEXT CHECK (analysis_status IN ('picked','no_pick','insufficient')),
  details_synced_at TEXT,
  -- How far the tip's probability beats that market's usual frequency (ranks the top picks).
  pick_score        REAL,
  -- After kickoff this means a backtested prediction, not a live call.
  predicted_at      TEXT,
  model_version     INTEGER NOT NULL DEFAULT 0,
  CHECK (home_team_id <> away_team_id)
);
CREATE INDEX matches_kickoff_idx ON matches (kickoff_at DESC);
CREATE INDEX matches_sport_idx ON matches (sport, kickoff_at);
CREATE INDEX matches_analysis_idx ON matches (status, analysis_status, kickoff_at);
CREATE INDEX matches_league_idx ON matches (league_id, kickoff_at);
CREATE INDEX matches_home_idx ON matches (home_team_id);
CREATE INDEX matches_away_idx ON matches (away_team_id);

CREATE TABLE match_predictions (
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  market      TEXT NOT NULL CHECK (market IN (
    'home_win','away_win','draw','home_or_draw','away_or_draw','home_or_away',
    'over_1_5','over_2_5','over_3_5','under_2_5','under_3_5','btts_yes','btts_no')),
  confidence  INTEGER NOT NULL CHECK (confidence BETWEEN 1 AND 99),
  is_selected INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, market)
);
CREATE UNIQUE INDEX match_predictions_one_selected_idx ON match_predictions (match_id) WHERE is_selected = 1;

CREATE TABLE match_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side     TEXT NOT NULL CHECK (side IN ('home','away')),
  minute   TEXT NOT NULL,
  kind     TEXT NOT NULL DEFAULT 'goal' CHECK (kind IN ('goal','yellow','red','substitution','other')),
  player   TEXT NOT NULL,
  sort     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX match_events_match_idx ON match_events (match_id, sort);

CREATE TABLE match_lineups (
  match_id  TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side      TEXT NOT NULL CHECK (side IN ('home','away')),
  formation TEXT NOT NULL,
  players   TEXT NOT NULL DEFAULT '[]',   -- JSON [{number, name, line: 'GK'|'DEF'|'MID'|'FWD'}]
  PRIMARY KEY (match_id, side)
);

CREATE TABLE match_stats (
  match_id   TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  home_value REAL NOT NULL,
  away_value REAL NOT NULL,
  is_percent INTEGER NOT NULL DEFAULT 0,
  sort       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, label)
);

CREATE TABLE standings (
  league_id     INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  team_id       INTEGER NOT NULL REFERENCES teams(id)   ON DELETE CASCADE,
  played        INTEGER NOT NULL DEFAULT 0,
  won           INTEGER NOT NULL DEFAULT 0,
  drawn         INTEGER NOT NULL DEFAULT 0,
  lost          INTEGER NOT NULL DEFAULT 0,
  goals_for     INTEGER NOT NULL DEFAULT 0,
  goals_against INTEGER NOT NULL DEFAULT 0,
  points        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (league_id, team_id)
);

CREATE TABLE scorers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  league_id   INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  team_id     INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  goals       INTEGER NOT NULL DEFAULT 0,
  assists     INTEGER NOT NULL DEFAULT 0,
  photo_url   TEXT
);
CREATE INDEX scorers_league_idx ON scorers (league_id, goals DESC);

CREATE TABLE posts (
  id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  category     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  excerpt      TEXT NOT NULL DEFAULT '',
  cover_url    TEXT,
  body_html    TEXT NOT NULL DEFAULT '',
  metrics      TEXT NOT NULL DEFAULT '[]',  -- JSON [{label, value, tone: 'primary'|'default'|'success'}]
  read_minutes INTEGER NOT NULL DEFAULT 1,
  author_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name  TEXT NOT NULL,
  author_title TEXT NOT NULL DEFAULT '',
  published_at TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX posts_feed_idx ON posts (status, published_at DESC);

CREATE TABLE post_matches (
  post_id  TEXT NOT NULL REFERENCES posts(id)   ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sort     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, match_id)
);
CREATE INDEX post_matches_match_idx ON post_matches (match_id);

CREATE TABLE post_reads (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_date  TEXT NOT NULL DEFAULT (date('now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (post_id, user_id, read_date)
);
CREATE INDEX post_reads_created_idx ON post_reads (created_at);

CREATE TABLE bookmarks (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, post_id)
);

CREATE TABLE ai_conversations (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random() % 4) + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT 'New chat',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ai_conversations_user_idx ON ai_conversations (user_id, updated_at DESC);

CREATE TABLE ai_messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content         TEXT NOT NULL,
  meta            TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ai_messages_conv_idx ON ai_messages (conversation_id, id);

-- Finished matches used to train the team ratings (kept apart from `matches`, which is what the site displays).
CREATE TABLE training_results (
  fixture_ext INTEGER PRIMARY KEY,
  league_ext  INTEGER NOT NULL,
  season      INTEGER,
  played_at   TEXT NOT NULL,
  home_ext    INTEGER NOT NULL,
  away_ext    INTEGER NOT NULL,
  hg          INTEGER NOT NULL,
  ag          INTEGER NOT NULL
);
CREATE INDEX training_results_league_idx ON training_results (league_ext, played_at);
CREATE INDEX training_results_played_idx ON training_results (played_at);

-- Per-market calibration learned from held-out matches: curve maps raw model probability -> observed frequency.
CREATE TABLE model_calibration (
  market     TEXT PRIMARY KEY,
  curve      TEXT NOT NULL,
  base_rate  REAL NOT NULL,
  samples    INTEGER NOT NULL,
  brier_raw  REAL,
  brier_cal  REAL,
  trained_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Model-wide parameters learned during training (currently the Dixon-Coles low-score dependence rho).
CREATE TABLE model_params (
  key        TEXT PRIMARY KEY,
  value      REAL NOT NULL,
  detail     TEXT,
  trained_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Bookmaker prices per market, summarised across bookmakers (see src/server/lib/odds.ts).
CREATE TABLE match_odds (
  match_id   TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  market     TEXT NOT NULL,
  odds       REAL NOT NULL CHECK (odds > 1),
  bookmaker  TEXT NOT NULL,
  implied    REAL NOT NULL CHECK (implied > 0 AND implied < 100),
  books      INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (match_id, market)
);

-- Finished matches shown on a fixture's Form, Head-to-head and Recent matches tabs.
CREATE TABLE past_results (
  fixture_ext INTEGER PRIMARY KEY,
  played_at   TEXT NOT NULL,
  league_name TEXT NOT NULL,
  league_logo TEXT,
  home_ext    INTEGER NOT NULL,
  home_name   TEXT NOT NULL,
  home_logo   TEXT,
  away_ext    INTEGER NOT NULL,
  away_name   TEXT NOT NULL,
  away_logo   TEXT,
  hg          INTEGER NOT NULL,
  ag          INTEGER NOT NULL,
  ht_home     INTEGER,
  ht_away     INTEGER
);
CREATE INDEX past_results_home_idx ON past_results (home_ext, played_at DESC);
CREATE INDEX past_results_away_idx ON past_results (away_ext, played_at DESC);

-- When a team's recent games / a pair's meetings were last downloaded ('team:801', 'h2h:507-801').
CREATE TABLE insights_sync (
  key       TEXT PRIMARY KEY,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- One row per retraining run: what was learned and how the published record stood afterwards.
CREATE TABLE model_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ran_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  trigger      TEXT NOT NULL,              -- 'nightly' | 'manual'
  new_results  INTEGER NOT NULL DEFAULT 0,
  leagues      INTEGER NOT NULL DEFAULT 0,
  held_out     INTEGER,
  brier_raw    REAL,
  brier_cal    REAL,
  rho          REAL,
  repredicted  INTEGER NOT NULL DEFAULT 0,
  accuracy_30d REAL,
  settled_30d  INTEGER,
  pruned       INTEGER,
  db_bytes     INTEGER
);
CREATE INDEX model_runs_ran_at_idx ON model_runs (ran_at DESC);

-- When each background job last ran, and which one is running now. Workers keep no memory between runs.
CREATE TABLE job_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
