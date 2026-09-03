begin;

create type public.service_status as enum ('DESIGN','ACTIVE','SUSPENDED','RETIRED');
create type public.sla_measurement_type as enum ('AVAILABILITY','RESPONSE_TIME','RESOLUTION_TIME','FULFILLMENT_TIME','CUSTOM');
create type public.sla_target_operator as enum ('GTE','LTE');

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check(char_length(trim(legal_name)) between 2 and 200),
  trade_name text,
  tax_id text,
  service_owner_id uuid references public.profiles(id) on delete set null,
  escalation_contacts jsonb not null default '[]'::jsonb,
  risk_level text not null default 'MEDIUM' check(risk_level in ('LOW','MEDIUM','HIGH','CRITICAL')),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index suppliers_tax_id_idx on public.suppliers(tax_id) where tax_id is not null;

create table public.service_catalog (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check(code ~ '^[A-Z][A-Z0-9_-]{2,39}$'),
  name text not null check(char_length(trim(name)) between 3 and 200),
  description text not null check(char_length(trim(description)) between 10 and 5000),
  value_proposition text not null check(char_length(trim(value_proposition)) between 5 and 3000),
  service_owner_id uuid not null references public.profiles(id) on delete restrict,
  business_owner text,
  support_hours text not null,
  status public.service_status not null default 'DESIGN',
  criticality text not null default 'MEDIUM' check(criticality in ('LOW','MEDIUM','HIGH','CRITICAL')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.service_offerings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.service_catalog(id) on delete restrict,
  name text not null check(char_length(trim(name)) between 3 and 200),
  description text not null,
  request_channel text,
  fulfillment_target_minutes integer check(fulfillment_target_minutes is null or fulfillment_target_minutes > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(service_id,name)
);

create table public.service_contracts (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.suppliers(id) on delete restrict,
  service_id uuid not null references public.service_catalog(id) on delete restrict,
  contract_number text not null,
  starts_at date not null, ends_at date,
  value_amount numeric(14,2) check(value_amount is null or value_amount >= 0),
  notice_days integer not null default 30 check(notice_days >= 0),
  document_evidence jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(ends_at is null or ends_at >= starts_at), unique(service_id,contract_number)
);

create table public.sla_definitions (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.service_catalog(id) on delete restrict,
  offering_id uuid references public.service_offerings(id) on delete restrict,
  name text not null,
  measurement_type public.sla_measurement_type not null,
  target_operator public.sla_target_operator not null,
  target_value numeric(12,4) not null,
  unit text not null check(unit in ('PERCENT','MINUTES','HOURS','DAYS','COUNT')),
  measurement_window text not null,
  calculation_rule text not null check(char_length(trim(calculation_rule)) between 10 and 3000),
  exclusion_rule text,
  penalty_rule text,
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(service_id,name)
);

create table public.sla_measurements (
  id uuid primary key default gen_random_uuid(),
  sla_definition_id uuid not null references public.sla_definitions(id) on delete restrict,
  period_start timestamptz not null, period_end timestamptz not null,
  measured_value numeric(12,4) not null,
  compliant boolean not null,
  source_data_hash text check(source_data_hash is null or source_data_hash ~ '^[a-f0-9]{64}$'),
  evidence jsonb not null default '{}'::jsonb,
  measured_by uuid references public.profiles(id) on delete set null,
  measured_at timestamptz not null default now(),
  check(period_end > period_start), unique(sla_definition_id,period_start,period_end)
);

create table public.service_asset_relations (
  service_id uuid not null references public.service_catalog(id) on delete restrict,
  asset_id uuid not null references public.assets(id) on delete restrict,
  relationship_type text not null check(relationship_type in ('SUPPORTS','DEPENDS_ON','HOSTS','MONITORS','BACKUP_OF')),
  criticality text not null default 'MEDIUM' check(criticality in ('LOW','MEDIUM','HIGH','CRITICAL')),
  valid_from timestamptz not null default now(), valid_until timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key(service_id,asset_id,relationship_type,valid_from), check(valid_until is null or valid_until > valid_from)
);

create trigger suppliers_set_updated_at before update on public.suppliers for each row execute function public.set_updated_at();
create trigger service_catalog_set_updated_at before update on public.service_catalog for each row execute function public.set_updated_at();
create trigger service_offerings_set_updated_at before update on public.service_offerings for each row execute function public.set_updated_at();
create trigger service_contracts_set_updated_at before update on public.service_contracts for each row execute function public.set_updated_at();
create trigger sla_definitions_set_updated_at before update on public.sla_definitions for each row execute function public.set_updated_at();

alter table public.suppliers enable row level security; alter table public.service_catalog enable row level security;
alter table public.service_offerings enable row level security; alter table public.service_contracts enable row level security;
alter table public.sla_definitions enable row level security; alter table public.sla_measurements enable row level security;
alter table public.service_asset_relations enable row level security;

create policy suppliers_read on public.suppliers for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy services_read on public.service_catalog for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy offerings_read on public.service_offerings for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy contracts_read on public.service_contracts for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy sla_definitions_read on public.sla_definitions for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy sla_measurements_read on public.sla_measurements for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy service_asset_relations_read on public.service_asset_relations for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy suppliers_manage on public.suppliers for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy services_manage on public.service_catalog for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy offerings_manage on public.service_offerings for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy contracts_manage on public.service_contracts for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy sla_definitions_manage on public.sla_definitions for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy sla_measurements_manage on public.sla_measurements for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy service_asset_relations_manage on public.service_asset_relations for all to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check(created_by=auth.uid() and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

comment on table public.service_catalog is 'Catálogo de serviços: valor, propriedade, suporte, criticidade e estado.';
comment on table public.sla_definitions is 'Metas mensuráveis com regra de cálculo, exclusões e consequências contratuais.';
comment on table public.service_asset_relations is 'Base incremental da CMDB; relaciona serviços a ativos sem afirmar completude de configuração.';
commit;
