begin;

create type public.billing_unit_type as enum ('PROJECT', 'WORKSITE', 'DEPARTMENT', 'OTHER');
create type public.billing_contact_type as enum ('TO', 'CC', 'BCC');
create type public.inventory_mapping_field as enum ('COMPANY', 'BILLING_UNIT');

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 160),
  legal_name text not null check (char_length(trim(legal_name)) between 2 and 200),
  document text,
  document_normalized text generated always as (nullif(regexp_replace(document, '[^0-9]', '', 'g'), '')) stored,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'),
  active boolean not null default true,
  billing_enabled boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);
create unique index companies_document_unique_idx on public.companies(document_normalized) where document_normalized is not null;
create index companies_name_idx on public.companies(lower(name));

create table public.billing_units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 180),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9._-]{1,59}$'),
  type public.billing_unit_type not null,
  cost_center text,
  active boolean not null default true,
  billing_enabled boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);
create index billing_units_company_idx on public.billing_units(company_id, active, name);

create table public.billing_contacts (
  id uuid primary key default gen_random_uuid(),
  billing_unit_id uuid not null references public.billing_units(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 160),
  email text not null check (email = lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  type public.billing_contact_type not null default 'TO',
  active boolean not null default true,
  send_measurement boolean not null default true,
  send_invoice boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index billing_contacts_identity_idx on public.billing_contacts(billing_unit_id, email, type);
create index billing_contacts_unit_active_idx on public.billing_contacts(billing_unit_id, active);

create table public.inventory_mapping_rules (
  id uuid primary key default gen_random_uuid(),
  field public.inventory_mapping_field not null,
  source_value text not null check (char_length(trim(source_value)) between 1 and 300),
  source_value_normalized text not null check (char_length(trim(source_value_normalized)) between 1 and 300),
  company_id uuid not null references public.companies(id) on delete restrict,
  billing_unit_id uuid,
  active boolean not null default true,
  priority integer not null default 0 check (priority between -1000 and 1000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (billing_unit_id, company_id) references public.billing_units(id, company_id) on delete restrict,
  check ((field = 'COMPANY' and billing_unit_id is null) or (field = 'BILLING_UNIT' and billing_unit_id is not null)),
  unique (field, source_value_normalized)
);
create index inventory_mapping_rules_target_idx on public.inventory_mapping_rules(company_id, billing_unit_id, active);

alter table public.assets add column company_id uuid references public.companies(id) on delete restrict;
alter table public.assets add column billing_unit_id uuid;
alter table public.assets add constraint assets_billing_unit_company_fk
foreign key (billing_unit_id, company_id) references public.billing_units(id, company_id) on delete restrict;
alter table public.assets add constraint assets_unit_requires_company check (billing_unit_id is null or company_id is not null);
create index assets_company_idx on public.assets(company_id);
create index assets_billing_unit_idx on public.assets(billing_unit_id);

create trigger companies_set_updated_at before update on public.companies for each row execute function public.set_updated_at();
create trigger billing_units_set_updated_at before update on public.billing_units for each row execute function public.set_updated_at();
create trigger billing_contacts_set_updated_at before update on public.billing_contacts for each row execute function public.set_updated_at();
create trigger inventory_mapping_rules_set_updated_at before update on public.inventory_mapping_rules for each row execute function public.set_updated_at();

create function public.preserve_mapping_creator()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.created_by <> old.created_by then
    raise exception 'created_by é imutável' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger inventory_mapping_rules_preserve_creator before update on public.inventory_mapping_rules
for each row execute function public.preserve_mapping_creator();

create function public.audit_commercial_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs(user_id, action, entity_type, entity_id, before_data, after_data)
  values (
    auth.uid(), tg_op, tg_table_name,
    case when tg_op = 'INSERT' then new.id else old.id end,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );
  return new;
end;
$$;

create trigger companies_audit after insert or update on public.companies for each row execute function public.audit_commercial_change();
create trigger billing_units_audit after insert or update on public.billing_units for each row execute function public.audit_commercial_change();
create trigger billing_contacts_audit after insert or update on public.billing_contacts for each row execute function public.audit_commercial_change();
create trigger inventory_mapping_rules_audit after insert or update on public.inventory_mapping_rules for each row execute function public.audit_commercial_change();

create function public.apply_inventory_mapping_rule(p_rule_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  rule public.inventory_mapping_rules%rowtype;
  affected integer;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  select * into rule from public.inventory_mapping_rules where id = p_rule_id and active for update;
  if not found then raise exception 'Regra ativa não encontrada' using errcode = '22023'; end if;

  if rule.field = 'COMPANY' then
    update public.assets set company_id = rule.company_id, billing_unit_id = null
    where lower(regexp_replace(trim(source_company_name), '\s+', ' ', 'g')) = rule.source_value_normalized;
  else
    update public.assets set company_id = rule.company_id, billing_unit_id = rule.billing_unit_id
    where lower(regexp_replace(trim(source_department_name), '\s+', ' ', 'g')) = rule.source_value_normalized;
  end if;
  get diagnostics affected = row_count;
  return affected;
end;
$$;
revoke all on function public.apply_inventory_mapping_rule(uuid) from public;
grant execute on function public.apply_inventory_mapping_rule(uuid) to authenticated;

create function public.unmapped_inventory_sources()
returns table(field public.inventory_mapping_field, source_value text, asset_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select 'COMPANY'::public.inventory_mapping_field, a.source_company_name, count(*)
  from public.assets a
  where a.company_id is null and nullif(trim(a.source_company_name), '') is not null
  group by a.source_company_name
  union all
  select 'BILLING_UNIT'::public.inventory_mapping_field, a.source_department_name, count(*)
  from public.assets a
  where a.billing_unit_id is null and nullif(trim(a.source_department_name), '') is not null
  group by a.source_department_name;
$$;
grant execute on function public.unmapped_inventory_sources() to authenticated;

alter table public.companies enable row level security;
alter table public.billing_units enable row level security;
alter table public.billing_contacts enable row level security;
alter table public.inventory_mapping_rules enable row level security;

create policy companies_select on public.companies for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy companies_manage on public.companies for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

create policy billing_units_select on public.billing_units for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy billing_units_manage on public.billing_units for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

create policy billing_contacts_select on public.billing_contacts for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy billing_contacts_manage on public.billing_contacts for all to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

create policy inventory_mapping_rules_select on public.inventory_mapping_rules for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy inventory_mapping_rules_insert on public.inventory_mapping_rules for insert to authenticated
with check (created_by = auth.uid() and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy inventory_mapping_rules_update on public.inventory_mapping_rules for update to authenticated
using ((created_by = auth.uid() or public.has_role('ADMIN')) and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]))
with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));

revoke delete on public.companies, public.billing_units, public.billing_contacts, public.inventory_mapping_rules from authenticated;

commit;
