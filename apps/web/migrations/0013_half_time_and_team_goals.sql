-- Half-time scores: kept on every match (so half-time markets can be settled) and on every downloaded result (so the
-- model can learn how many goals come before the break and calibrate the half-time markets).
ALTER TABLE matches ADD COLUMN ht_home_score INTEGER;
ALTER TABLE matches ADD COLUMN ht_away_score INTEGER;
ALTER TABLE training_results ADD COLUMN ht_home INTEGER;
ALTER TABLE training_results ADD COLUMN ht_away INTEGER;
-- When a competition's results were last downloaded with their half-time scores. NULL means the download that is
-- already stored has none, so the next training run fetches that competition's two seasons again to fill them in.
ALTER TABLE leagues ADD COLUMN training_ht_at TEXT;

-- match_predictions only accepted the original thirteen market names (a CHECK that SQLite cannot alter), so the table is
-- rebuilt without it. The market name is validated by the application, which means a new market needs no migration.
CREATE TABLE match_predictions_new (
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  market      TEXT NOT NULL,
  confidence  INTEGER NOT NULL CHECK (confidence BETWEEN 1 AND 99),
  is_selected INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, market)
);
INSERT INTO match_predictions_new (match_id, market, confidence, is_selected)
  SELECT match_id, market, confidence, is_selected FROM match_predictions;
DROP TABLE match_predictions;
ALTER TABLE match_predictions_new RENAME TO match_predictions;
CREATE UNIQUE INDEX match_predictions_one_selected_idx ON match_predictions (match_id) WHERE is_selected = 1;
