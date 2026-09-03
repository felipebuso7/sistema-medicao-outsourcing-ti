begin;
create type public.email_delivery_status as enum('PENDING','SUCCESS','FAILED');
create table public.email_logs(
 id uuid primary key default gen_random_uuid(),billing_id uuid not null references public.billings(id) on delete restrict,
 idempotency_key uuid not null unique,to_addresses text[] not null check(cardinality(to_addresses)>0),cc_addresses text[] not null default '{}',bcc_addresses text[] not null default '{}',
 subject text not null,body_snapshot text not null,attachment_document_id uuid not null references public.billing_documents(id) on delete restrict,
 status public.email_delivery_status not null,provider text not null,provider_message_id text,error_message text,
 requested_by uuid not null references public.profiles(id) on delete restrict,requested_at timestamptz not null default now(),sent_at timestamptz,
 check((status='SUCCESS' and provider_message_id is not null and sent_at is not null) or status<>'SUCCESS')
);
create index email_logs_billing_idx on public.email_logs(billing_id,requested_at desc);
alter table public.email_logs enable row level security;
create policy email_logs_select on public.email_logs for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.email_logs from authenticated;

create function public.record_billing_email_success(p_billing_id uuid,p_idempotency_key uuid,p_to text[],p_cc text[],p_bcc text[],p_subject text,p_body text,p_document_id uuid,p_provider text,p_message_id text,p_actor_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare log_id uuid;b public.billings%rowtype;
begin
 if current_user not in ('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501';end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in ('ADMIN','TI_BILLING') and p.active) then raise exception 'Autor sem permissao' using errcode='42501';end if;
 select * into b from public.billings where id=p_billing_id for update;if not found or b.status<>'READY' then raise exception 'Cobranca deve estar pronta para envio' using errcode='22023';end if;
 if not exists(select 1 from public.billing_documents d where d.id=p_document_id and d.billing_id=p_billing_id and d.is_current) then raise exception 'PDF atual obrigatorio' using errcode='22023';end if;
 insert into public.email_logs(billing_id,idempotency_key,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,attachment_document_id,status,provider,provider_message_id,requested_by,sent_at)
 values(p_billing_id,p_idempotency_key,p_to,p_cc,p_bcc,p_subject,p_body,p_document_id,'SUCCESS',p_provider,p_message_id,p_actor_id,now()) returning id into log_id;
 update public.billings set status='SENT',sent_at=now(),sent_by=p_actor_id where id=p_billing_id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata) values(p_billing_id,'READY','SENT','Envio confirmado pelo provedor',p_actor_id,jsonb_build_object('email_log_id',log_id,'provider',p_provider,'provider_message_id',p_message_id));
 return log_id;
end;$$;
revoke all on function public.record_billing_email_success(uuid,uuid,text[],text[],text[],text,text,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.record_billing_email_success(uuid,uuid,text[],text[],text[],text,text,uuid,text,text,uuid) to service_role;
commit;
