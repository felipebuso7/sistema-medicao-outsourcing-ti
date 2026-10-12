begin;

-- Stores a temporal review atomically. Its financial fields intentionally stay
-- at zero until the commercial penalty policy is approved.
create or replace function public.save_contract_termination_timeline(
  p_contract_id uuid,
  p_return_date date,
  p_asset_id uuid,
  p_serial_snapshot text,
  p_hostname_snapshot text,
  p_billing_unit_snapshot text,
  p_delivered_at date,
  p_usage_days integer,
  p_remaining_days integer,
  p_before_delivery_days integer,
  p_calculation_snapshot jsonb
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_contract public.company_contracts%rowtype;
  v_simulation_id uuid;
begin
  if auth.uid() is null then raise exception 'Usuário não autenticado.'; end if;
  if p_usage_days < 0 or p_remaining_days < 0 or p_before_delivery_days < 0 then raise exception 'Linha do tempo inválida.'; end if;
  if jsonb_typeof(p_calculation_snapshot) <> 'object' then raise exception 'Snapshot de cálculo inválido.'; end if;

  select * into v_contract from public.company_contracts where id = p_contract_id for share;
  if not found then raise exception 'Contrato não encontrado.'; end if;

  insert into public.contract_termination_simulations (
    contract_id, company_id, return_date, status, rule_snapshot, total_penalty, notes, created_by
  ) values (
    v_contract.id, v_contract.company_id, p_return_date, 'SIMULATED', v_contract.termination_rule, 0,
    'Prévia temporal registrada sem impacto financeiro; fórmula de multa pendente.', auth.uid()
  ) returning id into v_simulation_id;

  insert into public.contract_termination_simulation_items (
    simulation_id, asset_id, serial_snapshot, hostname_snapshot, billing_unit_snapshot, delivered_at_snapshot,
    usage_months, remaining_contract_months, non_billable_months_at_contract_end, penalty_amount, calculation_snapshot
  ) values (
    v_simulation_id, p_asset_id, nullif(trim(p_serial_snapshot), ''), nullif(trim(p_hostname_snapshot), ''),
    nullif(trim(p_billing_unit_snapshot), ''), p_delivered_at, 0, 0, 0, 0,
    p_calculation_snapshot || jsonb_build_object(
      'usageDays', p_usage_days,
      'remainingContractDays', p_remaining_days,
      'contractDaysBeforeDelivery', p_before_delivery_days,
      'financialCalculation', 'PENDING_COMMERCIAL_POLICY'
    )
  );
  return v_simulation_id;
end;
$$;

grant execute on function public.save_contract_termination_timeline(uuid, date, uuid, text, text, text, date, integer, integer, integer, jsonb) to authenticated;

commit;
