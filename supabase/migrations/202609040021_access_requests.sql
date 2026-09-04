begin;

create type public.access_request_status as enum ('PENDING', 'APPROVED', 'REJECTED');

create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(trim(full_name)) between 2 and 160),
  email text not null check (char_length(trim(email)) between 5 and 320),
  requested_role public.app_role not null default 'TI_VIEWER',
  status public.access_request_status not null default 'PENDING',
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text,
  check ((status = 'PENDING' and reviewed_at is null and reviewed_by is null) or status <> 'PENDING')
);

create unique index access_requests_one_pending_email_idx
  on public.access_requests (lower(email))
  where status = 'PENDING';
create index access_requests_status_requested_idx on public.access_requests(status, requested_at desc);

alter table public.access_requests enable row level security;

create policy access_requests_admin_read
on public.access_requests for select to authenticated
using (public.has_role('ADMIN'));

create policy access_requests_admin_update
on public.access_requests for update to authenticated
using (public.has_role('ADMIN'))
with check (public.has_role('ADMIN'));

revoke all on public.access_requests from anon;
grant select, update on public.access_requests to authenticated;

comment on table public.access_requests is 'Solicitações públicas persistidas pelo backend; acesso e decisão exclusivos de administradores.';

commit;
