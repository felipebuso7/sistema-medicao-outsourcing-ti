begin;
create table public.email_templates (
 key text primary key check(key='BM'),
 subject text not null check(length(subject) between 5 and 240 and subject !~ E'[\r\n]'),
 body text not null check(length(body) between 20 and 10000),
 version integer not null check(version>0),
 updated_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now()
);
alter table public.email_templates enable row level security;
create policy email_templates_read on public.email_templates for select to authenticated
using(public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
revoke insert,update,delete on public.email_templates from authenticated;

create function public.save_bm_email_template(p_subject text,p_body text,p_expected_version integer)
returns integer language plpgsql security definer set search_path='' as $$
declare prior public.email_templates%rowtype; next_version integer;
begin
 if not public.has_role('ADMIN') then raise exception 'Acesso negado' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('email_template:BM',0));
 select * into prior from public.email_templates where key='BM' for update;
 if coalesce(prior.version,0) is distinct from p_expected_version
 then raise exception 'Template alterado por outro administrador' using errcode='40001'; end if;
 next_version:=coalesce(prior.version,0)+1;
 insert into public.email_templates(key,subject,body,version,updated_by)
 values('BM',p_subject,p_body,next_version,auth.uid())
 on conflict(key) do update set subject=excluded.subject,body=excluded.body,version=excluded.version,updated_by=excluded.updated_by,updated_at=now();
 insert into public.audit_logs(user_id,action,entity_type,before_data,after_data)
 values(auth.uid(),'EMAIL_TEMPLATE_UPDATED','email_templates',to_jsonb(prior),jsonb_build_object('key','BM','version',next_version,'subject',p_subject,'body',p_body));
 return next_version;
end; $$;
revoke all on function public.save_bm_email_template(text,text,integer) from public,anon;
grant execute on function public.save_bm_email_template(text,text,integer) to authenticated;
commit;
