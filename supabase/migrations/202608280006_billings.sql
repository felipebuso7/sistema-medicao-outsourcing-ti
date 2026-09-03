begin;

create type public.billing_status as enum ('DRAFT','CALCULATED','READY','SENT','CONTESTED','APPROVED','INVOICED','CANCELLED');
create type public.billing_recipient_type as enum ('TO','CC','BCC');

create table public.billing_number_counters (
  reference_year integer not null, reference_month integer not null check(reference_month between 1 and 12), last_value integer not null default 0,
  primary key(reference_year,reference_month)
);

create table public.billings (
  id uuid primary key default gen_random_uuid(), billing_number text not null unique,
  billing_period_id uuid not null references public.billing_periods(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  billing_unit_id uuid not null, version integer not null default 1 check(version>0), is_active_version boolean not null default true,
  status public.billing_status not null default 'CALCULATED', base_amount numeric(14,2) not null check(base_amount>=0),
  debits_amount numeric(14,2) not null default 0 check(debits_amount>=0), credits_amount numeric(14,2) not null default 0 check(credits_amount>=0),
  discount_amount numeric(14,2) not null default 0 check(discount_amount>=0), final_amount numeric(14,2) not null check(final_amount>=0),
  calculation_hash text not null check(calculation_hash~'^[a-f0-9]{64}$'), calculation_version text not null,
  generation_idempotency_key uuid not null unique, supersedes_billing_id uuid references public.billings(id) on delete restrict,
  measurement_pdf_path text, sent_at timestamptz, sent_by uuid references public.profiles(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict, cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id) on delete restrict, cancellation_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(billing_unit_id,company_id) references public.billing_units(id,company_id) on delete restrict,
  check(final_amount=round(base_amount+debits_amount-credits_amount-discount_amount,2)),
  check((status='CANCELLED' and cancelled_at is not null and cancelled_by is not null and cancellation_reason is not null) or status<>'CANCELLED')
);
create unique index billings_one_active_scope_idx on public.billings(billing_period_id,company_id,billing_unit_id) where is_active_version and status<>'CANCELLED';
create index billings_period_status_idx on public.billings(billing_period_id,status);

create table public.billing_items (
 id uuid primary key default gen_random_uuid(), billing_id uuid not null references public.billings(id) on delete restrict,
 asset_id uuid references public.assets(id) on delete set null, pricing_rule_id uuid references public.pricing_rules(id) on delete restrict,
 source_asset_external_id_snapshot text, hostname_snapshot text, serial_snapshot text, employee_snapshot text,
 asset_type_snapshot text not null, manufacturer_snapshot text, model_snapshot text, patrimony_snapshot text,
 company_snapshot text not null, billing_unit_snapshot text not null, delivery_date_snapshot date not null,
 monthly_price_snapshot numeric(14,2) not null, billable_start_date date not null, billable_end_date date not null,
 billable_days integer not null check(billable_days>0), period_days integer not null check(period_days between 28 and 31),
 base_amount numeric(14,2) not null, proportional_amount numeric(14,2) not null,
 adjustment_amount numeric(14,2) not null default 0, final_amount numeric(14,2) not null check(final_amount>=0),
 rounding_delta numeric(14,6) not null default 0, calculation_version text not null, calculation_details jsonb not null,
 created_at timestamptz not null default now(), unique(billing_id,asset_id), check(billable_days<=period_days)
);
create index billing_items_billing_idx on public.billing_items(billing_id);
create index billing_items_asset_idx on public.billing_items(asset_id) where asset_id is not null;

create table public.billing_applied_adjustments (
 id uuid primary key default gen_random_uuid(), billing_id uuid not null references public.billings(id) on delete restrict,
 billing_item_id uuid references public.billing_items(id) on delete restrict, adjustment_id uuid not null references public.billing_adjustments(id) on delete restrict,
 type_snapshot public.adjustment_type not null, reason_snapshot text not null, description_snapshot text not null,
 amount_snapshot numeric(14,2) not null, quantity_snapshot integer not null, total_snapshot numeric(14,2) not null,
 created_at timestamptz not null default now(), released_at timestamptz
);
create unique index billing_adjustment_active_consumption_idx on public.billing_applied_adjustments(adjustment_id) where released_at is null;

create table public.billing_recipients (
 id uuid primary key default gen_random_uuid(), billing_id uuid not null references public.billings(id) on delete restrict,
 source_contact_id uuid references public.billing_contacts(id) on delete set null, recipient_type public.billing_recipient_type not null,
 name text not null, email text not null, created_at timestamptz not null default now(), unique(billing_id,email,recipient_type)
);

create table public.billing_status_events (
 id uuid primary key default gen_random_uuid(), billing_id uuid not null references public.billings(id) on delete restrict,
 from_status public.billing_status, to_status public.billing_status not null, reason text, actor_id uuid not null references public.profiles(id) on delete restrict,
 metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
create index billing_status_events_billing_idx on public.billing_status_events(billing_id,created_at);

create trigger billings_updated before update on public.billings for each row execute function public.set_updated_at();
create trigger billings_audit after insert or update on public.billings for each row execute function public.audit_commercial_change();

create function public.generate_billing_transaction(p_period_id uuid,p_company_id uuid,p_billing_unit_id uuid,p_created_by uuid,p_idempotency_key uuid,p_calculation_hash text,p_items jsonb,p_recipients jsonb,p_group_adjustments jsonb)
returns table(billing_id uuid,billing_number text)
language plpgsql security definer set search_path='' as $$
declare period_row public.billing_periods%rowtype; company_row public.companies%rowtype; unit_row public.billing_units%rowtype;
counter integer; new_billing_id uuid; new_number text; item jsonb; new_item_id uuid; adj jsonb; new_version integer:=1; prior_billing_id uuid;
base_total numeric(14,2):=0; debit_total numeric(14,2):=0; credit_total numeric(14,2):=0; discount_total numeric(14,2):=0; final_total numeric(14,2):=0;
begin
 if current_user not in ('service_role','postgres') then raise exception 'Função exclusiva do backend' using errcode='42501'; end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_created_by and ur.role in ('ADMIN','TI_BILLING') and p.active) then raise exception 'Autor sem permissão' using errcode='42501'; end if;
 select * into period_row from public.billing_periods where id=p_period_id and status in ('OPEN','CALCULATED','UNDER_REVIEW') for update;
 if not found then raise exception 'Competência indisponível' using errcode='22023'; end if;
 select * into company_row from public.companies where id=p_company_id and active and billing_enabled;
 select * into unit_row from public.billing_units where id=p_billing_unit_id and company_id=p_company_id and active and billing_enabled;
 if company_row.id is null or unit_row.id is null then raise exception 'Empresa ou unidade não faturável' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_period_id::text||p_company_id::text||p_billing_unit_id::text,0));
 if exists(select 1 from public.billings b where b.billing_period_id=p_period_id and b.company_id=p_company_id and b.billing_unit_id=p_billing_unit_id and b.is_active_version and b.status<>'CANCELLED') then raise exception 'Cobrança ativa já existe' using errcode='23505'; end if;
 select b.id,b.version+1 into prior_billing_id,new_version from public.billings b where b.billing_period_id=p_period_id and b.company_id=p_company_id and b.billing_unit_id=p_billing_unit_id order by b.version desc limit 1;
 new_version:=coalesce(new_version,1);
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Itens obrigatórios' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_items) loop base_total:=base_total+(item->>'proportionalAmount')::numeric/100; debit_total:=debit_total+(item->>'debitsAmount')::numeric/100; credit_total:=credit_total+(item->>'creditsAmount')::numeric/100; discount_total:=discount_total+(item->>'discountAmount')::numeric/100; final_total:=final_total+(item->>'finalAmount')::numeric/100; end loop;
 for adj in select value from jsonb_array_elements(coalesce(p_group_adjustments,'[]'::jsonb)) loop
  if adj->>'type'='CREDIT' then credit_total:=credit_total+least((adj->>'total')::numeric/100,final_total);final_total:=greatest(0,final_total-(adj->>'total')::numeric/100);
  elsif adj->>'type'='DISCOUNT' then discount_total:=discount_total+least((adj->>'total')::numeric/100,final_total);final_total:=greatest(0,final_total-(adj->>'total')::numeric/100);
  else debit_total:=debit_total+(adj->>'total')::numeric/100;final_total:=final_total+(adj->>'total')::numeric/100; end if;
 end loop;
 final_total:=round(final_total,2);
 insert into public.billing_number_counters(reference_year,reference_month,last_value) values(period_row.reference_year,period_row.reference_month,1)
 on conflict(reference_year,reference_month) do update set last_value=public.billing_number_counters.last_value+1 returning last_value into counter;
 new_number:=format('BM-%s-%s-%s',period_row.reference_year,lpad(period_row.reference_month::text,2,'0'),lpad(counter::text,4,'0'));
 insert into public.billings(billing_number,billing_period_id,company_id,billing_unit_id,version,supersedes_billing_id,status,base_amount,debits_amount,credits_amount,discount_amount,final_amount,calculation_hash,calculation_version,generation_idempotency_key,created_by)
 values(new_number,p_period_id,p_company_id,p_billing_unit_id,new_version,prior_billing_id,'CALCULATED',base_total,debit_total,credit_total,discount_total,final_total,p_calculation_hash,'billing-engine-v1',p_idempotency_key,p_created_by) returning id into new_billing_id;
 for item in select value from jsonb_array_elements(p_items) loop
  insert into public.billing_items(billing_id,asset_id,pricing_rule_id,source_asset_external_id_snapshot,hostname_snapshot,serial_snapshot,employee_snapshot,asset_type_snapshot,manufacturer_snapshot,model_snapshot,patrimony_snapshot,company_snapshot,billing_unit_snapshot,delivery_date_snapshot,monthly_price_snapshot,billable_start_date,billable_end_date,billable_days,period_days,base_amount,proportional_amount,adjustment_amount,final_amount,rounding_delta,calculation_version,calculation_details)
  values(new_billing_id,(item->>'assetId')::uuid,(item->>'pricingRuleId')::uuid,item->>'externalAssetId',item->>'hostname',item->>'serial',item->>'employee',item->>'assetType',item->>'manufacturer',item->>'model',item->>'patrimony',company_row.name,unit_row.name,(item->>'deliveryDate')::date,(item->>'monthlyPrice')::numeric/100,(item->>'billableStartDate')::date,(item->>'billableEndDate')::date,(item->>'billableDays')::int,(item->>'periodDays')::int,(item->>'monthlyPrice')::numeric/100,(item->>'proportionalAmount')::numeric/100,(item->>'adjustmentAmount')::numeric/100,(item->>'finalAmount')::numeric/100,coalesce((item->>'roundingDelta')::numeric,0),'billing-engine-v1',item->'calculationDetails') returning id into new_item_id;
  for adj in select value from jsonb_array_elements(coalesce(item->'adjustments','[]'::jsonb)) loop
   update public.billing_adjustments set status='CONSUMED' where id=(adj->>'id')::uuid and status='APPROVED' and billing_period_id=p_period_id;
   if not found then raise exception 'Ajuste de item indisponível' using errcode='22023'; end if;
   insert into public.billing_applied_adjustments(billing_id,billing_item_id,adjustment_id,type_snapshot,reason_snapshot,description_snapshot,amount_snapshot,quantity_snapshot,total_snapshot) values(new_billing_id,new_item_id,(adj->>'id')::uuid,(adj->>'type')::public.adjustment_type,adj->>'reason',adj->>'description',(adj->>'amount')::numeric/100,(adj->>'quantity')::int,(adj->>'total')::numeric/100);
  end loop;
 end loop;
 for adj in select value from jsonb_array_elements(coalesce(p_group_adjustments,'[]'::jsonb)) loop
  update public.billing_adjustments set status='CONSUMED' where id=(adj->>'id')::uuid and status='APPROVED' and billing_period_id=p_period_id and billing_unit_id=p_billing_unit_id;
  if not found then raise exception 'Ajuste geral indisponível' using errcode='22023'; end if;
  insert into public.billing_applied_adjustments(billing_id,adjustment_id,type_snapshot,reason_snapshot,description_snapshot,amount_snapshot,quantity_snapshot,total_snapshot) values(new_billing_id,(adj->>'id')::uuid,(adj->>'type')::public.adjustment_type,adj->>'reason',adj->>'description',(adj->>'amount')::numeric/100,(adj->>'quantity')::int,(adj->>'total')::numeric/100);
 end loop;
 insert into public.billing_recipients(billing_id,source_contact_id,recipient_type,name,email) select new_billing_id,(r->>'sourceContactId')::uuid,(r->>'type')::public.billing_recipient_type,r->>'name',lower(r->>'email') from jsonb_array_elements(coalesce(p_recipients,'[]'::jsonb)) r;
 insert into public.billing_status_events(billing_id,from_status,to_status,actor_id,metadata) values(new_billing_id,'DRAFT','CALCULATED',p_created_by,jsonb_build_object('calculation_hash',p_calculation_hash));
 return query select new_billing_id,new_number;
end; $$;
revoke all on function public.generate_billing_transaction(uuid,uuid,uuid,uuid,uuid,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.generate_billing_transaction(uuid,uuid,uuid,uuid,uuid,text,jsonb,jsonb,jsonb) to service_role;

create function public.transition_billing_status(p_billing_id uuid,p_target public.billing_status,p_reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare b public.billings%rowtype; allowed boolean:=false;
begin
 if (p_target='INVOICED' and not public.has_any_role(array['ADMIN','FISCAL']::public.app_role[])) or (p_target<>'INVOICED' and not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[])) then raise exception 'Acesso negado' using errcode='42501'; end if;
 select * into b from public.billings where id=p_billing_id for update;if not found then raise exception 'Cobrança não encontrada' using errcode='22023';end if;
 allowed:=(b.status='CALCULATED' and p_target='READY') or (b.status='READY' and p_target='SENT') or (b.status='SENT' and p_target in ('APPROVED','CONTESTED')) or (b.status='CONTESTED' and p_target='READY') or (b.status='APPROVED' and p_target='INVOICED');
 if not allowed then raise exception 'Transição inválida' using errcode='22023';end if;
 update public.billings set status=p_target where id=p_billing_id;insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id) values(p_billing_id,b.status,p_target,p_reason,auth.uid());
end; $$;
grant execute on function public.transition_billing_status(uuid,public.billing_status,text) to authenticated;

create function public.cancel_billing(p_billing_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare b public.billings%rowtype;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501';end if;
 if char_length(trim(coalesce(p_reason,'')))<3 then raise exception 'Motivo obrigatório' using errcode='22023';end if;
 select * into b from public.billings where id=p_billing_id for update;if not found or b.status in ('INVOICED','CANCELLED') then raise exception 'Cobrança não cancelável' using errcode='22023';end if;
 if b.status in ('SENT','APPROVED') and not public.has_role('ADMIN') then raise exception 'Cancelamento após envio exige ADMIN' using errcode='42501';end if;
 update public.billings set status='CANCELLED',is_active_version=false,cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason=trim(p_reason) where id=p_billing_id;
 if b.status in ('DRAFT','CALCULATED','READY','CONTESTED') then
  update public.billing_adjustments a set status='APPROVED' from public.billing_applied_adjustments ba where ba.billing_id=p_billing_id and ba.adjustment_id=a.id and ba.released_at is null;
  update public.billing_applied_adjustments set released_at=now() where billing_id=p_billing_id and released_at is null;
 end if;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id) values(p_billing_id,b.status,'CANCELLED',trim(p_reason),auth.uid());
end; $$;
grant execute on function public.cancel_billing(uuid,text) to authenticated;

alter table public.billings enable row level security;alter table public.billing_items enable row level security;alter table public.billing_applied_adjustments enable row level security;alter table public.billing_recipients enable row level security;alter table public.billing_status_events enable row level security;
create policy billings_select on public.billings for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','FISCAL','AUDITOR']::public.app_role[]));
create policy billing_items_select on public.billing_items for select to authenticated using(exists(select 1 from public.billings b where b.id=billing_id));
create policy applied_adjustments_select on public.billing_applied_adjustments for select to authenticated using(exists(select 1 from public.billings b where b.id=billing_id));
create policy billing_recipients_select on public.billing_recipients for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','AUDITOR']::public.app_role[]));
create policy billing_events_select on public.billing_status_events for select to authenticated using(exists(select 1 from public.billings b where b.id=billing_id));
revoke insert,update,delete on public.billings,public.billing_items,public.billing_applied_adjustments,public.billing_recipients,public.billing_status_events from authenticated;
commit;
