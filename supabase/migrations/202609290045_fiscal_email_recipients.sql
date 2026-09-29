create table public.fiscal_email_settings (
  singleton boolean primary key default true check (singleton),
  to_addresses text[] not null default '{}',
  cc_addresses text[] not null default '{}',
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.fiscal_email_settings(singleton) values(true) on conflict(singleton) do nothing;

alter table public.fiscal_email_settings enable row level security;
create policy fiscal_email_settings_select on public.fiscal_email_settings for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
revoke insert, update, delete on public.fiscal_email_settings from authenticated;
