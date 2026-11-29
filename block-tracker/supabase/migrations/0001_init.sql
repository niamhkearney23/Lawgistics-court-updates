-- Block tracker: schema, row level security and write functions.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
-- All "today" logic uses Asia/Kuala_Lumpur.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  role text not null default 'lawyer' check (role in ('lawyer', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Money settings are effective-dated so past weeks keep the figures they ran on.
-- A week uses the latest row whose effective_from is on or before its Monday.
create table public.lawyer_settings (
  lawyer_id uuid not null references public.profiles (id) on delete cascade,
  effective_from date not null check (extract(isodow from effective_from) = 1),
  block_value numeric(10, 2) not null check (block_value >= 0),
  weekly_cost numeric(10, 2) not null check (weekly_cost >= 0),
  share_percent numeric(5, 2) check (share_percent is null or (share_percent >= 0 and share_percent <= 100)),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (lawyer_id, effective_from)
);

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  lawyer_id uuid not null references public.profiles (id) on delete cascade,
  block_date date not null check (extract(isodow from block_date) between 1 and 5),
  slot text not null check (slot in ('AM', 'PM')),
  week_start date generated always as
    (block_date - (extract(isodow from block_date)::int - 1)) stored,
  planned_matter text check (planned_matter is null or length(planned_matter) between 1 and 40),
  confirmed_matter text check (confirmed_matter is null or length(confirmed_matter) between 1 and 40),
  confirmed_at timestamptz,
  is_late boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (lawyer_id, block_date, slot),
  -- A block is either unconfirmed (no matter, no timestamp, not late) or confirmed with a matter.
  check (
    (confirmed_at is null and confirmed_matter is null and not is_late)
    or (confirmed_at is not null and confirmed_matter is not null)
  )
);

create index blocks_lawyer_week_idx on public.blocks (lawyer_id, week_start);
create index blocks_week_idx on public.blocks (week_start);

-- Append-only audit log, written by trigger.
create table public.block_events (
  id bigint generated always as identity primary key,
  block_id uuid not null,
  lawyer_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid,
  action text not null,
  old_row jsonb,
  new_row jsonb,
  created_at timestamptz not null default now()
);

create index block_events_lawyer_idx on public.block_events (lawyer_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function public.kl_now() returns timestamp
language sql stable
as $$ select now() at time zone 'Asia/Kuala_Lumpur' $$;

create function public.kl_today() returns date
language sql stable
as $$ select (now() at time zone 'Asia/Kuala_Lumpur')::date $$;

-- Security definer so it can be used inside policies on profiles without recursion.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and active
  )
$$;

create function public.is_active_user() returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and active
  )
$$;

create function public.clean_matter(p text) returns text
language sql immutable
as $$ select nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '') $$;

-- ---------------------------------------------------------------------------
-- Audit trigger
-- ---------------------------------------------------------------------------

create function public.log_block_event() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := case
      when auth.uid() is distinct from new.lawyer_id then 'admin_correction'
      when new.confirmed_at is not null then 'confirmed'
      else 'planned'
    end;
    insert into public.block_events (block_id, lawyer_id, actor_id, action, old_row, new_row)
    values (new.id, new.lawyer_id, auth.uid(), v_action, null, to_jsonb(new));
  else
    v_action := case
      when auth.uid() is distinct from new.lawyer_id then 'admin_correction'
      when old.confirmed_at is null and new.confirmed_at is not null then 'confirmed'
      when old.confirmed_at is not null and new.confirmed_at is not null then 'confirmation_changed'
      else 'plan_changed'
    end;
    insert into public.block_events (block_id, lawyer_id, actor_id, action, old_row, new_row)
    values (new.id, new.lawyer_id, auth.uid(), v_action, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end
$$;

create trigger blocks_audit
after insert or update on public.blocks
for each row execute function public.log_block_event();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.lawyer_settings enable row level security;
alter table public.blocks enable row level security;
alter table public.block_events enable row level security;

-- profiles: read own row; admin reads and updates all. Rows are created by the
-- server with the service role when an admin creates an account.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- lawyer_settings: read own rows; admin reads and writes all.
create policy settings_select on public.lawyer_settings
  for select to authenticated
  using ((lawyer_id = auth.uid() and public.is_active_user()) or public.is_admin());

create policy settings_admin_insert on public.lawyer_settings
  for insert to authenticated
  with check (public.is_admin());

create policy settings_admin_update on public.lawyer_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy settings_admin_delete on public.lawyer_settings
  for delete to authenticated
  using (public.is_admin());

-- blocks: read own rows; admin reads all. There are deliberately no insert,
-- update or delete policies: every write goes through the functions below,
-- which stamp server time and decide the late flag.
create policy blocks_select on public.blocks
  for select to authenticated
  using ((lawyer_id = auth.uid() and public.is_active_user()) or public.is_admin());

-- block_events: read own; admin reads all. No client writes.
create policy block_events_select on public.block_events
  for select to authenticated
  using ((lawyer_id = auth.uid() and public.is_active_user()) or public.is_admin());

revoke all on public.profiles, public.lawyer_settings, public.blocks, public.block_events from anon;
revoke insert, update, delete, truncate on public.blocks, public.block_events from authenticated;
revoke insert, delete, truncate on public.profiles from authenticated;

-- ---------------------------------------------------------------------------
-- Write functions
-- ---------------------------------------------------------------------------

-- Check-in opens at 12:00 for the AM block and 17:00 for the PM block.
create function public.block_opens_at(p_date date, p_slot text) returns timestamp
language sql immutable
as $$
  select p_date + case when p_slot = 'AM' then time '12:00' else time '17:00' end
$$;

-- Lawyer: set or clear the planned matter for one of their own blocks.
-- Allowed for today or later, and only while the block is unconfirmed.
create function public.set_plan(p_date date, p_slot text, p_matter text) returns public.blocks
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_matter text := public.clean_matter(p_matter);
  v_row public.blocks;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if p_slot not in ('AM', 'PM') or extract(isodow from p_date) > 5 then
    raise exception 'Blocks run Monday to Friday, AM and PM.' using errcode = '22023';
  end if;
  if p_date < public.kl_today() then
    raise exception 'Past blocks cannot be re-planned.' using errcode = '22023';
  end if;
  if length(v_matter) > 40 then
    raise exception 'Matter number is too long.' using errcode = '22023';
  end if;

  select * into v_row from public.blocks
  where lawyer_id = v_uid and block_date = p_date and slot = p_slot
  for update;

  if found then
    if v_row.confirmed_at is not null then
      raise exception 'This block is already confirmed.' using errcode = '22023';
    end if;
    if v_row.planned_matter is not distinct from v_matter then
      return v_row;
    end if;
    update public.blocks set planned_matter = v_matter, updated_at = now()
    where id = v_row.id returning * into v_row;
  elsif v_matter is not null then
    insert into public.blocks (lawyer_id, block_date, slot, planned_matter)
    values (v_uid, p_date, p_slot, v_matter)
    returning * into v_row;
  end if;
  return v_row;
end
$$;

-- Lawyer: confirm one of their own blocks. p_matter null means "as planned".
-- Server time decides whether the confirmation is late (after the end of the
-- block's day in Kuala Lumpur). The matter can still be changed on the same day.
create function public.confirm_block(p_date date, p_slot text, p_matter text default null) returns public.blocks
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_matter text := public.clean_matter(p_matter);
  v_row public.blocks;
  v_late boolean := p_date < public.kl_today();
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if p_slot not in ('AM', 'PM') or extract(isodow from p_date) > 5 then
    raise exception 'Blocks run Monday to Friday, AM and PM.' using errcode = '22023';
  end if;
  if public.kl_now() < public.block_opens_at(p_date, p_slot) then
    raise exception 'Check-in for this block is not open yet.' using errcode = '22023';
  end if;
  if length(v_matter) > 40 then
    raise exception 'Matter number is too long.' using errcode = '22023';
  end if;

  select * into v_row from public.blocks
  where lawyer_id = v_uid and block_date = p_date and slot = p_slot
  for update;

  if found then
    v_matter := coalesce(v_matter, v_row.confirmed_matter, v_row.planned_matter);
    if v_matter is null then
      raise exception 'Enter the matter number you worked on.' using errcode = '22023';
    end if;
    if v_row.confirmed_at is not null then
      if v_late then
        raise exception 'This block is already confirmed. Ask the admin to correct it.' using errcode = '22023';
      end if;
      update public.blocks set confirmed_matter = v_matter, updated_at = now()
      where id = v_row.id returning * into v_row;
    else
      update public.blocks
      set confirmed_matter = v_matter, confirmed_at = now(), is_late = v_late, updated_at = now()
      where id = v_row.id returning * into v_row;
    end if;
  else
    if v_matter is null then
      raise exception 'Enter the matter number you worked on.' using errcode = '22023';
    end if;
    insert into public.blocks (lawyer_id, block_date, slot, confirmed_matter, confirmed_at, is_late)
    values (v_uid, p_date, p_slot, v_matter, now(), v_late)
    returning * into v_row;
  end if;
  return v_row;
end
$$;

-- Admin: correct any block. p_status is 'unconfirmed', 'confirmed' or 'late'.
create function public.admin_update_block(
  p_lawyer uuid,
  p_date date,
  p_slot text,
  p_planned text,
  p_confirmed text,
  p_status text
) returns public.blocks
language plpgsql security definer set search_path = public
as $$
declare
  v_planned text := public.clean_matter(p_planned);
  v_confirmed text := public.clean_matter(p_confirmed);
  v_row public.blocks;
begin
  if not public.is_admin() then
    raise exception 'Admin only.' using errcode = '42501';
  end if;
  if p_slot not in ('AM', 'PM') or extract(isodow from p_date) > 5 then
    raise exception 'Blocks run Monday to Friday, AM and PM.' using errcode = '22023';
  end if;
  if p_status not in ('unconfirmed', 'confirmed', 'late') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  if length(v_planned) > 40 or length(v_confirmed) > 40 then
    raise exception 'Matter number is too long.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_lawyer and role = 'lawyer') then
    raise exception 'Unknown lawyer.' using errcode = '22023';
  end if;

  if p_status = 'unconfirmed' then
    v_confirmed := null;
  else
    v_confirmed := coalesce(v_confirmed, v_planned);
    if v_confirmed is null then
      raise exception 'A confirmed block needs a matter number.' using errcode = '22023';
    end if;
  end if;

  select * into v_row from public.blocks
  where lawyer_id = p_lawyer and block_date = p_date and slot = p_slot
  for update;

  if found then
    update public.blocks set
      planned_matter = v_planned,
      confirmed_matter = v_confirmed,
      confirmed_at = case when p_status = 'unconfirmed' then null else coalesce(v_row.confirmed_at, now()) end,
      is_late = (p_status = 'late'),
      updated_at = now()
    where id = v_row.id returning * into v_row;
  elsif v_planned is not null or v_confirmed is not null then
    insert into public.blocks (lawyer_id, block_date, slot, planned_matter, confirmed_matter, confirmed_at, is_late)
    values (
      p_lawyer, p_date, p_slot, v_planned, v_confirmed,
      case when p_status = 'unconfirmed' then null else now() end,
      p_status = 'late'
    )
    returning * into v_row;
  end if;
  return v_row;
end
$$;

revoke execute on function
  public.set_plan(date, text, text),
  public.confirm_block(date, text, text),
  public.admin_update_block(uuid, date, text, text, text, text),
  public.is_admin(),
  public.is_active_user()
from public, anon;

grant execute on function
  public.set_plan(date, text, text),
  public.confirm_block(date, text, text),
  public.admin_update_block(uuid, date, text, text, text, text),
  public.is_admin(),
  public.is_active_user()
to authenticated;
