begin;

create function public.can_transition_asset(p_from public.asset_lifecycle_state, p_to public.asset_lifecycle_state)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select case p_from
    when 'DISCOVERED' then p_to in ('RECEIVED','IN_STOCK','ASSIGNED','IN_USE','RETIRED','LOST')
    when 'RECEIVED' then p_to in ('IN_STOCK','ASSIGNED','RETIRED','LOST')
    when 'IN_STOCK' then p_to in ('ASSIGNED','MAINTENANCE','RETIRED','LOST')
    when 'ASSIGNED' then p_to in ('IN_USE','RETURN_PENDING','MAINTENANCE','LOST')
    when 'IN_USE' then p_to in ('RETURN_PENDING','MAINTENANCE','LOST')
    when 'MAINTENANCE' then p_to in ('IN_STOCK','ASSIGNED','IN_USE','RETIRED','LOST')
    when 'RETURN_PENDING' then p_to in ('RETURNED','LOST')
    when 'RETURNED' then p_to in ('IN_STOCK','MAINTENANCE','RETIRED')
    when 'RETIRED' then p_to = 'DISPOSED'
    when 'LOST' then p_to in ('IN_STOCK','RETURNED','RETIRED')
    else false end;
$$;

create function public.transition_asset_lifecycle(
  p_asset_id uuid, p_target public.asset_lifecycle_state, p_reason text, p_evidence jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare current_asset public.assets%rowtype;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if char_length(trim(p_reason)) < 3 then raise exception 'Motivo obrigatório' using errcode = '22023'; end if;
  select * into current_asset from public.assets where id = p_asset_id for update;
  if not found then raise exception 'Ativo não encontrado' using errcode = 'P0002'; end if;
  if not public.can_transition_asset(current_asset.lifecycle_state, p_target) then
    raise exception 'Transição inválida: % -> %', current_asset.lifecycle_state, p_target using errcode = '22023';
  end if;
  if p_target in ('ASSIGNED','IN_USE','RETURN_PENDING') and not exists (
    select 1 from public.asset_custodies where asset_id = p_asset_id and returned_at is null
  ) then raise exception 'Estado exige custódia ativa' using errcode = '23514'; end if;
  update public.assets set lifecycle_state = p_target, lifecycle_changed_at = now() where id = p_asset_id;
  insert into public.asset_governance_events(asset_id,event_type,from_state,to_state,reason,evidence,recorded_by)
  values(p_asset_id,'LIFECYCLE_CHANGED',current_asset.lifecycle_state,p_target,trim(p_reason),coalesce(p_evidence,'{}'),auth.uid());
end;
$$;

create function public.assign_asset_custody(
  p_asset_id uuid, p_custodian_name text, p_custodian_reference text, p_company_name text,
  p_department_name text, p_assigned_at timestamptz, p_evidence jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare custody_id uuid; current_state public.asset_lifecycle_state;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
  if char_length(trim(p_custodian_name)) < 2 then raise exception 'Custodiante obrigatório' using errcode='22023'; end if;
  select lifecycle_state into current_state from public.assets where id=p_asset_id for update;
  if not found then raise exception 'Ativo não encontrado' using errcode='P0002'; end if;
  if exists(select 1 from public.asset_custodies where asset_id=p_asset_id and returned_at is null) then raise exception 'Ativo já possui custódia ativa' using errcode='23505'; end if;
  insert into public.asset_custodies(asset_id,custodian_name,custodian_reference,company_name,department_name,assigned_at,delivery_evidence,assigned_by)
  values(p_asset_id,trim(p_custodian_name),nullif(trim(p_custodian_reference),''),nullif(trim(p_company_name),''),nullif(trim(p_department_name),''),p_assigned_at,coalesce(p_evidence,'{}'),auth.uid()) returning id into custody_id;
  insert into public.asset_governance_events(asset_id,custody_id,event_type,reason,evidence,recorded_by)
  values(p_asset_id,custody_id,'CUSTODY_ASSIGNED','Custódia atribuída a '||trim(p_custodian_name),coalesce(p_evidence,'{}'),auth.uid());
  if public.can_transition_asset(current_state,'ASSIGNED') then perform public.transition_asset_lifecycle(p_asset_id,'ASSIGNED','Ativo entregue ao custodiante',p_evidence); end if;
  return custody_id;
end;
$$;

create function public.close_asset_custody(p_custody_id uuid,p_returned_at timestamptz,p_reason text,p_evidence jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare custody public.asset_custodies%rowtype; current_state public.asset_lifecycle_state;
begin
  if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
  select * into custody from public.asset_custodies where id=p_custody_id and returned_at is null for update;
  if not found then raise exception 'Custódia ativa não encontrada' using errcode='P0002'; end if;
  if p_returned_at < custody.assigned_at then raise exception 'Devolução anterior à entrega' using errcode='22023'; end if;
  update public.asset_custodies set returned_at=p_returned_at,return_evidence=coalesce(p_evidence,'{}'),ended_by=auth.uid() where id=p_custody_id;
  insert into public.asset_governance_events(asset_id,custody_id,event_type,reason,evidence,recorded_by)
  values(custody.asset_id,p_custody_id,'CUSTODY_ENDED',trim(p_reason),coalesce(p_evidence,'{}'),auth.uid());
  select lifecycle_state into current_state from public.assets where id=custody.asset_id;
  if public.can_transition_asset(current_state,'RETURN_PENDING') then perform public.transition_asset_lifecycle(custody.asset_id,'RETURN_PENDING','Custódia encerrada; devolução em conferência',p_evidence); end if;
end;
$$;

create function public.can_transition_change(p_from public.change_status,p_to public.change_status)
returns boolean language sql immutable security invoker set search_path='' as $$
 select case p_from when 'DRAFT' then p_to in ('ASSESSMENT','CANCELLED') when 'ASSESSMENT' then p_to in ('AUTHORIZED','REJECTED','DRAFT','CANCELLED') when 'AUTHORIZED' then p_to in ('SCHEDULED','CANCELLED') when 'SCHEDULED' then p_to in ('IMPLEMENTING','CANCELLED') when 'IMPLEMENTING' then p_to='REVIEW' when 'REVIEW' then p_to in ('COMPLETED','IMPLEMENTING') when 'REJECTED' then p_to='DRAFT' else false end;
$$;

create function public.transition_change(p_change_id uuid,p_target public.change_status,p_note text,p_evidence jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare current_change public.change_requests%rowtype;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
 if char_length(trim(p_note))<3 then raise exception 'Nota obrigatória' using errcode='22023'; end if;
 select * into current_change from public.change_requests where id=p_change_id for update;
 if not found then raise exception 'Mudança não encontrada' using errcode='P0002'; end if;
 if not public.can_transition_change(current_change.status,p_target) then raise exception 'Transição inválida' using errcode='22023'; end if;
 if p_target='AUTHORIZED' and current_change.risk in ('HIGH','CRITICAL') and current_change.requested_by=auth.uid() then raise exception 'Segregação de função obrigatória' using errcode='42501'; end if;
 update public.change_requests set status=p_target,
   authorized_by=case when p_target='AUTHORIZED' then auth.uid() else authorized_by end,
   implemented_at=case when p_target='REVIEW' then now() else implemented_at end,
   reviewed_at=case when p_target='COMPLETED' then now() else reviewed_at end
 where id=p_change_id;
 insert into public.change_events(change_request_id,from_status,to_status,note,evidence,actor_id)
 values(p_change_id,current_change.status,p_target,trim(p_note),coalesce(p_evidence,'{}'),auth.uid());
end;
$$;

revoke all on function public.transition_asset_lifecycle(uuid,public.asset_lifecycle_state,text,jsonb) from public;
revoke all on function public.assign_asset_custody(uuid,text,text,text,text,timestamptz,jsonb) from public;
revoke all on function public.close_asset_custody(uuid,timestamptz,text,jsonb) from public;
revoke all on function public.transition_change(uuid,public.change_status,text,jsonb) from public;
grant execute on function public.transition_asset_lifecycle(uuid,public.asset_lifecycle_state,text,jsonb) to authenticated;
grant execute on function public.assign_asset_custody(uuid,text,text,text,text,timestamptz,jsonb) to authenticated;
grant execute on function public.close_asset_custody(uuid,timestamptz,text,jsonb) to authenticated;
grant execute on function public.transition_change(uuid,public.change_status,text,jsonb) to authenticated;

commit;
