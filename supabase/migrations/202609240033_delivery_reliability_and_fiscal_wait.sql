begin;

-- The statutory/customer-review window must be enforced in the database, not only in the UI.
create function public.approve_billing_for_fiscal(p_billing_id uuid,p_actor_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare b public.billings%rowtype; last_sent timestamptz;
begin
 if current_user not in ('service_role','postgres') then raise exception 'Função exclusiva do backend' using errcode='42501'; end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in ('ADMIN','TI_BILLING') and p.active) then raise exception 'Autor sem permissão' using errcode='42501'; end if;
 select * into b from public.billings where id=p_billing_id for update;
 if not found or b.status<>'SENT' or not b.is_active_version then raise exception 'Somente um BM ativo e enviado pode ser liberado ao Fiscal' using errcode='22023'; end if;
 select max(sent_at) into last_sent from public.email_logs where billing_id=p_billing_id and status='SUCCESS' and provider<>'dry-run' and sent_at is not null;
 if last_sent is null then raise exception 'Nenhum envio real confirmado foi encontrado' using errcode='22023'; end if;
 if now() < last_sent + interval '72 hours' then raise exception 'O prazo de 3 dias para contestação ainda não terminou' using errcode='22023'; end if;
 update public.billings set status='APPROVED' where id=p_billing_id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata)
 values(p_billing_id,'SENT','APPROVED','Liberação manual para faturamento fiscal após prazo de contestação',p_actor_id,jsonb_build_object('last_sent_at',last_sent,'eligible_at',last_sent + interval '72 hours'));
end; $$;
revoke all on function public.approve_billing_for_fiscal(uuid,uuid) from public,anon,authenticated;
grant execute on function public.approve_billing_for_fiscal(uuid,uuid) to service_role;

-- A scheduled delivery is a recoverable job. A transient provider failure must not be lost.
alter table public.billing_email_schedules add column if not exists attempt_count integer not null default 0 check(attempt_count>=0);
alter table public.billing_email_schedules add column if not exists next_attempt_at timestamptz;
alter table public.billing_email_schedules add column if not exists processing_started_at timestamptz;
update public.billing_email_schedules set next_attempt_at=scheduled_for where next_attempt_at is null;
alter table public.billing_email_schedules alter column next_attempt_at set not null;
create index if not exists billing_email_schedules_retry_idx on public.billing_email_schedules(next_attempt_at) where status in ('PENDING','FAILED');

create table if not exists public.email_delivery_attempts(
 id uuid primary key default gen_random_uuid(),
 billing_id uuid references public.billings(id) on delete restrict,
 fiscal_batch_id uuid references public.fiscal_batches(id) on delete restrict,
 schedule_id uuid references public.billing_email_schedules(id) on delete restrict,
 provider text not null,
 outcome text not null check(outcome in('SUCCESS','FAILED')),
 error_message text,
 provider_message_id text,
 attempted_at timestamptz not null default now(),
 check(num_nonnulls(billing_id,fiscal_batch_id)=1)
);
create index if not exists email_delivery_attempts_billing_idx on public.email_delivery_attempts(billing_id,attempted_at desc);
create index if not exists email_delivery_attempts_fiscal_idx on public.email_delivery_attempts(fiscal_batch_id,attempted_at desc);
alter table public.email_delivery_attempts enable row level security;
create policy email_delivery_attempts_select on public.email_delivery_attempts for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.email_delivery_attempts from authenticated;

create or replace function public.schedule_billing_email(
 p_billing_id uuid,p_scheduled_for timestamptz,p_to text[],p_cc text[],p_bcc text[],p_subject text,p_body text,p_document_id uuid,p_idempotency_key uuid,p_actor_id uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare schedule_id uuid;b public.billings%rowtype;
begin
 if current_user not in ('service_role','postgres') then raise exception 'Função exclusiva do backend' using errcode='42501';end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in ('ADMIN','TI_BILLING') and p.active) then raise exception 'Autor sem permissão' using errcode='42501';end if;
 if p_scheduled_for<=now() then raise exception 'Agendamento deve estar no futuro' using errcode='22023';end if;
 select * into b from public.billings where id=p_billing_id for update;
 if not found or b.status<>'READY' or not b.is_active_version then raise exception 'BM precisa estar pronto e ativo' using errcode='22023';end if;
 if not exists(select 1 from public.billing_documents d where d.id=p_document_id and d.billing_id=p_billing_id and d.is_current) then raise exception 'PDF atual obrigatório' using errcode='22023';end if;
 select id into schedule_id from public.billing_email_schedules where idempotency_key=p_idempotency_key;
 if schedule_id is not null then return schedule_id;end if;
 insert into public.billing_email_schedules(billing_id,scheduled_for,next_attempt_at,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,document_id,idempotency_key,scheduled_by)
 values(p_billing_id,p_scheduled_for,p_scheduled_for,p_to,p_cc,p_bcc,p_subject,p_body,p_document_id,p_idempotency_key,p_actor_id) returning id into schedule_id;
 update public.billings set status='SCHEDULED' where id=p_billing_id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata) values(p_billing_id,'READY','SCHEDULED','Envio do BM agendado',p_actor_id,jsonb_build_object('schedule_id',schedule_id,'scheduled_for',p_scheduled_for));
 return schedule_id;
end; $$;
revoke all on function public.schedule_billing_email(uuid,timestamptz,text[],text[],text[],text,text,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.schedule_billing_email(uuid,timestamptz,text[],text[],text[],text,text,uuid,uuid,uuid) to service_role;

commit;
