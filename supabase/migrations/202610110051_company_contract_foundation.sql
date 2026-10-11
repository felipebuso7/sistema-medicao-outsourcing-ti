begin;

-- Foundation only: no alert, price, billing or termination calculation is
-- activated by this migration. It stores the commercial terms needed for a
-- later, explicitly approved operational phase.
create type public.company_contract_status as enum ('DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'SUPERSEDED');
create type public.contract_adjustment_index as enum ('IGPM', 'IPCA', 'FIXED', 'NONE', 'OTHER');
create type public.contract_termination_rule as enum ('PENDING_DEFINITION', 'REMAINING_BALANCE', 'PERCENTAGE_OF_REMAINING', 'FIXED_PER_ASSET', 'NO_PENALTY', 'MANUAL');
create type public.contract_notification_kind as enum ('RENEWAL_WARNING', 'ADJUSTMENT_DUE', 'CONTRACT_ENDING', 'CONTRACT_EXPIRED');
create type public.contract_notification_status as enum ('PENDING', 'SENT', 'SKIPPED', 'FAILED');
create type public.contract_termination_status as enum ('DRAFT', 'SIMULATED', 'APPROVED', 'CANCELLED');

create table public.company_contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  reference text not null check (char_length(trim(reference)) between 2 and 120),
  started_at date not null,
  ends_at date not null,
  contracted_months integer not null check (contracted_months between 1 and 240),
  status public.company_contract_status not null default 'DRAFT',
  adjustment_index public.contract_adjustment_index not null default 'NONE',
  adjustment_frequency_months integer not null default 12 check (adjustment_frequency_months between 1 and 60),
  adjustment_base_date date,
  renewal_notice_months integer not null default 3 check (renewal_notice_months between 1 and 12),
  termination_rule public.contract_termination_rule not null default 'PENDING_DEFINITION',
  termination_percentage numeric(7,4),
  termination_fixed_amount numeric(14,2),
  notes text check (notes is null or char_length(notes) <= 4000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > started_at),
  check ((adjustment_index = 'NONE' and adjustment_base_date is null) or (adjustment_index <> 'NONE' and adjustment_base_date is not null)),
  check ((termination_rule = 'PERCENTAGE_OF_REMAINING' and termination_percentage is not null and termination_percentage > 0 and termination_percentage <= 100 and termination_fixed_amount is null)
    or (termination_rule = 'FIXED_PER_ASSET' and termination_fixed_amount is not null and termination_fixed_amount >= 0 and termination_percentage is null)
    or (termination_rule not in ('PERCENTAGE_OF_REMAINING', 'FIXED_PER_ASSET') and termination_percentage is null and termination_fixed_amount is null))
);
create unique index company_contracts_active_company_idx on public.company_contracts(company_id) where status = 'ACTIVE';
create index company_contracts_company_status_idx on public.company_contracts(company_id, status, ends_at);
create index company_contracts_adjustment_base_idx on public.company_contracts(status, adjustment_base_date) where status = 'ACTIVE' and adjustment_base_date is not null;

-- Outbox/history table. The future scheduler will write here before sending,
-- ensuring the same contractual event is not sent twice.
create table public.company_contract_notification_events (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.company_contracts(id) on delete restrict,
  kind public.contract_notification_kind not null,
  reference_date date not null,
  status public.contract_notification_status not null default 'PENDING',
  recipients jsonb not null default '[]'::jsonb check (jsonb_typeof(recipients) = 'array'),
  error_message text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(contract_id, kind, reference_date),
  check ((status = 'SENT' and sent_at is not null) or status <> 'SENT')
);
create index company_contract_notification_pending_idx on public.company_contract_notification_events(status, reference_date);

-- Snapshot-oriented structures for the later termination simulator. They do
-- not create adjustments, BMs or fiscal documents by themselves.
create table public.contract_termination_simulations (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.company_contracts(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  return_date date not null,
  status public.contract_termination_status not null default 'DRAFT',
  rule_snapshot public.contract_termination_rule not null,
  total_penalty numeric(14,2) not null default 0 check (total_penalty >= 0),
  notes text check (notes is null or char_length(notes) <= 4000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  approved_by uuid references public.profiles(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'APPROVED' and approved_by is not null and approved_at is not null) or status <> 'APPROVED')
);
create index contract_termination_simulations_company_idx on public.contract_termination_simulations(company_id, status, return_date);

create table public.contract_termination_simulation_items (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references public.contract_termination_simulations(id) on delete restrict,
  asset_id uuid references public.assets(id) on delete set null,
  serial_snapshot text,
  hostname_snapshot text,
  billing_unit_snapshot text,
  delivered_at_snapshot date,
  monthly_price_snapshot numeric(14,2),
  usage_months integer not null default 0 check (usage_months >= 0),
  remaining_contract_months integer not null default 0 check (remaining_contract_months >= 0),
  non_billable_months_at_contract_end integer not null default 0 check (non_billable_months_at_contract_end >= 0),
  penalty_amount numeric(14,2) not null default 0 check (penalty_amount >= 0),
  calculation_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(calculation_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  unique(simulation_id, asset_id)
);
create index contract_termination_simulation_items_simulation_idx on public.contract_termination_simulation_items(simulation_id);

create trigger company_contracts_set_updated_at before update on public.company_contracts for each row execute function public.set_updated_at();
create trigger company_contract_notification_events_set_updated_at before update on public.company_contract_notification_events for each row execute function public.set_updated_at();
create trigger contract_termination_simulations_set_updated_at before update on public.contract_termination_simulations for each row execute function public.set_updated_at();
create trigger company_contracts_audit after insert or update on public.company_contracts for each row execute function public.audit_commercial_change();

alter table public.company_contracts enable row level security;
alter table public.company_contract_notification_events enable row level security;
alter table public.contract_termination_simulations enable row level security;
alter table public.contract_termination_simulation_items enable row level security;

create policy company_contracts_select on public.company_contracts for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy company_contracts_manage on public.company_contracts for all to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy company_contract_notifications_select on public.company_contract_notification_events for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','AUDITOR']::public.app_role[]));
create policy contract_termination_simulations_select on public.contract_termination_simulations for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy contract_termination_simulations_manage on public.contract_termination_simulations for all to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy contract_termination_items_select on public.contract_termination_simulation_items for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy contract_termination_items_manage on public.contract_termination_simulation_items for all to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

revoke delete on public.company_contracts, public.company_contract_notification_events, public.contract_termination_simulations, public.contract_termination_simulation_items from authenticated;

commit;
