create table public.billing_display_exclusions (
  billing_id uuid primary key references public.billings(id) on delete restrict,
  hidden_by uuid not null references public.profiles(id) on delete restrict,
  hidden_at timestamptz not null default now()
);
alter table public.billing_display_exclusions enable row level security;
create policy billing_display_exclusions_select on public.billing_display_exclusions for select to authenticated using (public.has_any_role(array['ADMIN','TI_BILLING','FISCAL','AUDITOR']::public.app_role[]));
revoke insert, update, delete on public.billing_display_exclusions from authenticated;

create or replace function public.revert_billing_from_fiscal(p_billing_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare b public.billings%rowtype;
begin
 if auth.uid() is null or not public.has_any_role(array['ADMIN','TI_BILLING','FISCAL']::public.app_role[]) then raise exception 'Sem permissao' using errcode='42501';end if;
 select * into b from public.billings where id=p_billing_id for update;
 if not found or b.status<>'APPROVED' or not b.is_active_version then raise exception 'BM nao esta liberado para o Fiscal' using errcode='22023';end if;
 if exists(select 1 from public.fiscal_batch_items i join public.fiscal_batches f on f.id=i.fiscal_batch_id where i.billing_id=p_billing_id and f.status<>'CANCELLED') then raise exception 'BM ja pertence a um faturamento consolidado' using errcode='22023';end if;
 update public.billings set status='CONTESTED' where id=p_billing_id;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id) values(p_billing_id,'APPROVED','CONTESTED',trim(p_reason),auth.uid());
end;$$;
grant execute on function public.revert_billing_from_fiscal(uuid,text) to authenticated;
