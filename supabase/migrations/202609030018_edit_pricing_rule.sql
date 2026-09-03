begin;
-- Existing audit trigger records before/after atomically. Issued BM snapshots are not modified.
create function public.edit_pricing_rule(
 p_rule_id uuid, p_expected jsonb, p_asset_type_id uuid,
 p_billing_enabled boolean, p_monthly_price numeric,
 p_effective_from date, p_effective_to date, p_description text
) returns uuid language plpgsql security definer set search_path='' as $$
declare prior public.pricing_rules%rowtype; snapshot jsonb;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then
   raise exception 'Acesso negado' using errcode='42501';
 end if;
 -- Same lock order as create_pricing_rule, serializing edits/new periods per asset type.
 perform 1 from public.asset_types where id=p_asset_type_id for update;
 select * into prior from public.pricing_rules where id=p_rule_id and asset_type_id=p_asset_type_id for update;
 if not found then raise exception 'Política inexistente' using errcode='22023'; end if;
 snapshot:=jsonb_build_object('billing_enabled',prior.billing_enabled,'monthly_price',prior.monthly_price,
   'effective_from',prior.effective_from,'effective_to',prior.effective_to,'description',prior.description);
 if snapshot is distinct from p_expected then raise exception 'Política alterada' using errcode='40001'; end if;
 update public.pricing_rules set billing_enabled=p_billing_enabled,
 monthly_price=case when p_billing_enabled then p_monthly_price else null end,
 effective_from=p_effective_from,effective_to=p_effective_to,description=nullif(trim(p_description),'')
 where id=p_rule_id;
 return p_rule_id;
end; $$;
revoke all on function public.edit_pricing_rule(uuid,jsonb,uuid,boolean,numeric,date,date,text) from public,anon;
grant execute on function public.edit_pricing_rule(uuid,jsonb,uuid,boolean,numeric,date,date,text) to authenticated;
commit;
