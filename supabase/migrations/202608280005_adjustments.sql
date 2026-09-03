begin;

create type public.billing_period_status as enum ('OPEN','CALCULATED','UNDER_REVIEW','SENT','CLOSED','CANCELLED');
create type public.adjustment_type as enum ('DEBIT','CREDIT','REPLACEMENT','DISCOUNT','PROPORTIONAL_OVERRIDE','LOSS','DAMAGE','OTHER');
create type public.adjustment_scope as enum ('ASSET','BILLING_UNIT','BILLING');
create type public.adjustment_status as enum ('DRAFT','APPROVED','CONSUMED','CANCELLED');

create table public.billing_periods (
  id uuid primary key default gen_random_uuid(), reference_year integer not null check (reference_year between 2000 and 2200),
  reference_month integer not null check (reference_month between 1 and 12), start_date date not null, end_date date not null,
  status public.billing_period_status not null default 'OPEN', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(reference_year, reference_month),
  check (start_date = make_date(reference_year, reference_month, 1)),
  check (end_date = (make_date(reference_year, reference_month, 1) + interval '1 month - 1 day')::date)
);

create table public.billing_adjustments (
  id uuid primary key default gen_random_uuid(), billing_period_id uuid not null references public.billing_periods(id) on delete restrict,
  company_id uuid references public.companies(id) on delete restrict, billing_unit_id uuid, asset_id uuid references public.assets(id) on delete restrict,
  scope public.adjustment_scope not null, type public.adjustment_type not null, reason text not null check (char_length(trim(reason)) between 2 and 160),
  description text not null check (char_length(trim(description)) between 2 and 2000), amount numeric(14,2) not null check (amount > 0),
  quantity integer not null default 1 check (quantity between 1 and 100000), status public.adjustment_status not null default 'DRAFT',
  created_by uuid not null references public.profiles(id) on delete restrict, approved_by uuid references public.profiles(id) on delete restrict,
  approved_at timestamptz, cancelled_by uuid references public.profiles(id) on delete restrict, cancelled_at timestamptz, cancellation_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (billing_unit_id, company_id) references public.billing_units(id, company_id) on delete restrict,
  check ((scope='ASSET' and asset_id is not null) or (scope in ('BILLING_UNIT','BILLING') and billing_unit_id is not null and asset_id is null)),
  check (type not in ('REPLACEMENT','PROPORTIONAL_OVERRIDE') or scope='ASSET'),
  check ((status in ('APPROVED','CONSUMED') and approved_by is not null and approved_at is not null) or status in ('DRAFT','CANCELLED')),
  check ((status='CANCELLED' and cancelled_by is not null and cancelled_at is not null and cancellation_reason is not null) or status<>'CANCELLED')
);
create index billing_adjustments_period_idx on public.billing_adjustments(billing_period_id,status);
create index billing_adjustments_asset_idx on public.billing_adjustments(asset_id) where asset_id is not null;
create index billing_adjustments_unit_idx on public.billing_adjustments(billing_unit_id) where billing_unit_id is not null;
create trigger billing_periods_updated before update on public.billing_periods for each row execute function public.set_updated_at();
create trigger billing_adjustments_updated before update on public.billing_adjustments for each row execute function public.set_updated_at();
create trigger billing_adjustments_audit after insert or update on public.billing_adjustments for each row execute function public.audit_commercial_change();

create function public.transition_adjustment(p_adjustment_id uuid, p_target public.adjustment_status, p_reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare current_row public.billing_adjustments%rowtype;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
  select * into current_row from public.billing_adjustments where id=p_adjustment_id for update;
  if not found then raise exception 'Ajuste não encontrado' using errcode='22023'; end if;
  if p_target='APPROVED' and current_row.status='DRAFT' then
    update public.billing_adjustments set status='APPROVED',approved_by=auth.uid(),approved_at=now() where id=p_adjustment_id;
  elsif p_target='CANCELLED' and current_row.status in ('DRAFT','APPROVED') and char_length(trim(coalesce(p_reason,'')))>=3 then
    update public.billing_adjustments set status='CANCELLED',cancelled_by=auth.uid(),cancelled_at=now(),cancellation_reason=trim(p_reason) where id=p_adjustment_id;
  else raise exception 'Transição de ajuste inválida' using errcode='22023';
  end if;
end; $$;
revoke all on function public.transition_adjustment(uuid,public.adjustment_status,text) from public;
grant execute on function public.transition_adjustment(uuid,public.adjustment_status,text) to authenticated;

alter table public.billing_periods enable row level security; alter table public.billing_adjustments enable row level security;
create policy periods_select on public.billing_periods for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy periods_manage on public.billing_periods for all to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) with check (public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
create policy adjustments_select on public.billing_adjustments for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy adjustments_insert on public.billing_adjustments for insert to authenticated with check (created_by=auth.uid() and status='DRAFT' and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
revoke update,delete on public.billing_adjustments from authenticated; revoke delete on public.billing_periods from authenticated;
commit;
