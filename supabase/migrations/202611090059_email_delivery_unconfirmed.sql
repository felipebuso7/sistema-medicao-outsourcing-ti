-- The provider may accept an email while the local evidence write fails.
-- This state must never be retried automatically, because a retry can duplicate
-- a real delivery. It requires an explicit operator reconciliation.
alter type public.billing_schedule_status add value if not exists 'DELIVERY_UNCONFIRMED';
