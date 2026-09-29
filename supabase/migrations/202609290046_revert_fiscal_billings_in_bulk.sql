create or replace function public.revert_billings_from_fiscal(p_billing_ids uuid[],p_reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare billing_id uuid; reverted_count integer:=0;
begin
 if auth.uid() is null or not public.has_any_role(array['ADMIN','TI_BILLING','FISCAL']::public.app_role[]) then raise exception 'Sem permissao' using errcode='42501';end if;
 if cardinality(p_billing_ids) is null or cardinality(p_billing_ids)=0 then raise exception 'Selecione ao menos um BM' using errcode='22023';end if;
 if char_length(trim(coalesce(p_reason,''))) not between 10 and 2000 then raise exception 'Motivo obrigatorio' using errcode='22023';end if;
 foreach billing_id in array p_billing_ids loop
   perform public.revert_billing_from_fiscal(billing_id,trim(p_reason));
   reverted_count:=reverted_count+1;
 end loop;
 return reverted_count;
end; $$;

grant execute on function public.revert_billings_from_fiscal(uuid[],text) to authenticated;
