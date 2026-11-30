begin;

create unique index if not exists billing_adjustments_one_substitutive_per_asset_period_idx
  on public.billing_adjustments(asset_id, billing_period_id, type)
  where asset_id is not null and type in ('REPLACEMENT','EARLY_RETURN') and status <> 'CANCELLED';

commit;
