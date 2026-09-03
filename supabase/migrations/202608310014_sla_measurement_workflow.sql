begin;

alter table public.sla_measurements
  add column target_value_snapshot numeric(12,4) not null,
  add column target_operator_snapshot public.sla_target_operator not null,
  add column unit_snapshot text not null check(unit_snapshot in ('PERCENT','MINUTES','HOURS','DAYS','COUNT')),
  add column deviation numeric(12,4) not null;

create function public.record_sla_measurement(
  p_sla_definition_id uuid, p_period_start timestamptz, p_period_end timestamptz,
  p_measured_value numeric, p_evidence jsonb default '{}'::jsonb, p_source_data_hash text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare definition public.sla_definitions%rowtype; result_id uuid; is_compliant boolean; calculated_deviation numeric;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
  if p_period_end <= p_period_start then raise exception 'Período inválido' using errcode='22023'; end if;
  select * into definition from public.sla_definitions where id=p_sla_definition_id and active for update;
  if not found then raise exception 'SLA ativo não encontrado' using errcode='P0002'; end if;
  is_compliant := case definition.target_operator when 'GTE' then p_measured_value >= definition.target_value when 'LTE' then p_measured_value <= definition.target_value end;
  calculated_deviation := case definition.target_operator when 'GTE' then p_measured_value-definition.target_value when 'LTE' then definition.target_value-p_measured_value end;
  insert into public.sla_measurements(sla_definition_id,period_start,period_end,measured_value,compliant,source_data_hash,evidence,measured_by,target_value_snapshot,target_operator_snapshot,unit_snapshot,deviation)
  values(p_sla_definition_id,p_period_start,p_period_end,p_measured_value,is_compliant,p_source_data_hash,coalesce(p_evidence,'{}'),auth.uid(),definition.target_value,definition.target_operator,definition.unit,calculated_deviation)
  returning id into result_id;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,after_data,metadata)
  values(auth.uid(),'SLA_MEASURED','sla_measurement',result_id,jsonb_build_object('value',p_measured_value,'target',definition.target_value,'compliant',is_compliant),jsonb_build_object('slaDefinitionId',p_sla_definition_id));
  return result_id;
end;
$$;
revoke all on function public.record_sla_measurement(uuid,timestamptz,timestamptz,numeric,jsonb,text) from public;
grant execute on function public.record_sla_measurement(uuid,timestamptz,timestamptz,numeric,jsonb,text) to authenticated;
revoke insert,update,delete on public.sla_measurements from authenticated;
comment on function public.record_sla_measurement(uuid,timestamptz,timestamptz,numeric,jsonb,text) is 'Calcula conformidade no servidor e preserva snapshots da meta usada.';
commit;
