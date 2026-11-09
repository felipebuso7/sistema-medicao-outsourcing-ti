-- The fiscal preview, BM detail and reconciliation flows retrieve adjustments by BM.
-- Keep this lookup indexed as the financial history grows.
create index if not exists billing_applied_adjustments_billing_idx
  on public.billing_applied_adjustments (billing_id);
