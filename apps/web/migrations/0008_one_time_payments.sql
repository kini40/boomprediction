-- Paid time bought once, by bank transfer: it ends when the period does and is never charged again.
ALTER TABLE subscriptions ADD COLUMN one_time INTEGER NOT NULL DEFAULT 0;
