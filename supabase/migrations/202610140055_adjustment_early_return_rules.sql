begin;

alter table public.billing_adjustments add column if not exists effective_date date;
alter table public.billing_adjustments add constraint billing_adjustments_effective_date_check check ((type = 'EARLY_RETURN' and scope = 'ASSET' and effective_date is not null) or (type <> 'EARLY_RETURN' and effective_date is null));
create index if not exists billing_adjustments_early_return_asset_idx on public.billing_adjustments(asset_id, effective_date) where type = 'EARLY_RETURN' and status in ('APPROVED', 'CONSUMED');

create or replace function public.update_pending_adjustment_destination_v2(p_adjustment_id uuid,p_billing_period_id uuid,p_company_id uuid,p_billing_unit_id uuid,p_type public.adjustment_type,p_reason text,p_description text,p_amount numeric,p_effective_date date default null)
returns void language plpgsql security definer set search_path='' as $$
declare current_row public.billing_adjustments%rowtype; target_period public.billing_periods%rowtype;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
 select * into current_row from public.billing_adjustments where id=p_adjustment_id for update;
 if not found then raise exception 'Ajuste não encontrado' using errcode='P0002'; end if;
 if current_row.status not in ('DRAFT','APPROVED') or exists(select 1 from public.billing_applied_adjustments where adjustment_id=p_adjustment_id) then raise exception 'Somente ajuste pendente pode ser alterado' using errcode='22023'; end if;
 if p_type not in ('DEBIT','CREDIT','REPLACEMENT','EARLY_RETURN') or char_length(trim(p_reason))<2 or char_length(trim(p_reason))>160 or char_length(trim(p_description))>2000 or p_amount<=0 then raise exception 'Dados do ajuste inválidos' using errcode='22023'; end if;
 if (p_type='EARLY_RETURN' and p_effective_date is null) or (p_type<>'EARLY_RETURN' and p_effective_date is not null) then raise exception 'Data efetiva incompatível com o tipo de ajuste' using errcode='22023'; end if;
 if not exists(select 1 from public.billing_units where id=p_billing_unit_id and company_id=p_company_id) then raise exception 'Destino financeiro inválido' using errcode='22023'; end if;
 select * into target_period from public.billing_periods where id=p_billing_period_id;
 if not found or target_period.status in ('CLOSED','SENT') then raise exception 'Período de faturamento indisponível' using errcode='22023'; end if;
 if target_period.company_id is not null and target_period.company_id<>p_company_id then raise exception 'Período não pertence à empresa de destino' using errcode='22023'; end if;
 update public.billing_adjustments set billing_period_id=p_billing_period_id,company_id=p_company_id,billing_unit_id=p_billing_unit_id,type=p_type,reason=trim(p_reason),description=trim(p_description),amount=p_amount,effective_date=p_effective_date where id=p_adjustment_id;
end; $$;
revoke all on function public.update_pending_adjustment_destination_v2(uuid,uuid,uuid,uuid,public.adjustment_type,text,text,numeric,date) from public;
grant execute on function public.update_pending_adjustment_destination_v2(uuid,uuid,uuid,uuid,public.adjustment_type,text,text,numeric,date) to authenticated;
commit;
