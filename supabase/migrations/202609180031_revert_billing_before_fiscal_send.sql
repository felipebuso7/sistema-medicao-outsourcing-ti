-- Um lote fiscal ainda não enviado é apenas uma prévia consolidada. Ao devolver um
-- BM para correção, a prévia deve ser invalidada para impedir que um documento
-- desatualizado seja encaminhado ao Fiscal.
create or replace function public.revert_billing_from_fiscal(p_billing_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare b public.billings%rowtype; batch public.fiscal_batches%rowtype;
begin
 if auth.uid() is null or not public.has_any_role(array['ADMIN','TI_BILLING','FISCAL']::public.app_role[]) then raise exception 'Sem permissao' using errcode='42501';end if;
 select * into b from public.billings where id=p_billing_id for update;
 if not found or b.status<>'APPROVED' or not b.is_active_version then raise exception 'BM nao esta liberado para o Fiscal' using errcode='22023';end if;

 select f.* into batch from public.fiscal_batch_items i join public.fiscal_batches f on f.id=i.fiscal_batch_id where i.billing_id=p_billing_id and f.status<>'CANCELLED' for update of f;
 if found then
   if batch.status='SENT' then raise exception 'Faturamento consolidado ja foi enviado ao Fiscal' using errcode='22023';end if;
   update public.fiscal_batches set status='CANCELLED',cancelled_by=auth.uid(),cancelled_at=now(),cancellation_reason=concat('Lote invalidado para correção do ',b.billing_number,': ',trim(p_reason)) where id=batch.id;
 end if;

 update public.billings set status='CONTESTED' where id=p_billing_id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata) values(p_billing_id,'APPROVED','CONTESTED',trim(p_reason),auth.uid(),jsonb_build_object('invalidated_fiscal_batch_id',batch.id));
end;$$;

