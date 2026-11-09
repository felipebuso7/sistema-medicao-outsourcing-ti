begin;

-- Persists one temporal termination preview with every selected asset. Monetary
-- values intentionally remain zero until the commercial penalty policy exists.
create or replace function public.save_contract_termination_timeline_batch(
  p_contract_id uuid,
  p_return_date date,
  p_items jsonb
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
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Selecione ao menos um ativo para a prévia.';
  end if;
  if jsonb_array_length(p_items) > 500 then raise exception 'A prévia aceita até 500 ativos por vez.'; end if;

  select * into v_contract from public.company_contracts where id = p_contract_id for share;
  if not found then raise exception 'Contrato não encontrado.'; end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(
      asset_id uuid, usage_days integer, remaining_days integer, before_delivery_days integer,
      calculation_snapshot jsonb
    )
    left join public.assets asset on asset.id = item.asset_id
    where item.asset_id is null
      or asset.id is null
      or asset.company_id <> v_contract.company_id
      or item.usage_days < 0
      or item.remaining_days < 0
      or item.before_delivery_days < 0
      or jsonb_typeof(item.calculation_snapshot) <> 'object'
  ) then
    raise exception 'Há ativo ou linha temporal inválida para este contrato.';
  end if;

  insert into public.contract_termination_simulations (
    contract_id, company_id, return_date, status, rule_snapshot, total_penalty, notes, created_by
  ) values (
    v_contract.id, v_contract.company_id, p_return_date, 'SIMULATED', v_contract.termination_rule, 0,
    'Prévia temporal registrada sem impacto financeiro; fórmula de multa pendente.', auth.uid()
  ) returning id into v_simulation_id;

  insert into public.contract_termination_simulation_items (
    simulation_id, asset_id, serial_snapshot, hostname_snapshot, billing_unit_snapshot, delivered_at_snapshot,
    usage_months, remaining_contract_months, non_billable_months_at_contract_end, penalty_amount, calculation_snapshot
  )
  select
    v_simulation_id, item.asset_id, nullif(trim(item.serial_snapshot), ''), nullif(trim(item.hostname_snapshot), ''),
    nullif(trim(item.billing_unit_snapshot), ''), item.delivered_at_snapshot,
    0, 0, 0, 0,
    item.calculation_snapshot || jsonb_build_object(
      'usageDays', item.usage_days,
      'remainingContractDays', item.remaining_days,
      'contractDaysBeforeDelivery', item.before_delivery_days,
      'financialCalculation', 'PENDING_COMMERCIAL_POLICY'
    )
  from jsonb_to_recordset(p_items) as item(
    asset_id uuid, serial_snapshot text, hostname_snapshot text, billing_unit_snapshot text, delivered_at_snapshot date,
    usage_days integer, remaining_days integer, before_delivery_days integer, calculation_snapshot jsonb
  );

  return v_simulation_id;
end;
$$;

grant execute on function public.save_contract_termination_timeline_batch(uuid, date, jsonb) to authenticated;

commit;
