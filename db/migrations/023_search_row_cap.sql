-- Daily cap on rows shown through search (see lib/dailyRowCap.ts). Counts rows returned per account per day, next to the existing search count.
-- Safe to run more than once. The search keeps working if this has not been run yet (the cap simply is not enforced).
ALTER TABLE user_usage_searches ADD COLUMN IF NOT EXISTS rows_returned integer NOT NULL DEFAULT 0;
