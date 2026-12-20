-- The free trial was removed: end any that are still running. The rows and old columns stay as history.
UPDATE subscriptions SET status = 'expired', current_period_end = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE status = 'trialing';
