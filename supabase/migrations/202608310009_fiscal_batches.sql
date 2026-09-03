begin;

create type public.fiscal_batch_status as enum ('DRAFT','READY','SENT','CANCELLED');

create table public.fiscal_batches (
  id uuid primary key default gen_random_uuid(),
  batch_number text not null unique,
  billing_period_id uuid not null references public.billing_periods(id) on delete restrict,
  status public.fiscal_batch_status not null default 'DRAFT',
  billing_count integer not null check(billing_count>0),
  asset_count integer not null check(asset_count>0),
  base_amount numeric(14,2) not null check(base_amount>=0),
  debits_amount numeric(14,2) not null check(debits_amount>=0),
  credits_amount numeric(14,2) not null check(credits_amount>=0),
  discount_amount numeric(14,2) not null check(discount_amount>=0),
  final_amount numeric(14,2) not null check(final_amount>=0),
  snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),
  idempotency_key uuid not null unique,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  sent_by uuid references public.profiles(id) on delete restrict,
  sent_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete restrict,
  cancelled_at timestamptz,
  cancellation_reason text,
  check((status='SENT' and sent_by is not null and sent_at is not null) or status<>'SENT'),
  check((status='CANCELLED' and cancelled_by is not null and cancelled_at is not null and cancellation_reason is not null) or status<>'CANCELLED')
);
create unique index fiscal_batches_active_period_idx on public.fiscal_batches(billing_period_id) where status<>'CANCELLED';

create table public.fiscal_batch_items (
  id uuid primary key default gen_random_uuid(),
  fiscal_batch_id uuid not null references public.fiscal_batches(id) on delete restrict,
  billing_id uuid not null references public.billings(id) on delete restrict,
  billing_number_snapshot text not null,
  company_snapshot text not null,
  billing_unit_snapshot text not null,
  asset_count_snapshot integer not null check(asset_count_snapshot>0),
  base_amount_snapshot numeric(14,2) not null,
  debits_amount_snapshot numeric(14,2) not null,
  credits_amount_snapshot numeric(14,2) not null,
  discount_amount_snapshot numeric(14,2) not null,
  final_amount_snapshot numeric(14,2) not null,
  calculation_hash_snapshot text not null,
  created_at timestamptz not null default now(),
  unique(fiscal_batch_id,billing_id)
);
create index fiscal_batch_items_billing_idx on public.fiscal_batch_items(billing_id);

create function public.create_fiscal_batch(p_period_id uuid,p_actor_id uuid,p_idempotency_key uuid,p_snapshot_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare batch_id uuid;period_row public.billing_periods%rowtype;billing_total integer;asset_total integer;base_total numeric(14,2);debits_total numeric(14,2);credits_total numeric(14,2);discount_total numeric(14,2);final_total numeric(14,2);next_number text;
begin
 if current_user not in ('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501';end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in ('ADMIN','FISCAL') and p.active) then raise exception 'Autor sem permissao' using errcode='42501';end if;
 select id into batch_id from public.fiscal_batches where idempotency_key=p_idempotency_key;if batch_id is not null then return batch_id;end if;
 select * into period_row from public.billing_periods where id=p_period_id for update;if not found then raise exception 'Competencia inexistente' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('fiscal:'||p_period_id::text,0));
 if exists(select 1 from public.fiscal_batches where billing_period_id=p_period_id and status<>'CANCELLED') then raise exception 'Lote fiscal ativo ja existe' using errcode='23505';end if;
 select count(*),coalesce(sum((select count(*) from public.billing_items bi where bi.billing_id=b.id)),0),coalesce(sum(b.base_amount),0),coalesce(sum(b.debits_amount),0),coalesce(sum(b.credits_amount),0),coalesce(sum(b.discount_amount),0),coalesce(sum(b.final_amount),0)
 into billing_total,asset_total,base_total,debits_total,credits_total,discount_total,final_total from public.billings b where b.billing_period_id=p_period_id and b.status='APPROVED';
 if billing_total=0 then raise exception 'Nenhuma cobranca aprovada' using errcode='22023';end if;
 next_number:=format('LF-%s-%s-%s',period_row.reference_year,lpad(period_row.reference_month::text,2,'0'),lpad((select (count(*)+1)::text from public.fiscal_batches where billing_period_id=p_period_id),3,'0'));
 insert into public.fiscal_batches(batch_number,billing_period_id,billing_count,asset_count,base_amount,debits_amount,credits_amount,discount_amount,final_amount,snapshot_hash,idempotency_key,created_by)
 values(next_number,p_period_id,billing_total,asset_total,base_total,debits_total,credits_total,discount_total,final_total,p_snapshot_hash,p_idempotency_key,p_actor_id) returning id into batch_id;
 insert into public.fiscal_batch_items(fiscal_batch_id,billing_id,billing_number_snapshot,company_snapshot,billing_unit_snapshot,asset_count_snapshot,base_amount_snapshot,debits_amount_snapshot,credits_amount_snapshot,discount_amount_snapshot,final_amount_snapshot,calculation_hash_snapshot)
 select batch_id,b.id,b.billing_number,c.name,u.name,(select count(*) from public.billing_items bi where bi.billing_id=b.id),b.base_amount,b.debits_amount,b.credits_amount,b.discount_amount,b.final_amount,b.calculation_hash from public.billings b join public.companies c on c.id=b.company_id join public.billing_units u on u.id=b.billing_unit_id where b.billing_period_id=p_period_id and b.status='APPROVED' order by c.name,u.name,b.billing_number;
 return batch_id;
end;$$;
revoke all on function public.create_fiscal_batch(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.create_fiscal_batch(uuid,uuid,uuid,text) to service_role;

alter table public.fiscal_batches enable row level security;alter table public.fiscal_batch_items enable row level security;
create policy fiscal_batches_select on public.fiscal_batches for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
create policy fiscal_batch_items_select on public.fiscal_batch_items for select to authenticated using(exists(select 1 from public.fiscal_batches f where f.id=fiscal_batch_id));
revoke insert,update,delete on public.fiscal_batches,public.fiscal_batch_items from authenticated;

commit;
