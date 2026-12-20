-- Corner counts. The match list from the provider has none, so they are fetched afterwards (20 matches a request) and kept
-- on the match, so corner tips can be settled, and on the downloaded results, so the model can learn from them.
ALTER TABLE matches ADD COLUMN corners_home INTEGER;
ALTER TABLE matches ADD COLUMN corners_away INTEGER;
-- When corners were last asked for. A match whose provider has no corner figures is not asked again once it is old enough.
ALTER TABLE matches ADD COLUMN corners_checked_at TEXT;

ALTER TABLE training_results ADD COLUMN ch INTEGER;
ALTER TABLE training_results ADD COLUMN ca INTEGER;
-- 0 = not asked yet; 1 = asked (ch/ca stay empty when the provider has no figure for that match).
ALTER TABLE training_results ADD COLUMN corners_checked INTEGER NOT NULL DEFAULT 0;
CREATE INDEX training_results_corners_idx ON training_results (corners_checked, played_at);
