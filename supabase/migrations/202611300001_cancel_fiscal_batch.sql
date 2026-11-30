begin;

create or replace function public.cancel_fiscal_batch(p_batch_id uuid, p_actor_id uuid, p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare batch_row public.fiscal_batches%rowtype; period_row public.billing_periods%rowtype;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501'; end if;
  if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in ('ADMIN','FISCAL') and p.active) then raise exception 'Autor sem permissao' using errcode='42501'; end if;
  select * into batch_row from public.fiscal_batches where id=p_batch_id for update;
  if not found then raise exception 'Lote fiscal inexistente' using errcode='22023'; end if;
  select * into period_row from public.billing_periods where id=batch_row.billing_period_id for update;
  if period_row.status in ('CLOSED','CANCELLED') then raise exception 'Competencia encerrada; lote nao pode ser cancelado' using errcode='22023'; end if;
  if batch_row.status not in ('DRAFT','READY') then raise exception 'Lote fiscal ja foi enviado ao Fiscal' using errcode='22023'; end if;
  if char_length(trim(coalesce(p_reason,''))) not between 10 and 2000 then raise exception 'Motivo obrigatorio' using errcode='22023'; end if;
  update public.fiscal_batches set status='CANCELLED',cancelled_by=p_actor_id,cancelled_at=now(),cancellation_reason=trim(p_reason) where id=p_batch_id;
end; $$;

revoke all on function public.cancel_fiscal_batch(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cancel_fiscal_batch(uuid,uuid,text) to service_role;

commit;
