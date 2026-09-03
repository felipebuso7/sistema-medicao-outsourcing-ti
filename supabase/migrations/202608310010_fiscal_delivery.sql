begin;
create table public.fiscal_documents(
 id uuid primary key default gen_random_uuid(),fiscal_batch_id uuid not null references public.fiscal_batches(id) on delete restrict,
 document_type text not null check(document_type in('XLSX','PDF')),version integer not null check(version>0),is_current boolean not null default true,
 storage_path text not null unique,sha256 text not null check(sha256~'^[a-f0-9]{64}$'),size_bytes bigint not null check(size_bytes>0),created_by uuid not null references public.profiles(id) on delete restrict,created_at timestamptz not null default now(),unique(fiscal_batch_id,document_type,version)
);
create unique index fiscal_documents_current_idx on public.fiscal_documents(fiscal_batch_id,document_type) where is_current;
create table public.fiscal_email_logs(
 id uuid primary key default gen_random_uuid(),fiscal_batch_id uuid not null references public.fiscal_batches(id) on delete restrict,idempotency_key uuid not null unique,
 to_addresses text[] not null check(cardinality(to_addresses)>0),cc_addresses text[] not null default '{}',subject text not null,body_snapshot text not null,
 xlsx_document_id uuid not null references public.fiscal_documents(id) on delete restrict,status public.email_delivery_status not null,provider text not null,provider_message_id text,error_message text,
 requested_by uuid not null references public.profiles(id) on delete restrict,requested_at timestamptz not null default now(),sent_at timestamptz,
 check((status='SUCCESS' and provider_message_id is not null and sent_at is not null) or status<>'SUCCESS')
);
create index fiscal_email_logs_batch_idx on public.fiscal_email_logs(fiscal_batch_id,requested_at desc);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('fiscal-documents','fiscal-documents',false,20971520,array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/pdf']) on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create function public.register_fiscal_document(p_batch_id uuid,p_document_type text,p_storage_path text,p_sha256 text,p_size_bytes bigint,p_actor_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare document_id uuid;next_version integer;
begin
 if current_user not in('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501';end if;
 if p_document_type not in('XLSX','PDF') then raise exception 'Tipo invalido' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text||p_document_type,0));
 select id into document_id from public.fiscal_documents where fiscal_batch_id=p_batch_id and document_type=p_document_type and is_current and sha256=p_sha256;if document_id is not null then return document_id;end if;
 select coalesce(max(version),0)+1 into next_version from public.fiscal_documents where fiscal_batch_id=p_batch_id and document_type=p_document_type;
 update public.fiscal_documents set is_current=false where fiscal_batch_id=p_batch_id and document_type=p_document_type and is_current;
 insert into public.fiscal_documents(fiscal_batch_id,document_type,version,storage_path,sha256,size_bytes,created_by) values(p_batch_id,p_document_type,next_version,p_storage_path,p_sha256,p_size_bytes,p_actor_id) returning id into document_id;
 if p_document_type='XLSX' then update public.fiscal_batches set status='READY' where id=p_batch_id and status='DRAFT';end if;
 return document_id;
end;$$;
create function public.record_fiscal_email_success(p_batch_id uuid,p_idempotency_key uuid,p_to text[],p_cc text[],p_subject text,p_body text,p_xlsx_document_id uuid,p_provider text,p_message_id text,p_actor_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare log_id uuid;batch public.fiscal_batches%rowtype;
begin
 if current_user not in('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501';end if;
 select * into batch from public.fiscal_batches where id=p_batch_id for update;if not found or batch.status<>'READY' then raise exception 'Lote deve estar pronto' using errcode='22023';end if;
 if not exists(select 1 from public.fiscal_documents where id=p_xlsx_document_id and fiscal_batch_id=p_batch_id and document_type='XLSX' and is_current) then raise exception 'XLSX atual obrigatorio' using errcode='22023';end if;
 insert into public.fiscal_email_logs(fiscal_batch_id,idempotency_key,to_addresses,cc_addresses,subject,body_snapshot,xlsx_document_id,status,provider,provider_message_id,requested_by,sent_at) values(p_batch_id,p_idempotency_key,p_to,p_cc,p_subject,p_body,p_xlsx_document_id,'SUCCESS',p_provider,p_message_id,p_actor_id,now()) returning id into log_id;
 update public.fiscal_batches set status='SENT',sent_by=p_actor_id,sent_at=now() where id=p_batch_id;return log_id;
end;$$;
revoke all on function public.register_fiscal_document(uuid,text,text,text,bigint,uuid),public.record_fiscal_email_success(uuid,uuid,text[],text[],text,text,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.register_fiscal_document(uuid,text,text,text,bigint,uuid),public.record_fiscal_email_success(uuid,uuid,text[],text[],text,text,uuid,text,text,uuid) to service_role;
alter table public.fiscal_documents enable row level security;alter table public.fiscal_email_logs enable row level security;
create policy fiscal_documents_select on public.fiscal_documents for select to authenticated using(exists(select 1 from public.fiscal_batches f where f.id=fiscal_batch_id));
create policy fiscal_email_logs_select on public.fiscal_email_logs for select to authenticated using(public.has_any_role(array['ADMIN','FISCAL','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.fiscal_documents,public.fiscal_email_logs from authenticated;
commit;
