begin;

create or replace function public.record_scheduled_billing_email_success(
 p_schedule_id uuid,p_provider text,p_message_id text
) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.billing_email_schedules%rowtype; log_id uuid;
begin
 if current_user not in ('service_role','postgres') then raise exception 'Função exclusiva do backend' using errcode='42501';end if;
 select * into s from public.billing_email_schedules where id=p_schedule_id for update;
 if not found then raise exception 'Agendamento não encontrado' using errcode='22023';end if;
 select id into log_id from public.email_logs where idempotency_key=s.idempotency_key;
 if log_id is not null then
  update public.billing_email_schedules set status='SENT',processed_at=coalesce(processed_at,now()),failure_reason=null where id=s.id;
  return log_id;
 end if;
 if s.status<>'PROCESSING' then raise exception 'Agendamento não está em processamento' using errcode='22023';end if;
 if not exists(select 1 from public.billings where id=s.billing_id and status='SCHEDULED' and is_active_version) then raise exception 'BM não está mais elegível para envio agendado' using errcode='22023';end if;
 insert into public.email_logs(billing_id,idempotency_key,to_addresses,cc_addresses,bcc_addresses,subject,body_snapshot,attachment_document_id,status,provider,provider_message_id,requested_by,sent_at)
 values(s.billing_id,s.idempotency_key,s.to_addresses,s.cc_addresses,s.bcc_addresses,s.subject,s.body_snapshot,s.document_id,'SUCCESS',p_provider,p_message_id,s.scheduled_by,now()) returning id into log_id;
 update public.billings set status='SENT',sent_at=now(),sent_by=s.scheduled_by where id=s.billing_id;
 update public.billing_email_schedules set status='SENT',processed_at=now(),failure_reason=null where id=s.id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata) values(s.billing_id,'SCHEDULED','SENT','Envio agendado confirmado pelo provedor',s.scheduled_by,jsonb_build_object('schedule_id',s.id,'email_log_id',log_id,'provider',p_provider,'provider_message_id',p_message_id));
 return log_id;
end; $$;

revoke all on function public.record_scheduled_billing_email_success(uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_scheduled_billing_email_success(uuid,text,text) to service_role;
commit;
