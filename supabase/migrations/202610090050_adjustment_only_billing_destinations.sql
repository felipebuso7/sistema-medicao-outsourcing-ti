begin;

-- An adjustment is a financial correction. It may need to be charged to a
-- historical project that no longer receives recurring asset billing.
-- Regular billing remains restricted by the preview engine to active,
-- billing-enabled companies and units.
create or replace function public.update_pending_adjustment_destination(
  p_adjustment_id uuid,
  p_billing_period_id uuid,
  p_company_id uuid,
  p_billing_unit_id uuid,
  p_type public.adjustment_type,
  p_reason text,
  p_description text,
  p_amount numeric
)
returns void language plpgsql security definer set search_path='' as $$
declare current_row public.billing_adjustments%rowtype;
declare target_period public.billing_periods%rowtype;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
  select * into current_row from public.billing_adjustments where id=p_adjustment_id for update;
  if not found then raise exception 'Ajuste não encontrado' using errcode='P0002'; end if;
  if current_row.status not in ('DRAFT','APPROVED') then raise exception 'Somente ajuste pendente pode ser alterado' using errcode='22023'; end if;
  if exists(select 1 from public.billing_applied_adjustments where adjustment_id=p_adjustment_id) then raise exception 'Este ajuste já integra um BM e não pode ser alterado' using errcode='22023'; end if;
  if p_type not in ('DEBIT','CREDIT') or char_length(trim(p_reason))<2 or char_length(trim(p_reason))>160 or char_length(trim(p_description))>2000 or p_amount<=0 then raise exception 'Dados do ajuste inválidos' using errcode='22023'; end if;
  if not exists(select 1 from public.billing_units where id=p_billing_unit_id and company_id=p_company_id) then raise exception 'Destino financeiro inválido' using errcode='22023'; end if;
  select * into target_period from public.billing_periods where id=p_billing_period_id;
  if not found or target_period.status in ('CLOSED','SENT') then raise exception 'Período de faturamento indisponível' using errcode='22023'; end if;
  if target_period.company_id is not null and target_period.company_id<>p_company_id then raise exception 'Período não pertence à empresa de destino' using errcode='22023'; end if;
  update public.billing_adjustments set billing_period_id=p_billing_period_id,company_id=p_company_id,billing_unit_id=p_billing_unit_id,type=p_type,reason=trim(p_reason),description=trim(p_description),amount=p_amount where id=p_adjustment_id;
end; $$;

create or replace function public.generate_billing_transaction(p_period_id uuid,p_company_id uuid,p_billing_unit_id uuid,p_created_by uuid,p_idempotency_key uuid,p_calculation_hash text,p_items jsonb,p_recipients jsonb,p_group_adjustments jsonb)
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
 select * into company_row from public.companies where id=p_company_id;
 select * into unit_row from public.billing_units where id=p_billing_unit_id and company_id=p_company_id;
 if company_row.id is null or unit_row.id is null then raise exception 'Empresa ou unidade não encontrada' using errcode='22023'; end if;
 if jsonb_typeof(p_items)<>'array' then raise exception 'Itens inválidos' using errcode='22023'; end if;
 if jsonb_array_length(p_items)=0 and (jsonb_typeof(coalesce(p_group_adjustments,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_group_adjustments,'[]'::jsonb))=0) then raise exception 'Itens ou ajustes obrigatórios' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_period_id::text||p_company_id::text||p_billing_unit_id::text,0));
 if exists(select 1 from public.billings b where b.billing_period_id=p_period_id and b.company_id=p_company_id and b.billing_unit_id=p_billing_unit_id and b.is_active_version and b.status<>'CANCELLED') then raise exception 'Cobrança ativa já existe' using errcode='23505'; end if;
 select b.id,b.version+1 into prior_billing_id,new_version from public.billings b where b.billing_period_id=p_period_id and b.company_id=p_company_id and b.billing_unit_id=p_billing_unit_id order by b.version desc limit 1;
 new_version:=coalesce(new_version,1);
 for item in select value from jsonb_array_elements(p_items) loop base_total:=base_total+(item->>'proportionalAmount')::numeric/100; debit_total:=debit_total+(item->>'debitsAmount')::numeric/100; credit_total:=credit_total+(item->>'creditsAmount')::numeric/100; discount_total:=discount_total+(item->>'discountAmount')::numeric/100; final_total:=final_total+(item->>'finalAmount')::numeric/100; end loop;
 for adj in select value from jsonb_array_elements(coalesce(p_group_adjustments,'[]'::jsonb)) loop
  if adj->>'type'='CREDIT' then credit_total:=credit_total+least((adj->>'total')::numeric/100,final_total);final_total:=greatest(0,final_total-(adj->>'total')::numeric/100);
  elsif adj->>'type'='DISCOUNT' then discount_total:=discount_total+least((adj->>'total')::numeric/100,final_total);final_total:=greatest(0,final_total-(adj->>'total')::numeric/100);
  else debit_total:=debit_total+(adj->>'total')::numeric/100;final_total:=final_total+(adj->>'total')::numeric/100; end if;
 end loop;
 final_total:=round(final_total,2);
 insert into public.billing_number_counters(reference_year,reference_month,last_value) values(period_row.reference_year,period_row.reference_month,1) on conflict(reference_year,reference_month) do update set last_value=public.billing_number_counters.last_value+1 returning last_value into counter;
 new_number:=format('BM-%s-%s-%s',period_row.reference_year,lpad(period_row.reference_month::text,2,'0'),lpad(counter::text,4,'0'));
 insert into public.billings(billing_number,billing_period_id,company_id,billing_unit_id,version,supersedes_billing_id,status,base_amount,debits_amount,credits_amount,discount_amount,final_amount,calculation_hash,calculation_version,generation_idempotency_key,created_by) values(new_number,p_period_id,p_company_id,p_billing_unit_id,new_version,prior_billing_id,'CALCULATED',base_total,debit_total,credit_total,discount_total,final_total,p_calculation_hash,'billing-engine-v1',p_idempotency_key,p_created_by) returning id into new_billing_id;
 for item in select value from jsonb_array_elements(p_items) loop
  insert into public.billing_items(billing_id,asset_id,pricing_rule_id,source_asset_external_id_snapshot,hostname_snapshot,serial_snapshot,employee_snapshot,asset_type_snapshot,manufacturer_snapshot,model_snapshot,patrimony_snapshot,company_snapshot,billing_unit_snapshot,delivery_date_snapshot,monthly_price_snapshot,billable_start_date,billable_end_date,billable_days,period_days,base_amount,proportional_amount,adjustment_amount,final_amount,rounding_delta,calculation_version,calculation_details) values(new_billing_id,(item->>'assetId')::uuid,(item->>'pricingRuleId')::uuid,item->>'externalAssetId',item->>'hostname',item->>'serial',item->>'employee',item->>'assetType',item->>'manufacturer',item->>'model',item->>'patrimony',company_row.name,unit_row.name,(item->>'deliveryDate')::date,(item->>'monthlyPrice')::numeric/100,(item->>'billableStartDate')::date,(item->>'billableEndDate')::date,(item->>'billableDays')::int,(item->>'periodDays')::int,(item->>'monthlyPrice')::numeric/100,(item->>'proportionalAmount')::numeric/100,(item->>'adjustmentAmount')::numeric/100,(item->>'finalAmount')::numeric/100,coalesce((item->>'roundingDelta')::numeric,0),'billing-engine-v1',item->'calculationDetails) returning id into new_item_id;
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
revoke all on function public.update_pending_adjustment_destination(uuid,uuid,uuid,uuid,public.adjustment_type,text,text,numeric) from public;
grant execute on function public.update_pending_adjustment_destination(uuid,uuid,uuid,uuid,public.adjustment_type,text,text,numeric) to authenticated;

commit;
