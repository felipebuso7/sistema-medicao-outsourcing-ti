begin;

create table public.platform_control (
  singleton boolean primary key default true check (singleton),
  suspended boolean not null default false,
  suspended_at timestamptz,
  suspended_by uuid references public.profiles(id) on delete restrict,
  suspension_reason text,
  updated_at timestamptz not null default now()
);
insert into public.platform_control(singleton) values(true) on conflict do nothing;
alter table public.platform_control enable row level security;
revoke all on public.platform_control from anon, authenticated;
create policy platform_control_read on public.platform_control for select to authenticated using (true);

do $$
declare owner_id uuid;
begin
  select id into owner_id from auth.users where lower(email) = 'felipebuso7@hotmail.com';
  if owner_id is null then raise exception 'A conta OWNER felipebuso7@hotmail.com não foi localizada'; end if;
  insert into public.user_roles(user_id,role,granted_by)
  values (owner_id,'OWNER'::public.app_role,owner_id), (owner_id,'ADMIN'::public.app_role,owner_id)
  on conflict do nothing;
end;
$$;

create function public.protect_owner_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and new.role='OWNER' then raise exception 'O perfil OWNER é reservado e não pode ser criado pela aplicação' using errcode='42501'; end if;
 if tg_op in ('UPDATE','DELETE') and old.role='OWNER' then raise exception 'O perfil OWNER é imutável' using errcode='42501'; end if;
 return coalesce(new,old);
end;$$;
create trigger protect_owner_role before insert or update or delete on public.user_roles for each row execute function public.protect_owner_role();

create function public.protect_owner_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists (select 1 from public.user_roles where user_id=old.id and role='OWNER'::public.app_role) then
   if tg_op='DELETE' or new.active is distinct from old.active then
     raise exception 'A conta OWNER não pode ser bloqueada ou excluída' using errcode='42501';
   end if;
 end if;
 return coalesce(new,old);
end;$$;
create trigger protect_owner_profile before update or delete on public.profiles for each row execute function public.protect_owner_profile();

create function public.is_platform_suspended() returns boolean language sql stable security definer set search_path='' as $$ select suspended from public.platform_control where singleton $$;
grant execute on function public.is_platform_suspended() to anon,authenticated;

create function public.set_platform_suspension(p_suspended boolean,p_reason text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=auth.uid() and ur.role='OWNER'::public.app_role and p.active) then raise exception 'Apenas o OWNER pode suspender a plataforma' using errcode='42501'; end if;
 update public.platform_control set suspended=p_suspended,suspended_at=case when p_suspended then now() else null end,suspended_by=case when p_suspended then auth.uid() else null end,suspension_reason=case when p_suspended then nullif(trim(p_reason),'') else null end,updated_at=now() where singleton;
end;$$;
grant execute on function public.set_platform_suspension(boolean,text) to authenticated;

commit;
