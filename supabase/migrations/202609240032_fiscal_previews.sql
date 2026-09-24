create table public.fiscal_previews(
 id uuid primary key default gen_random_uuid(),
 billing_period_id uuid not null references public.billing_periods(id) on delete restrict,
 version integer not null check(version>0),
 status text not null default 'CURRENT' check(status in('CURRENT','SUPERSEDED')),
 snapshot_hash text not null check(snapshot_hash~'^[a-f0-9]{64}$'),
 snapshot jsonb not null,
 billing_count integer not null check(billing_count>=0),
 asset_count integer not null check(asset_count>=0),
 final_amount numeric(14,2) not null check(final_amount>=0),
 idempotency_key uuid not null unique,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 unique(billing_period_id,version)
);
create unique index fiscal_previews_current_period_idx on public.fiscal_previews(billing_period_id) where status='CURRENT';
alter table public.fiscal_previews enable row level security;
create policy fiscal_previews_select on public.fiscal_previews for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
revoke insert,update,delete on public.fiscal_previews from authenticated;

create function public.create_fiscal_preview(p_period_id uuid,p_actor_id uuid,p_idempotency_key uuid,p_snapshot_hash text,p_snapshot jsonb,p_billing_count integer,p_asset_count integer,p_final_amount numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare result_id uuid; current_preview public.fiscal_previews%rowtype; next_version integer;
begin
 if current_user not in('service_role','postgres') then raise exception 'Funcao exclusiva do backend' using errcode='42501';end if;
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id where ur.user_id=p_actor_id and ur.role in('ADMIN','FISCAL') and p.active) then raise exception 'Autor sem permissao' using errcode='42501';end if;
 select id into result_id from public.fiscal_previews where idempotency_key=p_idempotency_key;if result_id is not null then return result_id;end if;
 perform pg_advisory_xact_lock(hashtextextended('fiscal-preview:'||p_period_id::text,0));
 select * into current_preview from public.fiscal_previews where billing_period_id=p_period_id and status='CURRENT' for update;
 if found and current_preview.snapshot_hash=p_snapshot_hash then return current_preview.id;end if;
 if found then update public.fiscal_previews set status='SUPERSEDED' where id=current_preview.id;end if;
 select coalesce(max(version),0)+1 into next_version from public.fiscal_previews where billing_period_id=p_period_id;
 insert into public.fiscal_previews(billing_period_id,version,snapshot_hash,snapshot,billing_count,asset_count,final_amount,idempotency_key,created_by) values(p_period_id,next_version,p_snapshot_hash,p_snapshot,p_billing_count,p_asset_count,p_final_amount,p_idempotency_key,p_actor_id) returning id into result_id;
 return result_id;
end;$$;
revoke all on function public.create_fiscal_preview(uuid,uuid,uuid,text,jsonb,integer,integer,numeric) from public,anon,authenticated;
grant execute on function public.create_fiscal_preview(uuid,uuid,uuid,text,jsonb,integer,integer,numeric) to service_role;
