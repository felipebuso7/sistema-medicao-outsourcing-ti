begin;

create function public.force_billing_period_to_fiscal(p_period_id uuid, p_actor_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  period_row public.billing_periods%rowtype;
  sent_count integer := 0;
begin
  if current_user not in ('service_role', 'postgres') then
    raise exception 'Função exclusiva do backend' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.user_id = p_actor_id and ur.role in ('ADMIN', 'TI_BILLING') and p.active
  ) then
    raise exception 'Autor sem permissão' using errcode = '42501';
  end if;

  select * into period_row from public.billing_periods where id = p_period_id for update;
  if not found or period_row.status in ('CLOSED', 'CANCELLED') then
    raise exception 'Competência indisponível para liberação fiscal' using errcode = '22023';
  end if;
  if not exists (select 1 from public.billings where billing_period_id = p_period_id and is_active_version and status <> 'CANCELLED') then
    raise exception 'Não há BMs ativos nesta competência' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.billings
    where billing_period_id = p_period_id and is_active_version and status not in ('SENT', 'APPROVED')
  ) then
    raise exception 'Todos os BMs ativos devem estar enviados e sem pausas antes de forçar o Fiscal' using errcode = '22023';
  end if;

  with released as (
    update public.billings
    set status = 'APPROVED'
    where billing_period_id = p_period_id and is_active_version and status = 'SENT'
    returning id
  )
  insert into public.billing_status_events (billing_id, from_status, to_status, reason, actor_id, metadata)
  select id, 'SENT', 'APPROVED', 'Prazo de contestação dispensado manualmente para faturamento fiscal', p_actor_id,
    jsonb_build_object('forced_fiscal', true, 'billing_period_id', p_period_id, 'reason', 'Liberação em lote confirmada pelo usuário')
  from released;

  get diagnostics sent_count = row_count;
  return sent_count;
end;
$$;

revoke all on function public.force_billing_period_to_fiscal(uuid, uuid) from public, anon, authenticated;
grant execute on function public.force_billing_period_to_fiscal(uuid, uuid) to service_role;

comment on function public.force_billing_period_to_fiscal(uuid, uuid) is
  'Libera em lote BMs enviados ao Fiscal, dispensando explicitamente o prazo de contestação e preservando a auditoria.';

commit;
