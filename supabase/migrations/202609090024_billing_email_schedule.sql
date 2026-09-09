begin;

alter type public.billing_status add value if not exists 'SCHEDULED' before 'SENT';

create type public.billing_schedule_status as enum ('PENDING','PROCESSING','SENT','CANCELLED','FAILED');

create table public.billing_email_schedules(
 id uuid primary key default gen_random_uuid(),
 billing_id uuid not null references public.billings(id) on delete restrict,
 scheduled_for timestamptz not null,
 to_addresses text[] not null check(cardinality(to_addresses)>0),
 cc_addresses text[] not null default '{}',
 bcc_addresses text[] not null default '{}',
 subject text not null,
 body_snapshot text not null,
 document_id uuid not null references public.billing_documents(id) on delete restrict,
 status public.billing_schedule_status not null default 'PENDING',
 idempotency_key uuid not null unique,
 scheduled_by uuid not null references public.profiles(id) on delete restrict,
 processed_at timestamptz,
 failure_reason text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(scheduled_for > created_at)
);
create unique index billing_email_schedules_active_billing_idx on public.billing_email_schedules(billing_id) where status in ('PENDING','PROCESSING');
create index billing_email_schedules_due_idx on public.billing_email_schedules(scheduled_for) where status='PENDING';
create trigger billing_email_schedules_updated before update on public.billing_email_schedules for each row execute function public.set_updated_at();

create function public.schedule_billing_email(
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
 insert into public.billing_email_schedules(billing_id,scheduled_for,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,document_id,idempotency_key,scheduled_by)
 values(p_billing_id,p_scheduled_for,p_to,p_cc,p_bcc,p_subject,p_body,p_document_id,p_idempotency_key,p_actor_id) returning id into schedule_id;
 update public.billings set status='SCHEDULED' where id=p_billing_id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata) values(p_billing_id,'READY','SCHEDULED','Envio do BM agendado',p_actor_id,jsonb_build_object('schedule_id',schedule_id,'scheduled_for',p_scheduled_for));
 return schedule_id;
end; $$;
revoke all on function public.schedule_billing_email(uuid,timestamptz,text[],text[],text[],text,text,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.schedule_billing_email(uuid,timestamptz,text[],text[],text[],text,text,uuid,uuid,uuid) to service_role;

alter table public.billing_email_schedules enable row level security;
create policy billing_email_schedules_select on public.billing_email_schedules for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.billing_email_schedules from authenticated;
commit;
