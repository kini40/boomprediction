-- First-half corners. The provider only has them one match at a time (fixtures/statistics?half=true), so they are fetched
-- only for results that already have full-match corners, and for matches whose tip or slip needs them.
ALTER TABLE matches ADD COLUMN corners_ht_home INTEGER;
ALTER TABLE matches ADD COLUMN corners_ht_away INTEGER;
ALTER TABLE matches ADD COLUMN corners_ht_checked_at TEXT;

ALTER TABLE training_results ADD COLUMN ch1 INTEGER;
ALTER TABLE training_results ADD COLUMN ca1 INTEGER;
-- 0 = not asked yet; 1 = asked (ch1/ca1 stay empty when the provider has no half figure for that match).
ALTER TABLE training_results ADD COLUMN corners_ht_checked INTEGER NOT NULL DEFAULT 0;
-- What the backfill looks for: results with corners that have not been asked about, newest first.
CREATE INDEX training_results_ht_corners_idx ON training_results (played_at) WHERE ch IS NOT NULL AND corners_ht_checked = 0;
