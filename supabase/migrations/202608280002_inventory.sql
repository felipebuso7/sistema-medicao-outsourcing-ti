begin;

create type public.inventory_import_status as enum ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');
create type public.asset_key_strategy as enum ('EXTERNAL_ID', 'SERIAL', 'PATRIMONY', 'HOSTNAME');
create type public.asset_change_type as enum ('CREATED', 'UPDATED', 'SEEN_UNCHANGED');

create table public.inventory_imports (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  idempotency_key uuid not null unique,
  status public.inventory_import_status not null default 'RUNNING',
  requested_by uuid not null references public.profiles(id) on delete restrict,
  received_count integer not null default 0 check (received_count >= 0),
  inserted_count integer not null default 0 check (inserted_count >= 0),
  updated_count integer not null default 0 check (updated_count >= 0),
  unchanged_count integer not null default 0 check (unchanged_count >= 0),
  error_count integer not null default 0 check (error_count >= 0),
  duration_ms integer check (duration_ms >= 0),
  error_summary text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'RUNNING' and finished_at is null) or (status <> 'RUNNING' and finished_at is not null))
);

create unique index inventory_imports_one_running_provider_idx
on public.inventory_imports(provider) where status = 'RUNNING';
create index inventory_imports_started_idx on public.inventory_imports(started_at desc);

create table public.inventory_import_errors (
  id uuid primary key default gen_random_uuid(),
  inventory_import_id uuid not null references public.inventory_imports(id) on delete cascade,
  external_key text,
  row_index integer check (row_index >= 0),
  error_code text not null check (char_length(error_code) between 2 and 80),
  message text not null check (char_length(message) between 2 and 1000),
  payload_redacted jsonb,
  created_at timestamptz not null default now()
);
create index inventory_import_errors_import_idx on public.inventory_import_errors(inventory_import_id, created_at);

create table public.asset_types (
  id uuid primary key default gen_random_uuid(),
  source_name text not null check (char_length(trim(source_name)) between 1 and 200),
  normalized_source_name text not null unique check (char_length(trim(normalized_source_name)) between 1 and 200),
  display_name text not null check (char_length(trim(display_name)) between 1 and 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  external_key text not null unique check (char_length(external_key) between 4 and 300),
  external_asset_id text,
  external_key_strategy public.asset_key_strategy not null,
  enabled boolean,
  hostname text,
  description text,
  purchase_cost numeric(14,2) check (purchase_cost is null or purchase_cost >= 0),
  purchased_at date,
  manufacturer text,
  model text,
  employee_name text,
  invoice text,
  patrimony text,
  guarantee text,
  source_expiration_date text,
  delivered_at date,
  serial text,
  source_company_name text,
  source_department_name text,
  supplier text,
  asset_type_id uuid not null references public.asset_types(id) on delete restrict,
  source_payload jsonb not null,
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_import_id uuid not null references public.inventory_imports(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (last_seen_at >= first_seen_at)
);

create index assets_type_idx on public.assets(asset_type_id);
create index assets_hostname_idx on public.assets(lower(hostname));
create index assets_serial_idx on public.assets(lower(serial)) where serial is not null;
create index assets_patrimony_idx on public.assets(lower(patrimony)) where patrimony is not null;
create index assets_source_company_idx on public.assets(lower(source_company_name));
create index assets_source_department_idx on public.assets(lower(source_department_name));
create index assets_last_seen_idx on public.assets(last_seen_at desc);

create table public.asset_sync_events (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  inventory_import_id uuid not null references public.inventory_imports(id) on delete restrict,
  change_type public.asset_change_type not null,
  changed_fields text[] not null default '{}',
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index asset_sync_events_asset_idx on public.asset_sync_events(asset_id, created_at desc);
create index asset_sync_events_import_idx on public.asset_sync_events(inventory_import_id, created_at);

create trigger asset_types_set_updated_at before update on public.asset_types
for each row execute function public.set_updated_at();
create trigger assets_set_updated_at before update on public.assets
for each row execute function public.set_updated_at();

create function public.apply_inventory_import(p_import_id uuid, p_assets jsonb)
returns table(inserted_count integer, updated_count integer, unchanged_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  current_asset public.assets%rowtype;
  resulting_asset public.assets%rowtype;
  resolved_type_id uuid;
  inserted_total integer := 0;
  updated_total integer := 0;
  unchanged_total integer := 0;
  changed text[];
begin
  if not public.has_any_role(array['ADMIN', 'TI_BILLING']::public.app_role[]) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.inventory_imports i
    where i.id = p_import_id and i.requested_by = auth.uid() and i.status = 'RUNNING'
  ) then
    raise exception 'Importação inexistente, finalizada ou pertencente a outro usuário' using errcode = '22023';
  end if;
  if jsonb_typeof(p_assets) <> 'array' then
    raise exception 'p_assets deve ser um array JSON' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_assets)
  loop
    insert into public.asset_types(source_name, normalized_source_name, display_name)
    values (item->>'sourceType', item->>'normalizedSourceType', item->>'sourceType')
    on conflict (normalized_source_name) do update set source_name = excluded.source_name
    returning id into resolved_type_id;

    select * into current_asset from public.assets where external_key = item->>'externalKey' for update;

    if not found then
      insert into public.assets (
        external_key, external_asset_id, external_key_strategy, enabled, hostname, description,
        purchase_cost, purchased_at, manufacturer, model, employee_name, invoice, patrimony,
        guarantee, source_expiration_date, delivered_at, serial, source_company_name,
        source_department_name, supplier, asset_type_id, source_payload, source_hash, last_import_id
      ) values (
        item->>'externalKey', item->>'externalAssetId', (item->>'externalKeyStrategy')::public.asset_key_strategy,
        (item->>'enabled')::boolean, item->>'hostname', item->>'description',
        nullif(item->>'purchaseCost','')::numeric, nullif(item->>'purchasedAt','')::date,
        item->>'manufacturer', item->>'model', item->>'employeeName', item->>'invoice', item->>'patrimony',
        item->>'guarantee', item->>'sourceExpirationDate', nullif(item->>'deliveredAt','')::date,
        item->>'serial', item->>'sourceCompanyName', item->>'sourceDepartmentName', item->>'supplier',
        resolved_type_id, item->'sourcePayload', item->>'sourceHash', p_import_id
      ) returning * into resulting_asset;
      insert into public.asset_sync_events(asset_id, inventory_import_id, change_type, after_data)
      values (resulting_asset.id, p_import_id, 'CREATED', to_jsonb(resulting_asset) - 'source_payload');
      inserted_total := inserted_total + 1;
    elsif current_asset.source_hash <> item->>'sourceHash' then
      changed := array_remove(array[
        case when current_asset.enabled is distinct from (item->>'enabled')::boolean then 'enabled' end,
        case when current_asset.hostname is distinct from item->>'hostname' then 'hostname' end,
        case when current_asset.serial is distinct from item->>'serial' then 'serial' end,
        case when current_asset.patrimony is distinct from item->>'patrimony' then 'patrimony' end,
        case when current_asset.source_company_name is distinct from item->>'sourceCompanyName' then 'source_company_name' end,
        case when current_asset.source_department_name is distinct from item->>'sourceDepartmentName' then 'source_department_name' end,
        case when current_asset.delivered_at is distinct from nullif(item->>'deliveredAt','')::date then 'delivered_at' end,
        case when current_asset.source_hash is distinct from item->>'sourceHash' then 'source_payload' end
      ], null);
      update public.assets set
        external_asset_id = item->>'externalAssetId', external_key_strategy = (item->>'externalKeyStrategy')::public.asset_key_strategy,
        enabled = (item->>'enabled')::boolean, hostname = item->>'hostname', description = item->>'description',
        purchase_cost = nullif(item->>'purchaseCost','')::numeric, purchased_at = nullif(item->>'purchasedAt','')::date,
        manufacturer = item->>'manufacturer', model = item->>'model', employee_name = item->>'employeeName',
        invoice = item->>'invoice', patrimony = item->>'patrimony', guarantee = item->>'guarantee',
        source_expiration_date = item->>'sourceExpirationDate', delivered_at = nullif(item->>'deliveredAt','')::date,
        serial = item->>'serial', source_company_name = item->>'sourceCompanyName',
        source_department_name = item->>'sourceDepartmentName', supplier = item->>'supplier',
        asset_type_id = resolved_type_id, source_payload = item->'sourcePayload', source_hash = item->>'sourceHash',
        last_seen_at = now(), last_import_id = p_import_id
      where id = current_asset.id returning * into resulting_asset;
      insert into public.asset_sync_events(asset_id, inventory_import_id, change_type, changed_fields, before_data, after_data)
      values (resulting_asset.id, p_import_id, 'UPDATED', changed, to_jsonb(current_asset) - 'source_payload', to_jsonb(resulting_asset) - 'source_payload');
      updated_total := updated_total + 1;
    else
      update public.assets set last_seen_at = now(), last_import_id = p_import_id where id = current_asset.id;
      unchanged_total := unchanged_total + 1;
    end if;
  end loop;

  return query select inserted_total, updated_total, unchanged_total;
end;
$$;

revoke all on function public.apply_inventory_import(uuid, jsonb) from public;
grant execute on function public.apply_inventory_import(uuid, jsonb) to authenticated;

alter table public.inventory_imports enable row level security;
alter table public.inventory_import_errors enable row level security;
alter table public.asset_types enable row level security;
alter table public.assets enable row level security;
alter table public.asset_sync_events enable row level security;

create policy inventory_imports_select on public.inventory_imports for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy inventory_imports_insert on public.inventory_imports for insert to authenticated
with check (requested_by = auth.uid() and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy inventory_imports_update_own on public.inventory_imports for update to authenticated
using (requested_by = auth.uid() and status = 'RUNNING')
with check (requested_by = auth.uid());

create policy inventory_errors_select on public.inventory_import_errors for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy inventory_errors_insert on public.inventory_import_errors for insert to authenticated
with check (
  public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])
  and exists (
    select 1 from public.inventory_imports i
    where i.id = inventory_import_id and i.requested_by = auth.uid() and i.status = 'RUNNING'
  )
);

create policy asset_types_select on public.asset_types for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy assets_select on public.assets for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy asset_sync_events_select on public.asset_sync_events for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));

comment on column public.assets.source_expiration_date is 'Valor original da API; interpretado comercialmente em delivered_at.';
comment on column public.assets.source_payload is 'Payload de origem para auditoria; nunca deve conter tokens ou segredos.';
comment on function public.apply_inventory_import(uuid, jsonb) is 'Aplica lote por upsert e registra mudanças sem excluir ativos ausentes.';

commit;
