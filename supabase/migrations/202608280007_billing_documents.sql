begin;

create table public.billing_documents (
  id uuid primary key default gen_random_uuid(),
  billing_id uuid not null references public.billings(id) on delete restrict,
  document_type text not null default 'MEASUREMENT_PDF' check(document_type='MEASUREMENT_PDF'),
  version integer not null check(version>0),
  is_current boolean not null default true,
  storage_path text not null unique,
  sha256 text not null check(sha256~'^[a-f0-9]{64}$'),
  size_bytes bigint not null check(size_bytes>0),
  template_version text not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(billing_id,document_type,version)
);
create unique index billing_documents_current_idx on public.billing_documents(billing_id,document_type) where is_current;
create index billing_documents_billing_idx on public.billing_documents(billing_id,created_at desc);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('billing-documents','billing-documents',false,20971520,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

alter table public.billing_documents enable row level security;
create policy billing_documents_select on public.billing_documents for select to authenticated
using(exists(select 1 from public.billings b where b.id=billing_id));
revoke insert,update,delete on public.billing_documents from authenticated;

create function public.register_billing_document(p_billing_id uuid,p_storage_path text,p_sha256 text,p_size_bytes bigint,p_template_version text,p_created_by uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare document_id uuid; next_version integer;
begin
  if current_user not in ('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501'; end if;
  if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_created_by and ur.role in ('ADMIN','TI_BILLING') and p.active) then raise exception 'Autor sem permissao' using errcode='42501'; end if;
  if not exists(select 1 from public.billings where id=p_billing_id and status<>'CANCELLED') then raise exception 'Cobranca indisponivel' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_billing_id::text||'MEASUREMENT_PDF',0));
  select id into document_id from public.billing_documents where billing_id=p_billing_id and document_type='MEASUREMENT_PDF' and is_current and sha256=p_sha256;
  if document_id is not null then return document_id; end if;
  select coalesce(max(version),0)+1 into next_version from public.billing_documents where billing_id=p_billing_id and document_type='MEASUREMENT_PDF';
  update public.billing_documents set is_current=false where billing_id=p_billing_id and document_type='MEASUREMENT_PDF' and is_current;
  insert into public.billing_documents(billing_id,version,storage_path,sha256,size_bytes,template_version,created_by)
  values(p_billing_id,next_version,p_storage_path,p_sha256,p_size_bytes,p_template_version,p_created_by) returning id into document_id;
  update public.billings set measurement_pdf_path=p_storage_path where id=p_billing_id;
  return document_id;
end; $$;
revoke all on function public.register_billing_document(uuid,text,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.register_billing_document(uuid,text,text,bigint,text,uuid) to service_role;

commit;
