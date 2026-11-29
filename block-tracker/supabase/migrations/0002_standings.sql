-- Standings: a deliberately narrow view across lawyers.
--
-- Lawyers can only read their own rows (see 0001). A friendly firm leaderboard
-- needs to compare counts, so this function exposes exactly three things per
-- active lawyer and nothing else:
--   * their name
--   * how many of the week's 10 blocks they confirmed on the day
--   * their streak of consecutive perfect weeks (all 10 blocks confirmed on the day)
-- No money, no matter numbers, and no missed or late detail is returned.
-- Any signed-in, active user may call it.

create function public.standings(p_week date)
returns table (lawyer_id uuid, display_name text, on_time integer, streak_weeks integer)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_active_user() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if p_week is null or extract(isodow from p_week) <> 1 then
    raise exception 'Week must start on a Monday.' using errcode = '22023';
  end if;

  return query
  with recursive
  lawyers as (
    select p.id, p.display_name from public.profiles p
    where p.role = 'lawyer' and p.active
  ),
  perfect as (
    select b.lawyer_id, b.week_start
    from public.blocks b
    group by b.lawyer_id, b.week_start
    having count(*) filter (where b.confirmed_at is not null and not b.is_late) = 10
  ),
  -- Walk back one week at a time from the week before p_week while weeks are perfect.
  chain (lawyer_id, wk, n) as (
    select l.id, p_week - 7, 0 from lawyers l
    union all
    select c.lawyer_id, c.wk - 7, c.n + 1
    from chain c
    where exists (select 1 from perfect pf where pf.lawyer_id = c.lawyer_id and pf.week_start = c.wk)
  ),
  prior as (
    select c.lawyer_id, max(c.n) as n from chain c group by c.lawyer_id
  ),
  this_week as (
    select b.lawyer_id, count(*) filter (where b.confirmed_at is not null and not b.is_late)::int as on_time
    from public.blocks b
    where b.week_start = p_week
    group by b.lawyer_id
  )
  select
    l.id,
    l.display_name,
    coalesce(t.on_time, 0),
    (coalesce(pr.n, 0) + case when coalesce(t.on_time, 0) = 10 then 1 else 0 end)::int
  from lawyers l
  left join this_week t on t.lawyer_id = l.id
  left join prior pr on pr.lawyer_id = l.id
  order by coalesce(t.on_time, 0) desc, l.display_name;
end
$$;

revoke execute on function public.standings(date) from public, anon;
grant execute on function public.standings(date) to authenticated;
