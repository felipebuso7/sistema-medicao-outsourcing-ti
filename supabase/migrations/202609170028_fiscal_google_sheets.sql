create table public.fiscal_google_sheets(
 id uuid primary key default gen_random_uuid(),
 fiscal_batch_id uuid not null unique references public.fiscal_batches(id) on delete restrict,
 spreadsheet_id text not null unique,
 spreadsheet_url text not null,
 title text not null,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
alter table public.fiscal_google_sheets enable row level security;
create policy fiscal_google_sheets_select on public.fiscal_google_sheets for select to authenticated using(public.has_any_role(array['ADMIN','FISCAL','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.fiscal_google_sheets from authenticated;
