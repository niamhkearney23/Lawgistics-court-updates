-- Deadlines with no fee: the lawyer decides to do, defer or delegate.
--
-- do        keep it; it is work to plan blocks for.
-- defer     move the due date to a later day; original_due remembers where it started.
-- delegate  hand it to someone else (a name; not an account). It leaves the lawyer's lists.
-- A deferred item has no standing decision, so it returns for a decision when its new date comes.

alter table public.milestones
  add column decision text check (decision in ('do', 'delegate')),
  add column delegated_to text check (delegated_to is null or length(btrim(delegated_to)) between 1 and 120),
  add column decided_on date,
  add column original_due date;

create function public.decide_milestone(p_id uuid, p_decision text, p_date date default null, p_name text default null)
returns public.milestones
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_row public.milestones;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select m.lawyer_id into v_owner
  from public.milestones ms join public.matters m on m.id = ms.matter_id
  where ms.id = p_id;
  if not found then
    raise exception 'Unknown milestone.' using errcode = '22023';
  end if;
  if not (public.is_admin() or v_owner = v_uid) then
    raise exception 'This milestone is not on one of your matters.' using errcode = '42501';
  end if;

  select * into v_row from public.milestones where id = p_id for update;
  if v_row.completed_on is not null then
    raise exception 'This milestone is already completed.' using errcode = '22023';
  end if;
  if v_row.fee_amount > 0 then
    raise exception 'Only a deadline with no fee needs this decision.' using errcode = '22023';
  end if;

  if p_decision = 'do' then
    update public.milestones set decision = 'do', delegated_to = null, decided_on = public.kl_today(), updated_at = now()
    where id = p_id returning * into v_row;
  elsif p_decision = 'delegate' then
    if p_name is null or length(btrim(p_name)) = 0 then
      raise exception 'Say who it is delegated to.' using errcode = '22023';
    end if;
    update public.milestones set decision = 'delegate', delegated_to = btrim(p_name), decided_on = public.kl_today(), updated_at = now()
    where id = p_id returning * into v_row;
  elsif p_decision = 'defer' then
    if p_date is null or p_date <= public.kl_today() then
      raise exception 'Choose a date after today.' using errcode = '22023';
    end if;
    update public.milestones
    set original_due = coalesce(original_due, due_date), due_date = p_date,
        decision = null, delegated_to = null, decided_on = public.kl_today(), updated_at = now()
    where id = p_id returning * into v_row;
  elsif p_decision = 'clear' then
    update public.milestones set decision = null, delegated_to = null, decided_on = null, updated_at = now()
    where id = p_id returning * into v_row;
  else
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  return v_row;
end
$$;

revoke execute on function public.decide_milestone(uuid, text, date, text) from public, anon;
grant execute on function public.decide_milestone(uuid, text, date, text) to authenticated;
