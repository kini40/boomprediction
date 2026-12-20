-- Paystack billing. A user's Paystack customer, so renewals can be matched to them and stopped.
CREATE TABLE billing (
  user_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  customer_id   INTEGER NOT NULL,
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX billing_customer_idx ON billing (customer_id);

-- One row per successful charge. Kept when an account is deleted (the money still moved).
CREATE TABLE payments (
  reference   TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  amount      INTEGER NOT NULL,   -- in the currency's smallest unit
  currency    TEXT NOT NULL,
  paid_at     TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
