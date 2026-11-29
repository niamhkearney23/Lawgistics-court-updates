-- Matters, fee milestones and the per-lawyer weekly target.
--
-- A matter is a file with an iManage matter number. Its fee agreement is split
-- into milestones: each has a description, a due date (from Core Matter), a fee
-- amount (from the fee agreement) and a completed date. A milestone's fee counts
-- as earned in the week it is completed. A milestone with a fee of 0 is a plain
-- deadline.
--
-- Lawyers can read only the matters they own. Admin reads and writes everything.
-- Lawyers complete milestones through complete_milestone(); they never write the
-- tables directly.

-- ---------------------------------------------------------------------------
-- Weekly target, set by admin per lawyer (and effective-dated with the rest)
-- ---------------------------------------------------------------------------

alter table public.lawyer_settings add column weekly_target numeric(10, 2);

-- Existing rows keep the target they already implied: (10 x block value) - weekly cost.
update public.lawyer_settings
set weekly_target = greatest((10 * block_value) - weekly_cost, 0)
where weekly_target is null;

alter table public.lawyer_settings alter column weekly_target set default 10000;
alter table public.lawyer_settings alter column weekly_target set not null;
alter table public.lawyer_settings add constraint lawyer_settings_target_check check (weekly_target >= 0);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Matter numbers are compared ignoring case and spaces.
create function public.norm_matter(p text) returns text
language sql immutable
as $$ select upper(regexp_replace(btrim(coalesce(p, '')), '\s+', '', 'g')) $$;

create table public.matters (
  id uuid primary key default gen_random_uuid(),
  matter_no text not null check (length(btrim(matter_no)) between 1 and 40),
  title text not null default '' check (length(title) <= 200),
  client text check (client is null or length(client) <= 200),
  lawyer_id uuid references public.profiles (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'closed')),
  -- The fee agreement: the uploaded PDF (kept in private storage) and where it lives in iManage.
  fee_file_path text,
  fee_file_name text,
  imanage_ref text check (imanage_ref is null or length(imanage_ref) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index matters_matter_no_key on public.matters (public.norm_matter(matter_no));
create index matters_lawyer_idx on public.matters (lawyer_id);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  matter_id uuid not null references public.matters (id) on delete cascade,
  description text not null check (length(btrim(description)) between 1 and 200),
  due_date date,
  fee_amount numeric(12, 2) not null default 0 check (fee_amount >= 0),
  completed_on date,
  completed_by uuid references public.profiles (id) on delete set null,
  source text not null default 'manual' check (source in ('manual', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Re-importing the same Core Matter export must not duplicate rows.
create unique index milestones_no_duplicates
  on public.milestones (matter_id, coalesce(due_date, date '0001-01-01'), lower(btrim(description)));
create index milestones_matter_idx on public.milestones (matter_id);
create index milestones_due_idx on public.milestones (due_date);
create index milestones_completed_idx on public.milestones (completed_on);

-- Audit log of every change to a milestone, because completions are what the
-- weekly figure is built from.
create table public.milestone_events (
  id bigint generated always as identity primary key,
  milestone_id uuid not null,
  matter_id uuid,
  actor_id uuid,
  action text not null,
  old_row jsonb,
  new_row jsonb,
  created_at timestamptz not null default now()
);
create index milestone_events_milestone_idx on public.milestone_events (milestone_id, created_at desc);

create function public.log_milestone_event() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_action text;
  v_row public.milestones;
begin
  if tg_op = 'DELETE' then
    v_row := old;
    v_action := 'deleted';
  elsif tg_op = 'INSERT' then
    v_row := new;
    v_action := case when new.source = 'import' then 'imported' else 'added' end;
  else
    v_row := new;
    v_action := case
      when old.completed_on is null and new.completed_on is not null then 'completed'
      when old.completed_on is not null and new.completed_on is null then 'reopened'
      else 'edited'
    end;
  end if;
  insert into public.milestone_events (milestone_id, matter_id, actor_id, action, old_row, new_row)
  values (v_row.id, v_row.matter_id, auth.uid(), v_action,
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  return v_row;
end
$$;

create trigger milestones_audit
after insert or update or delete on public.milestones
for each row execute function public.log_milestone_event();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.matters enable row level security;
alter table public.milestones enable row level security;
alter table public.milestone_events enable row level security;

create policy matters_select on public.matters
  for select to authenticated
  using ((lawyer_id = auth.uid() and public.is_active_user()) or public.is_admin());

create policy matters_admin_insert on public.matters
  for insert to authenticated with check (public.is_admin());
create policy matters_admin_update on public.matters
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy matters_admin_delete on public.matters
  for delete to authenticated using (public.is_admin());

create policy milestones_select on public.milestones
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.matters m
      where m.id = milestones.matter_id and m.lawyer_id = auth.uid() and public.is_active_user()
    )
  );

create policy milestones_admin_insert on public.milestones
  for insert to authenticated with check (public.is_admin());
create policy milestones_admin_update on public.milestones
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy milestones_admin_delete on public.milestones
  for delete to authenticated using (public.is_admin());

create policy milestone_events_admin_select on public.milestone_events
  for select to authenticated using (public.is_admin());

revoke all on public.matters, public.milestones, public.milestone_events from anon;
revoke insert, update, delete, truncate on public.milestone_events from authenticated;

-- ---------------------------------------------------------------------------
-- Completing a milestone
-- ---------------------------------------------------------------------------

-- The owning lawyer (or admin) marks a milestone complete as of today in
-- Kuala Lumpur. A lawyer may undo it on the same day; after that only the admin
-- can reopen it, so a week's earned figure cannot drift quietly.
create function public.complete_milestone(p_id uuid, p_done boolean default true) returns public.milestones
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

  if p_done then
    if v_row.completed_on is not null then
      return v_row;
    end if;
    update public.milestones
    set completed_on = public.kl_today(), completed_by = v_uid, updated_at = now()
    where id = p_id returning * into v_row;
  else
    if v_row.completed_on is null then
      return v_row;
    end if;
    if not public.is_admin() and v_row.completed_on <> public.kl_today() then
      raise exception 'Only the admin can reopen a milestone completed on an earlier day.' using errcode = '42501';
    end if;
    update public.milestones
    set completed_on = null, completed_by = null, updated_at = now()
    where id = p_id returning * into v_row;
  end if;
  return v_row;
end
$$;

revoke execute on function public.complete_milestone(uuid, boolean) from public, anon;
grant execute on function public.complete_milestone(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Private storage for fee agreement PDFs
-- ---------------------------------------------------------------------------

-- Uploads and downloads go through the server with the service role after an
-- access check, so the bucket has no policies and is not readable from the browser.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('fee-agreements', 'fee-agreements', false, 5242880, array['application/pdf'])
    on conflict (id) do nothing;
  end if;
end
$$;
