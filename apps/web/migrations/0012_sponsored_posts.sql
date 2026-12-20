-- A post paid for by an advertiser. NULL (or empty) is an ordinary editorial post; otherwise this is the sponsor's name,
-- shown on the post as "Sponsored" and its links are marked rel="sponsored".
ALTER TABLE posts ADD COLUMN sponsor TEXT;
