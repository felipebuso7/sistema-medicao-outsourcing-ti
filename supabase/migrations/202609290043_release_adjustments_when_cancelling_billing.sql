-- A cancelled BM must never retain an adjustment.  This is particularly
-- important when a sent BM is cancelled by an administrator for correction.
create or replace function public.cancel_billing(p_billing_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare b public.billings%rowtype;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501';end if;
 if char_length(trim(coalesce(p_reason,'')))<3 then raise exception 'Motivo obrigatório' using errcode='22023';end if;
 select * into b from public.billings where id=p_billing_id for update;if not found or b.status in ('INVOICED','CANCELLED') then raise exception 'Cobrança não cancelável' using errcode='22023';end if;
 if b.status in ('SENT','APPROVED') and not public.has_role('ADMIN') then raise exception 'Cancelamento após envio exige ADMIN' using errcode='42501';end if;
 update public.billings set status='CANCELLED',is_active_version=false,cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason=trim(p_reason) where id=p_billing_id;
 update public.billing_adjustments a set status='APPROVED' from public.billing_applied_adjustments ba where ba.billing_id=p_billing_id and ba.adjustment_id=a.id and ba.released_at is null;
 update public.billing_applied_adjustments set released_at=now() where billing_id=p_billing_id and released_at is null;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id) values(p_billing_id,b.status,'CANCELLED',trim(p_reason),auth.uid());
end; $$;

grant execute on function public.cancel_billing(uuid,text) to authenticated;
