begin;

create function public.update_pending_adjustment(
  p_adjustment_id uuid,
  p_type public.adjustment_type,
  p_reason text,
  p_description text,
  p_amount numeric,
  p_company_id uuid,
  p_billing_unit_id uuid
)
returns void language plpgsql security definer set search_path='' as $$
declare current_row public.billing_adjustments%rowtype;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
 select * into current_row from public.billing_adjustments where id=p_adjustment_id for update;
 if not found then raise exception 'Ajuste não encontrado' using errcode='22023'; end if;
 if current_row.status not in ('DRAFT','APPROVED') then raise exception 'Somente ajustes ainda não contabilizados podem ser editados' using errcode='22023'; end if;
 if exists(select 1 from public.billing_applied_adjustments where adjustment_id=p_adjustment_id) then raise exception 'Este ajuste já integra um BM e não pode ser alterado' using errcode='22023'; end if;
 if p_type not in ('DEBIT','CREDIT') then raise exception 'Tipo de ajuste inválido' using errcode='22023'; end if;
 if char_length(trim(p_reason))<2 or char_length(trim(p_reason))>160 or char_length(trim(p_description))>2000 or p_amount<=0 then raise exception 'Dados do ajuste inválidos' using errcode='22023'; end if;
 if not exists(select 1 from public.billing_units where id=p_billing_unit_id and company_id=p_company_id and active and billing_enabled) then raise exception 'Destino financeiro inválido ou não faturável' using errcode='22023'; end if;
 update public.billing_adjustments set company_id=p_company_id,billing_unit_id=p_billing_unit_id,type=p_type,reason=trim(p_reason),description=trim(p_description),amount=p_amount where id=p_adjustment_id;
end; $$;

revoke all on function public.update_pending_adjustment(uuid,public.adjustment_type,text,text,numeric,uuid,uuid) from public;
grant execute on function public.update_pending_adjustment(uuid,public.adjustment_type,text,text,numeric,uuid,uuid) to authenticated;

commit;
