-- Keep the application profile, role assignment and audit record in one
-- database transaction. Authentication updates are performed by Supabase Auth
-- immediately before this RPC and failures are surfaced to the operator.
create or replace function public.update_platform_user_profile_and_role(
  p_user_id uuid,
  p_full_name text,
  p_role public.app_role,
  p_actor_id uuid,
  p_email text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.user_roles
    where user_id = p_user_id
      and role = 'OWNER'::public.app_role
  ) then
    raise exception 'A conta OWNER é protegida e não pode ser alterada.' using errcode = '42501';
  end if;

  update public.profiles
  set full_name = p_full_name
  where id = p_user_id;

  if not found then
    raise exception 'Perfil não encontrado.' using errcode = 'P0002';
  end if;

  delete from public.user_roles where user_id = p_user_id;
  insert into public.user_roles(user_id, role, granted_by)
  values (p_user_id, p_role, p_actor_id);

  insert into public.audit_logs(user_id, action, entity_type, entity_id, metadata)
  values (
    p_actor_id,
    'USER_UPDATED',
    'profiles',
    p_user_id,
    jsonb_build_object('email', lower(trim(p_email)), 'role', p_role)
  );
end;
$$;

revoke all on function public.update_platform_user_profile_and_role(uuid, text, public.app_role, uuid, text) from public;
grant execute on function public.update_platform_user_profile_and_role(uuid, text, public.app_role, uuid, text) to service_role;
