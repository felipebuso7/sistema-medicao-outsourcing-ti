begin;

create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum (
  'ADMIN', 'TI_BILLING', 'TI_VIEWER', 'FISCAL', 'AUDITOR'
);

create type public.idempotency_status as enum (
  'PROCESSING', 'SUCCEEDED', 'FAILED'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 160),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(action) between 2 and 100),
  entity_type text not null check (char_length(entity_type) between 2 and 100),
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);

create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id, created_at desc);
create index audit_logs_user_idx on public.audit_logs(user_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs(created_at desc);

create table public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope ~ '^[a-z][a-z0-9_.-]{2,79}$'),
  key text not null check (char_length(key) between 8 and 200),
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  status public.idempotency_status not null default 'PROCESSING',
  resource_type text,
  resource_id uuid,
  response_code integer check (response_code between 100 and 599),
  response_body_redacted jsonb,
  locked_until timestamptz,
  expires_at timestamptz not null,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (scope, key),
  check (expires_at > created_at)
);

create index idempotency_keys_expiry_idx on public.idempotency_keys(expires_at);
create index idempotency_keys_requester_idx on public.idempotency_keys(requested_by, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger idempotency_keys_set_updated_at
before update on public.idempotency_keys
for each row execute function public.set_updated_at();

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'Usuário')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create function public.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = (select auth.uid())
      and ur.role = required_role
      and p.active
  );
$$;

create function public.has_any_role(required_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = (select auth.uid())
      and ur.role = any(required_roles)
      and p.active
  );
$$;

revoke all on function public.has_role(public.app_role) from public;
revoke all on function public.has_any_role(public.app_role[]) from public;
grant execute on function public.has_role(public.app_role) to authenticated;
grant execute on function public.has_any_role(public.app_role[]) to authenticated;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.audit_logs enable row level security;
alter table public.idempotency_keys enable row level security;

create policy profiles_select_self_or_governance
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or public.has_any_role(array['ADMIN', 'AUDITOR']::public.app_role[])
);

create policy profiles_update_admin
on public.profiles for update to authenticated
using (public.has_role('ADMIN'))
with check (public.has_role('ADMIN'));

create policy user_roles_select_self_or_governance
on public.user_roles for select to authenticated
using (
  user_id = (select auth.uid())
  or public.has_any_role(array['ADMIN', 'AUDITOR']::public.app_role[])
);

create policy user_roles_manage_admin
on public.user_roles for all to authenticated
using (public.has_role('ADMIN'))
with check (public.has_role('ADMIN'));

create policy audit_logs_select_auditors
on public.audit_logs for select to authenticated
using (public.has_any_role(array['ADMIN', 'AUDITOR']::public.app_role[]));

create policy audit_logs_insert_authorized
on public.audit_logs for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.has_any_role(array['ADMIN', 'TI_BILLING', 'FISCAL']::public.app_role[])
);

create policy idempotency_keys_select_own_or_admin
on public.idempotency_keys for select to authenticated
using (requested_by = (select auth.uid()) or public.has_role('ADMIN'));

create policy idempotency_keys_insert_own
on public.idempotency_keys for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and public.has_any_role(array['ADMIN', 'TI_BILLING', 'FISCAL']::public.app_role[])
);

create policy idempotency_keys_update_own_processing
on public.idempotency_keys for update to authenticated
using (requested_by = (select auth.uid()) or public.has_role('ADMIN'))
with check (requested_by = (select auth.uid()) or public.has_role('ADMIN'));

revoke update, delete on public.audit_logs from authenticated;
revoke delete on public.idempotency_keys from authenticated;

comment on table public.audit_logs is 'Trilha append-only. PII e segredos devem ser redigidos antes da inserção.';
comment on table public.idempotency_keys is 'Coordena operações críticas e impede repetição com payload divergente.';
comment on function public.has_role(public.app_role) is 'Checagem de papel usada por RLS; search_path fixo evita object shadowing.';

commit;
