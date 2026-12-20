-- Where each match is played, as the data provider reports it. Used for the match page's structured data (the event's location).
-- Existing rows fill in the next time their fixture is synced.
ALTER TABLE matches ADD COLUMN venue_name TEXT;
ALTER TABLE matches ADD COLUMN venue_city TEXT;
