begin;

create extension if not exists btree_gist with schema extensions;

create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  asset_type_id uuid not null references public.asset_types(id) on delete restrict,
  billing_enabled boolean not null,
  monthly_price numeric(14,2),
  effective_from date not null,
  effective_to date,
  description text check (description is null or char_length(description) <= 1000),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  check ((billing_enabled and monthly_price is not null and monthly_price > 0) or (not billing_enabled and monthly_price is null))
);

alter table public.pricing_rules add constraint pricing_rules_no_overlapping_periods
exclude using gist (
  asset_type_id with =,
  daterange(effective_from, coalesce(effective_to, 'infinity'::date), '[]') with &&
);

create index pricing_rules_type_dates_idx on public.pricing_rules(asset_type_id, effective_from desc);
create index pricing_rules_current_idx on public.pricing_rules(asset_type_id, effective_from, effective_to);

create trigger pricing_rules_audit after insert or update on public.pricing_rules
for each row execute function public.audit_commercial_change();

create function public.create_pricing_rule(
  p_asset_type_id uuid,
  p_billing_enabled boolean,
  p_monthly_price numeric,
  p_effective_from date,
  p_effective_to date,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  open_rule public.pricing_rules%rowtype;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  perform 1 from public.asset_types where id = p_asset_type_id for update;
  if not found then raise exception 'Tipo de ativo inexistente' using errcode = '22023'; end if;

  select * into open_rule from public.pricing_rules
  where asset_type_id = p_asset_type_id and effective_to is null and effective_from < p_effective_from
  order by effective_from desc limit 1 for update;

  if found then
    update public.pricing_rules set effective_to = p_effective_from - 1 where id = open_rule.id;
  end if;

  insert into public.pricing_rules(asset_type_id, billing_enabled, monthly_price, effective_from, effective_to, description, created_by)
  values (p_asset_type_id, p_billing_enabled, case when p_billing_enabled then p_monthly_price else null end, p_effective_from, p_effective_to, nullif(trim(p_description), ''), auth.uid())
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.create_pricing_rule(uuid, boolean, numeric, date, date, text) from public;
grant execute on function public.create_pricing_rule(uuid, boolean, numeric, date, date, text) to authenticated;

alter table public.pricing_rules enable row level security;
create policy pricing_rules_select on public.pricing_rules for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));

revoke insert, update, delete on public.pricing_rules from authenticated;

comment on constraint pricing_rules_no_overlapping_periods on public.pricing_rules is 'Impede duas configurações comerciais vigentes para o mesmo tipo e dia.';
comment on function public.create_pricing_rule(uuid, boolean, numeric, date, date, text) is 'Versiona a configuração, encerrando a regra aberta anterior no dia precedente.';

commit;
