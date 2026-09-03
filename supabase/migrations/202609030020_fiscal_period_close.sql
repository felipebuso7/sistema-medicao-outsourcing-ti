begin;

create table public.fiscal_period_closures(
 id uuid primary key default gen_random_uuid(),
 fiscal_batch_id uuid not null unique references public.fiscal_batches(id) on delete restrict,
 billing_period_id uuid not null unique references public.billing_periods(id) on delete restrict,
 idempotency_key uuid not null unique,
 billing_count integer not null check(billing_count>0),
 snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),
 closed_by uuid not null references public.profiles(id) on delete restrict,
 closed_at timestamptz not null default now()
);

create function public.close_fiscal_period(p_batch_id uuid,p_actor_id uuid,p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare batch public.fiscal_batches%rowtype;period public.billing_periods%rowtype;period_id uuid;closure_id uuid;active_count integer;matched_count integer;updated_count integer;
begin
 if current_user not in('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501';end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in('ADMIN','FISCAL') and p.active) then raise exception 'Autor sem permissao' using errcode='42501';end if;
 select id into closure_id from public.fiscal_period_closures where idempotency_key=p_idempotency_key;
 if closure_id is not null then
  if not exists(select 1 from public.fiscal_period_closures where id=closure_id and fiscal_batch_id=p_batch_id) then raise exception 'Chave usada em outro fechamento' using errcode='22023';end if;
  return closure_id;
 end if;
 select billing_period_id into period_id from public.fiscal_batches where id=p_batch_id;
 if period_id is null then raise exception 'Lote fiscal inexistente' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('fiscal-close:'||period_id::text,0));
 select * into period from public.billing_periods where id=period_id for update;
 select * into batch from public.fiscal_batches where id=p_batch_id for update;
 select id into closure_id from public.fiscal_period_closures where fiscal_batch_id=p_batch_id;
 if closure_id is not null then return closure_id;end if;
 if batch.status<>'SENT' then raise exception 'Lote fiscal deve estar enviado' using errcode='22023';end if;
 if period.status in('CLOSED','CANCELLED') then raise exception 'Competencia indisponivel para fechamento' using errcode='22023';end if;
 select count(*) into active_count from public.billings b where b.billing_period_id=period.id and b.is_active_version and b.status<>'CANCELLED';
 select count(*) into matched_count from public.fiscal_batch_items i join public.billings b on b.id=i.billing_id where i.fiscal_batch_id=p_batch_id and b.billing_period_id=period.id and b.is_active_version and b.status='APPROVED';
 if active_count<>batch.billing_count or matched_count<>batch.billing_count then raise exception 'Existem BMs pendentes, substituidos ou fora do lote fiscal' using errcode='22023';end if;
 update public.billings b set status='INVOICED' from public.fiscal_batch_items i where i.fiscal_batch_id=p_batch_id and i.billing_id=b.id and b.status='APPROVED' and b.is_active_version;
 get diagnostics updated_count=row_count;
 if updated_count<>batch.billing_count then raise exception 'Quantidade faturada diverge do lote' using errcode='22023';end if;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata)
 select i.billing_id,'APPROVED','INVOICED','Competência encerrada após envio fiscal',p_actor_id,jsonb_build_object('fiscal_batch_id',p_batch_id)
 from public.fiscal_batch_items i where i.fiscal_batch_id=p_batch_id;
 update public.billing_periods set status='CLOSED' where id=period.id;
 insert into public.fiscal_period_closures(fiscal_batch_id,billing_period_id,idempotency_key,billing_count,snapshot_hash,closed_by)
 values(p_batch_id,period.id,p_idempotency_key,batch.billing_count,batch.snapshot_hash,p_actor_id) returning id into closure_id;
 insert into public.audit_logs(user_id,action,entity_type,entity_id,after_data,metadata)
 values(p_actor_id,'FISCAL_PERIOD_CLOSED','billing_periods',period.id,jsonb_build_object('status','CLOSED'),jsonb_build_object('fiscal_batch_id',p_batch_id,'closure_id',closure_id,'billing_count',batch.billing_count));
 return closure_id;
end;$$;

revoke all on function public.close_fiscal_period(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.close_fiscal_period(uuid,uuid,uuid) to service_role;
alter table public.fiscal_period_closures enable row level security;
create policy fiscal_period_closures_select on public.fiscal_period_closures for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.fiscal_period_closures from authenticated;

commit;
