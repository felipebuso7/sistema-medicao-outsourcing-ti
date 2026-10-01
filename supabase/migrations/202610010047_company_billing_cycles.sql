begin;

-- Additive, opt-in configuration. No existing billing_periods, billings or
-- fiscal batches are changed by this migration.
create table public.company_billing_cycles (
  company_id uuid primary key references public.companies(id) on delete restrict,
  cycle_start_day smallint not null default 1 check (cycle_start_day between 1 and 28),
  scheduled_send_day smallint not null default 1 check (scheduled_send_day between 1 and 31),
  scheduled_send_month_offset smallint not null default 1 check (scheduled_send_month_offset in (0, 1)),
  contestation_hours integer not null default 72 check (contestation_hours between 0 and 720),
  effective_from date,
  enabled boolean not null default false,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index company_billing_cycles_enabled_idx on public.company_billing_cycles(enabled, effective_from);
create trigger company_billing_cycles_set_updated_at before update on public.company_billing_cycles for each row execute function public.set_updated_at();
create trigger company_billing_cycles_audit after insert or update on public.company_billing_cycles for each row execute function public.audit_commercial_change();

alter table public.company_billing_cycles enable row level security;
create policy company_billing_cycles_select on public.company_billing_cycles for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy company_billing_cycles_manage on public.company_billing_cycles for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
revoke delete on public.company_billing_cycles from authenticated;

commit;
