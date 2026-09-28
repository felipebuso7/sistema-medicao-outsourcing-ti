begin;

alter table public.inventory_imports
  add column if not exists deactivated_count integer not null default 0 check (deactivated_count >= 0);

create or replace function public.deactivate_assets_absent_from_inventory_import(p_import_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deactivated_total integer := 0;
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

  with deactivated as (
    update public.assets
    set enabled = false
    where enabled is distinct from false
      and last_import_id is distinct from p_import_id
    returning id
  ), events as (
    insert into public.asset_sync_events (asset_id, inventory_import_id, change_type, changed_fields, before_data, after_data)
    select a.id, p_import_id, 'UPDATED'::public.asset_change_type,
      array['enabled', 'removed_from_source'],
      jsonb_build_object('enabled', true),
      jsonb_build_object('enabled', false, 'removed_from_source', true)
    from public.assets a
    join deactivated d on d.id = a.id
  )
  select count(*) into deactivated_total from deactivated;

  return deactivated_total;
end;
$$;

revoke all on function public.deactivate_assets_absent_from_inventory_import(uuid) from public;
grant execute on function public.deactivate_assets_absent_from_inventory_import(uuid) to authenticated;

comment on function public.deactivate_assets_absent_from_inventory_import(uuid) is
  'Desativa ativos ausentes de uma importação completa, sem apagar o histórico local.';

commit;
