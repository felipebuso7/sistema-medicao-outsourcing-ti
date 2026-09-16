begin;

create table public.google_oauth_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null unique check (provider = 'GOOGLE_WORKSPACE'),
  account_email text,
  refresh_token_encrypted text not null,
  scopes text[] not null default '{}',
  connected_by uuid not null references public.profiles(id) on delete restrict,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.billing_google_sheets (
  id uuid primary key default gen_random_uuid(),
  billing_id uuid not null unique references public.billings(id) on delete restrict,
  spreadsheet_id text not null unique,
  spreadsheet_url text not null,
  title text not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.google_oauth_connections enable row level security;
alter table public.billing_google_sheets enable row level security;

create policy billing_google_sheets_select on public.billing_google_sheets for select to authenticated
  using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));

revoke all on public.google_oauth_connections from anon, authenticated;
revoke insert, update, delete on public.billing_google_sheets from authenticated;

create trigger google_oauth_connections_updated before update on public.google_oauth_connections
for each row execute function public.set_updated_at();

commit;
