begin;

-- Backend only. The original document, recipients, items and email evidence
-- remain untouched. Any failure rolls back the complete revision operation.
create function public.revise_billing_transaction(
 p_billing_id uuid, p_created_by uuid, p_idempotency_key uuid,
 p_reason text, p_calculation_hash text, p_items jsonb,
 p_recipients jsonb, p_group_adjustments jsonb
) returns table(billing_id uuid,billing_number text)
language plpgsql security definer set search_path='' as $$
declare
 prior public.billings%rowtype;
 existing public.billings%rowtype;
 new_id uuid;
 new_number text;
 period_id uuid;
begin
 if not exists(select 1 from public.user_roles ur join public.profiles p on p.id=ur.user_id
   where ur.user_id=p_created_by and ur.role in ('ADMIN','TI_BILLING') and p.active)
 then raise exception 'Autor sem permissão' using errcode='42501'; end if;
 if char_length(trim(coalesce(p_reason,''))) not between 10 and 2000
 then raise exception 'Motivo da revisão obrigatório' using errcode='22023'; end if;

 select b.billing_period_id into period_id from public.billings b where b.id=p_billing_id;
 if period_id is null then raise exception 'Boletim não encontrado' using errcode='22023'; end if;
 -- Same lock order as initial generation: period before billing/scope.
 perform 1 from public.billing_periods where id=period_id for update;
 select * into prior from public.billings where id=p_billing_id for update;
 select * into existing from public.billings where generation_idempotency_key=p_idempotency_key;
 if found then
   if existing.supersedes_billing_id is distinct from prior.id or existing.calculation_hash is distinct from p_calculation_hash
   then raise exception 'Chave reutilizada para outra revisão' using errcode='22023'; end if;
   return query select existing.id,existing.billing_number;
   return;
 end if;
 if prior.status<>'CONTESTED' or not prior.is_active_version
 then raise exception 'Somente a versão ativa contestada pode ser revisada' using errcode='22023'; end if;
 if not exists(select 1 from public.billing_periods where id=period_id and status in ('OPEN','CALCULATED','UNDER_REVIEW'))
 then raise exception 'Competência indisponível para revisão' using errcode='22023'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0
 then raise exception 'Revisão sem itens' using errcode='22023'; end if;
 if jsonb_typeof(p_recipients) is distinct from 'array' or not exists(
   select 1 from jsonb_array_elements(p_recipients) r where r->>'type'='TO' and length(trim(r->>'email'))>3
 ) then raise exception 'Destinatário principal obrigatório' using errcode='22023'; end if;

 -- Carry every consumed adjustment forward. Corrections use additional
 -- approved adjustments, not edits to the immutable evidence of prior versions.
 if exists (
   select 1 from public.billing_applied_adjustments a
   where a.billing_id=prior.id and a.released_at is null and not exists (
     select 1 from (
       select adj from jsonb_array_elements(p_items) i
         cross join lateral jsonb_array_elements(coalesce(i->'adjustments','[]'::jsonb)) adj
       union all select adj from jsonb_array_elements(coalesce(p_group_adjustments,'[]'::jsonb)) adj
     ) supplied where (supplied.adj->>'id')::uuid=a.adjustment_id
       and supplied.adj->>'type'=a.type_snapshot::text
       and (supplied.adj->>'amount')::numeric/100=a.amount_snapshot
       and (supplied.adj->>'quantity')::integer=a.quantity_snapshot
       and (supplied.adj->>'total')::numeric/100=a.total_snapshot
   )
 ) then raise exception 'Revisão omite ou altera ajuste já aplicado' using errcode='22023'; end if;

 update public.billing_adjustments a set status='APPROVED'
 from public.billing_applied_adjustments ba
 where ba.billing_id=prior.id and ba.released_at is null and a.id=ba.adjustment_id and a.status='CONSUMED';
 update public.billing_applied_adjustments ba set released_at=now() where ba.billing_id=prior.id and ba.released_at is null;
 update public.billings set is_active_version=false where id=prior.id;
 select generated.billing_id,generated.billing_number into new_id,new_number
 from public.generate_billing_transaction(prior.billing_period_id,prior.company_id,prior.billing_unit_id,
   p_created_by,p_idempotency_key,p_calculation_hash,p_items,p_recipients,p_group_adjustments) generated;
 if new_id is null or not exists(select 1 from public.billings where id=new_id and supersedes_billing_id=prior.id)
 then raise exception 'Vínculo da revisão inválido' using errcode='22023'; end if;
 -- A carried adjustment must have been consumed again by this exact version.
 if exists(select 1 from public.billing_applied_adjustments old
   where old.billing_id=prior.id and not exists(select 1 from public.billing_applied_adjustments fresh
     where fresh.billing_id=new_id and fresh.adjustment_id=old.adjustment_id and fresh.released_at is null))
 then raise exception 'Ajuste anterior não reaplicado' using errcode='22023'; end if;
 insert into public.billing_status_events(billing_id,from_status,to_status,reason,actor_id,metadata)
 values(prior.id,'CONTESTED','CONTESTED',trim(p_reason),p_created_by,jsonb_build_object('superseded_by',new_id)),
 (new_id,'CALCULATED','CALCULATED',trim(p_reason),p_created_by,jsonb_build_object('supersedes',prior.id));
 return query select new_id,new_number;
end; $$;
revoke all on function public.revise_billing_transaction(uuid,uuid,uuid,text,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.revise_billing_transaction(uuid,uuid,uuid,text,text,jsonb,jsonb,jsonb) to service_role;

-- Old versions cannot become ready, sent or approved through legacy endpoints.
create function public.prevent_superseded_billing_transition()
returns trigger language plpgsql set search_path='' as $$
begin
 if not old.is_active_version and (new.status is distinct from old.status or new.is_active_version)
 then raise exception 'Versão substituída é somente leitura' using errcode='22023'; end if;
 return new;
end; $$;
create trigger billings_superseded_readonly before update on public.billings
for each row execute function public.prevent_superseded_billing_transition();
commit;
