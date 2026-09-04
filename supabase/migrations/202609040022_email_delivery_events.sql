begin;

create table public.email_delivery_events (
  id uuid primary key default gen_random_uuid(),
  svix_id text not null unique check (char_length(svix_id) between 1 and 255),
  provider text not null check (provider = 'resend'),
  provider_message_id text not null check (char_length(provider_message_id) between 1 and 255),
  event_type text not null check (event_type in ('email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.failed', 'email.complained')),
  event_created_at timestamptz not null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

create index email_delivery_events_message_idx on public.email_delivery_events(provider, provider_message_id, event_created_at desc);

alter table public.email_logs add column delivery_status text;
alter table public.email_logs add column delivery_event_at timestamptz;
alter table public.fiscal_email_logs add column delivery_status text;
alter table public.fiscal_email_logs add column delivery_event_at timestamptz;

create index email_logs_provider_message_idx on public.email_logs(provider, provider_message_id) where provider_message_id is not null;
create index fiscal_email_logs_provider_message_idx on public.fiscal_email_logs(provider, provider_message_id) where provider_message_id is not null;

alter table public.email_delivery_events enable row level security;
create policy email_delivery_events_select on public.email_delivery_events for select to authenticated
using (public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
revoke insert, update, delete on public.email_delivery_events from authenticated;

create function public.record_resend_webhook_event(
  p_svix_id text,
  p_message_id text,
  p_event_type text,
  p_event_created_at timestamptz,
  p_payload jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare event_id uuid;
begin
  if current_user not in ('service_role', 'postgres') then
    raise exception 'Funcao exclusiva do backend' using errcode = '42501';
  end if;
  if p_event_type not in ('email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.failed', 'email.complained') then
    raise exception 'Evento nao suportado' using errcode = '22023';
  end if;

  insert into public.email_delivery_events(svix_id, provider, provider_message_id, event_type, event_created_at, payload)
  values (p_svix_id, 'resend', p_message_id, p_event_type, p_event_created_at, p_payload)
  on conflict (svix_id) do nothing
  returning id into event_id;

  if event_id is null then return false; end if;

  update public.email_logs
  set delivery_status = p_event_type, delivery_event_at = p_event_created_at
  where provider = 'resend' and provider_message_id = p_message_id
    and (delivery_event_at is null or delivery_event_at <= p_event_created_at);

  update public.fiscal_email_logs
  set delivery_status = p_event_type, delivery_event_at = p_event_created_at
  where provider = 'resend' and provider_message_id = p_message_id
    and (delivery_event_at is null or delivery_event_at <= p_event_created_at);

  return true;
end;
$$;

revoke all on function public.record_resend_webhook_event(text,text,text,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.record_resend_webhook_event(text,text,text,timestamptz,jsonb) to service_role;

comment on table public.email_delivery_events is 'Eventos autenticados de entrega do provedor, preservados de forma idempotente para auditoria.';
comment on function public.record_resend_webhook_event(text,text,text,timestamptz,jsonb) is 'Registra um webhook Resend uma única vez e atualiza o último estado de entrega dos envios relacionados.';

commit;
