-- One lead per user and parcel, enforced by the database (the code already avoids duplicates; this makes it permanent).
-- app_prod.leads had 0 rows and 0 duplicate (user, parcel) pairs when checked on 2026-11-28, so the clean-up below deletes nothing there.
-- If duplicates ever exist, the oldest row (lowest id) is kept. NOT yet applied anywhere: apply to app_prod only with the owner's OK.
-- (017 and 018 are the wallet migrations on feature/credit-wallet-postcards, so this one is 019.)
DELETE FROM leads a USING leads b
 WHERE a.user_id = b.user_id AND a.parcel_key = b.parcel_key AND a.parcel_key IS NOT NULL AND a.id > b.id;
CREATE UNIQUE INDEX IF NOT EXISTS leads_user_parcel_key_uniq ON leads (user_id, parcel_key) WHERE parcel_key IS NOT NULL;
