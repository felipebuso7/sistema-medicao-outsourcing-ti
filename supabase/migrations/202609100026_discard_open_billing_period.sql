begin;

create function public.discard_billing_period(p_reference_year integer,p_reference_month integer,p_reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare p public.billing_periods%rowtype; b record; cancelled_count integer:=0;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501';end if;
 if char_length(trim(coalesce(p_reason,'')))<3 then raise exception 'Motivo obrigatório' using errcode='22023';end if;
 select * into p from public.billing_periods where reference_year=p_reference_year and reference_month=p_reference_month for update;
 if not found or p.status<>'OPEN' then raise exception 'Somente fechamentos abertos podem ser descartados' using errcode='22023';end if;
 if exists(select 1 from public.billings where billing_period_id=p.id and status in ('APPROVED','INVOICED')) then raise exception 'Há BM liberado ao Fiscal ou faturado' using errcode='22023';end if;
 for b in select id,status from public.billings where billing_period_id=p.id and status<>'CANCELLED' for update loop
  update public.billings set status='CANCELLED',is_active_version=false,cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason=trim(p_reason) where id=b.id;
  update public.billing_email_schedules set status='CANCELLED',processed_at=now(),failure_reason='Agendamento cancelado com o fechamento' where billing_id=b.id and status in ('PENDING','PROCESSING');
  update public.billing_adjustments a set status='APPROVED' from public.billing_applied_adjustments ba where ba.billing_id=b.id and ba.adjustment_id=a.id and ba.released_at is null;
  update public.billing_applied_adjustments set released_at=now() where billing_id=b.id and released_at is null;
  insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id) values(b.id,b.status,'CANCELLED',trim(p_reason),auth.uid());
  cancelled_count:=cancelled_count+1;
 end loop;
 update public.billing_periods set status='CANCELLED' where id=p.id;
 return cancelled_count;
end; $$;

revoke all on function public.discard_billing_period(integer,integer,text) from public,anon;
grant execute on function public.discard_billing_period(integer,integer,text) to authenticated;
commit;
