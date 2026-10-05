begin;

-- Preserve every legacy (global) period as company_id = null. New periods can
-- be scoped to one company and carry arbitrary, contiguous date windows.
alter table public.billing_periods add column if not exists company_id uuid references public.companies(id) on delete restrict;

alter table public.billing_periods drop constraint if exists billing_periods_reference_year_reference_month_key;
alter table public.billing_periods drop constraint if exists billing_periods_start_date_check;
alter table public.billing_periods drop constraint if exists billing_periods_end_date_check;

alter table public.billing_periods add constraint billing_periods_valid_date_range check (start_date <= end_date);
create unique index if not exists billing_periods_legacy_reference_unique_idx
  on public.billing_periods(reference_year, reference_month) where company_id is null;
create unique index if not exists billing_periods_company_date_range_unique_idx
  on public.billing_periods(company_id, start_date, end_date) where company_id is not null;
create index if not exists billing_periods_company_status_idx
  on public.billing_periods(company_id, status, end_date desc) where company_id is not null;

-- Existing code continues to address only company_id is null until the new
-- company closing flow is explicitly enabled. This migration changes no row,
-- billing, adjustment, fiscal batch, document or audit record.

commit;
