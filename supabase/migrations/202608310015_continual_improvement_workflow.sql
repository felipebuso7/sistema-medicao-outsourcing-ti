begin;
create table public.continual_improvement_events(
 id uuid primary key default gen_random_uuid(), improvement_id uuid not null references public.continual_improvements(id) on delete restrict,
 from_status public.improvement_status, to_status public.improvement_status not null,
 note text not null check(char_length(trim(note)) between 3 and 3000), evidence jsonb not null default '{}'::jsonb,
 actor_id uuid not null references public.profiles(id) on delete restrict, occurred_at timestamptz not null default now()
);
create index continual_improvement_events_idx on public.continual_improvement_events(improvement_id,occurred_at desc);
create trigger continual_improvement_events_append_only before update or delete on public.continual_improvement_events for each row execute function public.reject_append_only_mutation();

create function public.can_transition_improvement(p_from public.improvement_status,p_to public.improvement_status)
returns boolean language sql immutable security invoker set search_path='' as $$ select case p_from when 'REGISTERED' then p_to in ('ASSESSING','REJECTED') when 'ASSESSING' then p_to in ('APPROVED','REJECTED','REGISTERED') when 'APPROVED' then p_to='IN_PROGRESS' when 'IN_PROGRESS' then p_to='VALIDATING' when 'VALIDATING' then p_to in ('COMPLETED','IN_PROGRESS') else false end $$;

create function public.transition_continual_improvement(p_improvement_id uuid,p_target public.improvement_status,p_note text,p_result_metric jsonb default null,p_evidence jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare current_item public.continual_improvements%rowtype;
begin
 if not public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]) then raise exception 'Acesso negado' using errcode='42501'; end if;
 if char_length(trim(p_note))<3 then raise exception 'Nota obrigatória' using errcode='22023'; end if;
 select * into current_item from public.continual_improvements where id=p_improvement_id for update;
 if not found then raise exception 'Melhoria não encontrada' using errcode='P0002'; end if;
 if not public.can_transition_improvement(current_item.status,p_target) then raise exception 'Transição inválida' using errcode='22023'; end if;
 if p_target='COMPLETED' and (p_result_metric is null or p_result_metric='{}'::jsonb) then raise exception 'Resultado mensurado obrigatório' using errcode='23514'; end if;
 update public.continual_improvements set status=p_target,result_metric=case when p_result_metric is not null then p_result_metric else result_metric end,completed_at=case when p_target='COMPLETED' then now() else null end where id=p_improvement_id;
 insert into public.continual_improvement_events(improvement_id,from_status,to_status,note,evidence,actor_id) values(p_improvement_id,current_item.status,p_target,trim(p_note),coalesce(p_evidence,'{}'),auth.uid());
end;
$$;
alter table public.continual_improvement_events enable row level security;
create policy improvement_events_read on public.continual_improvement_events for select to authenticated using(public.has_any_role(array['ADMIN','TI_BILLING','TI_VIEWER','AUDITOR']::public.app_role[]));
create policy improvement_events_insert on public.continual_improvement_events for insert to authenticated with check(actor_id=auth.uid() and public.has_any_role(array['ADMIN','TI_BILLING']::public.app_role[]));
revoke update,delete on public.continual_improvement_events from authenticated;
revoke all on function public.transition_continual_improvement(uuid,public.improvement_status,text,jsonb,jsonb) from public;
grant execute on function public.transition_continual_improvement(uuid,public.improvement_status,text,jsonb,jsonb) to authenticated;
commit;
