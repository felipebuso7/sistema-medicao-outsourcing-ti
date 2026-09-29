-- An adjustment is CONSUMED only while it is linked to an active, non-cancelled
-- BM.  Historical/failed cleanup paths must not leave it locked forever.
create or replace function public.release_orphaned_billing_adjustments()
returns integer language plpgsql security definer set search_path='' as $$
declare released_count integer;
begin
  update public.billing_applied_adjustments applied
  set released_at=now()
  from public.billings billing
  where billing.id=applied.billing_id
    and applied.released_at is null
    and (billing.status='CANCELLED' or not billing.is_active_version);

  update public.billing_adjustments adjustment
  set status='APPROVED'
  where adjustment.status='CONSUMED'
    and not exists (
      select 1
      from public.billing_applied_adjustments applied
      join public.billings billing on billing.id=applied.billing_id
      where applied.adjustment_id=adjustment.id
        and applied.released_at is null
        and billing.is_active_version
        and billing.status<>'CANCELLED'
    );
  get diagnostics released_count=row_count;
  return released_count;
end; $$;

create or replace function public.reconcile_adjustment_after_applied_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare adjustment_id uuid;
begin
  adjustment_id:=case when tg_op='DELETE' then old.adjustment_id else new.adjustment_id end;
  update public.billing_adjustments adjustment
  set status='APPROVED'
  where adjustment.id=adjustment_id
    and adjustment.status='CONSUMED'
    and not exists (
      select 1
      from public.billing_applied_adjustments applied
      join public.billings billing on billing.id=applied.billing_id
      where applied.adjustment_id=adjustment.id
        and applied.released_at is null
        and billing.is_active_version
        and billing.status<>'CANCELLED'
    );
  return coalesce(new,old);
end; $$;

drop trigger if exists billing_applied_adjustments_release_reconcile on public.billing_applied_adjustments;
create trigger billing_applied_adjustments_release_reconcile
after update of released_at or delete on public.billing_applied_adjustments
for each row execute function public.reconcile_adjustment_after_applied_change();

select public.release_orphaned_billing_adjustments();
