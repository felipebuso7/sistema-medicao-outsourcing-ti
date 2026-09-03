begin;

create type public.asset_lifecycle_state as enum (
  'DISCOVERED', 'RECEIVED', 'IN_STOCK', 'ASSIGNED', 'IN_USE', 'MAINTENANCE',
  'RETURN_PENDING', 'RETURNED', 'RETIRED', 'DISPOSED', 'LOST'
);
create type public.asset_governance_event_type as enum (
  'LIFECYCLE_CHANGED', 'CUSTODY_ASSIGNED', 'CUSTODY_ENDED', 'LOCATION_CHANGED',
  'MAINTENANCE_RECORDED', 'VALUE_REVIEWED', 'RISK_REVIEWED', 'EVIDENCE_ATTACHED',
  'DATA_CORRECTED'
);
create type public.change_risk as enum ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
create type public.change_status as enum (
  'DRAFT', 'ASSESSMENT', 'AUTHORIZED', 'SCHEDULED', 'IMPLEMENTING',
  'REVIEW', 'COMPLETED', 'REJECTED', 'CANCELLED'
);
create type public.improvement_status as enum (
  'REGISTERED', 'ASSESSING', 'APPROVED', 'IN_PROGRESS', 'VALIDATING', 'COMPLETED', 'REJECTED'
);

alter table public.assets
  add column lifecycle_state public.asset_lifecycle_state not null default 'DISCOVERED',
  add column lifecycle_changed_at timestamptz not null default now(),
  add column criticality text check (criticality is null or criticality in ('LOW','MEDIUM','HIGH','CRITICAL')),
  add column risk_score smallint check (risk_score is null or risk_score between 1 and 25),
  add column residual_value numeric(14,2) check (residual_value is null or residual_value >= 0),
  add column expected_retirement_at date,
  add column data_owner_id uuid references public.profiles(id) on delete set null;

create index assets_lifecycle_idx on public.assets(lifecycle_state, lifecycle_changed_at desc);
create index assets_risk_idx on public.assets(risk_score desc nulls last) where risk_score is not null;

create table public.asset_custodies (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  custodian_name text not null check (char_length(trim(custodian_name)) between 2 and 200),
  custodian_reference text,
  company_name text,
  department_name text,
  assigned_at timestamptz not null,
  returned_at timestamptz,
  delivery_evidence jsonb not null default '{}'::jsonb,
  return_evidence jsonb,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  ended_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (returned_at is null or returned_at >= assigned_at),
  check ((returned_at is null and ended_by is null) or (returned_at is not null and ended_by is not null))
);
create unique index asset_custodies_one_active_idx on public.asset_custodies(asset_id) where returned_at is null;
create index asset_custodies_custodian_idx on public.asset_custodies(lower(custodian_name), assigned_at desc);

create table public.asset_governance_events (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  custody_id uuid references public.asset_custodies(id) on delete restrict,
  event_type public.asset_governance_event_type not null,
  from_state public.asset_lifecycle_state,
  to_state public.asset_lifecycle_state,
  reason text not null check (char_length(trim(reason)) between 3 and 2000),
  before_data jsonb,
  after_data jsonb,
  evidence jsonb not null default '{}'::jsonb,
  source text not null default 'APPLICATION' check (source in ('APPLICATION','MILLDESK','SYSTEM','IMPORT')),
  correlation_id uuid not null default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  check (
    (event_type = 'LIFECYCLE_CHANGED' and from_state is not null and to_state is not null and from_state <> to_state)
    or (event_type <> 'LIFECYCLE_CHANGED')
  )
);
create index asset_governance_events_asset_idx on public.asset_governance_events(asset_id, occurred_at desc, recorded_at desc);
create index asset_governance_events_correlation_idx on public.asset_governance_events(correlation_id);

create table public.change_requests (
  id uuid primary key default gen_random_uuid(),
  change_number bigint generated always as identity unique,
  title text not null check (char_length(trim(title)) between 5 and 200),
  description text not null check (char_length(trim(description)) between 10 and 5000),
  justification text not null check (char_length(trim(justification)) between 5 and 3000),
  impact text not null check (char_length(trim(impact)) between 5 and 3000),
  implementation_plan text not null check (char_length(trim(implementation_plan)) between 5 and 5000),
  rollback_plan text not null check (char_length(trim(rollback_plan)) between 5 and 5000),
  test_plan text not null check (char_length(trim(test_plan)) between 5 and 5000),
  risk public.change_risk not null,
  status public.change_status not null default 'DRAFT',
  affected_assets uuid[] not null default '{}',
  requested_by uuid not null references public.profiles(id) on delete restrict,
  authorized_by uuid references public.profiles(id) on delete restrict,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  implemented_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (planned_end_at is null or planned_start_at is not null),
  check (planned_end_at is null or planned_end_at >= planned_start_at),
  check (status not in ('AUTHORIZED','SCHEDULED','IMPLEMENTING','REVIEW','COMPLETED') or authorized_by is not null),
  check (risk not in ('HIGH','CRITICAL') or authorized_by is null or authorized_by <> requested_by)
);
create index change_requests_status_idx on public.change_requests(status, created_at desc);
create index change_requests_schedule_idx on public.change_requests(planned_start_at) where status in ('AUTHORIZED','SCHEDULED');

create table public.change_events (
  id uuid primary key default gen_random_uuid(),
  change_request_id uuid not null references public.change_requests(id) on delete restrict,
  from_status public.change_status,
  to_status public.change_status not null,
  note text not null check (char_length(trim(note)) between 3 and 3000),
  evidence jsonb not null default '{}'::jsonb,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  occurred_at timestamptz not null default now()
);
create index change_events_request_idx on public.change_events(change_request_id, occurred_at desc);

create table public.continual_improvements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 5 and 200),
  opportunity text not null check (char_length(trim(opportunity)) between 10 and 5000),
  expected_value text not null check (char_length(trim(expected_value)) between 5 and 3000),
  baseline_metric jsonb not null default '{}'::jsonb,
  target_metric jsonb not null default '{}'::jsonb,
  result_metric jsonb,
  status public.improvement_status not null default 'REGISTERED',
  owner_id uuid not null references public.profiles(id) on delete restrict,
  due_at date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'COMPLETED' and completed_at is not null and result_metric is not null) or status <> 'COMPLETED')
);
create index continual_improvements_status_idx on public.continual_improvements(status, due_at);

create function public.reject_append_only_mutation()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Registro append-only não pode ser alterado ou excluído' using errcode = '55000';
end;
$$;

create trigger asset_governance_events_append_only before update or delete on public.asset_governance_events
for each row execute function public.reject_append_only_mutation();
create trigger change_events_append_only before update or delete on public.change_events
for each row execute function public.reject_append_only_mutation();
create trigger asset_custodies_append_only_delete before delete on public.asset_custodies
for each row execute function public.reject_append_only_mutation();
create trigger change_requests_set_updated_at before update on public.change_requests
for each row execute function public.set_updated_at();
create trigger continual_improvements_set_updated_at before update on public.continual_improvements
for each row execute function public.set_updated_at();

alter table public.asset_custodies enable row level security;
alter table public.asset_governance_events enable row level security;
alter table public.change_requests enable row level security;
alter table public.change_events enable row level security;
alter table public.continual_improvements enable row level security;

create policy asset_custodies_select on public.asset_custodies for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy asset_custodies_write on public.asset_custodies for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

create policy asset_governance_events_select on public.asset_governance_events for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy asset_governance_events_insert on public.asset_governance_events for insert to authenticated
with check (recorded_by = auth.uid() and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

create policy change_requests_select on public.change_requests for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy change_requests_write on public.change_requests for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy change_events_select on public.change_events for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy change_events_insert on public.change_events for insert to authenticated
with check (actor_id = auth.uid() and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

create policy continual_improvements_select on public.continual_improvements for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy continual_improvements_write on public.continual_improvements for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

revoke update, delete on public.asset_governance_events from authenticated;
revoke update, delete on public.change_events from authenticated;
revoke delete on public.asset_custodies from authenticated;

comment on table public.asset_governance_events is 'Trilha cronológica append-only de decisões e eventos do ciclo de vida do ativo.';
comment on table public.asset_custodies is 'Histórico de responsabilidade/custódia com evidências de entrega e devolução.';
comment on table public.change_requests is 'Fluxo de change enablement com risco, autorização, implementação, rollback, testes e revisão.';
comment on table public.continual_improvements is 'Registro de melhoria contínua com linha de base, meta e resultado mensurável.';

commit;
