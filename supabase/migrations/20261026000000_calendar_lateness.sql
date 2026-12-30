-- Momo OS · calendar and lateness buffer
-- Momo OS keeps its own calendar. Every event with a place gets a leave-by
-- time that aims to arrive early, push alerts before it, and a morning
-- Shortcut that turns today's leave times into iPhone alarms.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

alter table public.profile
  add column arrive_early_minutes smallint not null default 20 check (arrive_early_minutes between 0 and 60),
  -- Used when an event's location doesn't match a saved place.
  add column default_travel_minutes smallint not null default 30 check (default_travel_minutes between 0 and 240);

alter table public.places add column updated_at timestamptz not null default now();
create trigger touch_updated_at before update on public.places
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text,                 -- free text: "Dentist on Saint-Denis", "Office", an address
  place_id uuid references public.places (id) on delete set null,
  travel_minutes int check (travel_minutes >= 0), -- override for this event only
  notes text,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ends_after_start check (ends_at is null or ends_at >= starts_at)
);

create index events_starts_idx on public.events (starts_at) where status = 'confirmed';

create trigger touch_updated_at before update on public.events
  for each row execute function public.touch_updated_at();

alter table public.events enable row level security;
create policy "owner has full access" on public.events
  for all to authenticated using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Leave-by: every confirmed event, its place, travel time and when to leave.
-- Place match: the event's place, else a saved place whose name or address
-- appears in the location text (longest name wins). Unknown locations use the
-- default travel time and are flagged as estimated. Online meetings, all-day
-- events and events at home have no leave-by.
-- ---------------------------------------------------------------------------

create view public.event_schedule with (security_invoker = true) as
select
  e.id,
  e.title,
  e.starts_at,
  e.ends_at,
  e.all_day,
  e.location,
  e.notes,
  p.id as place_id,
  p.name as place_name,
  t.travel_minutes,
  t.travel_minutes is not null and e.travel_minutes is null and p.id is null as travel_estimated,
  case when t.travel_minutes > 0
    then e.starts_at - make_interval(mins => t.travel_minutes + pr.arrive_early_minutes)
  end as leave_at
from public.events e
cross join public.profile pr
left join lateral (
  select pl.* from public.places pl
  where pl.id = e.place_id
     or (e.place_id is null and e.location is not null and (
          lower(e.location) like '%' || lower(pl.name) || '%'
          or (pl.address is not null and length(pl.address) > 4
              and lower(e.location) like '%' || lower(pl.address) || '%')))
  order by (pl.id = e.place_id) desc, length(pl.name) desc
  limit 1
) p on true
cross join lateral (
  select case
    when e.all_day then null
    when e.location is null and p.id is null then null
    when e.location ~* '(zoom\.us|meet\.google|teams\.microsoft|webex|https?://)' then null
    else coalesce(e.travel_minutes, p.travel_minutes, pr.default_travel_minutes)
  end as travel_minutes
) t
where e.status = 'confirmed' and pr.id = 1;

-- ---------------------------------------------------------------------------
-- App actions for events, logged for Undo.
-- ---------------------------------------------------------------------------

create function public.app_save_event(
  p_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_all_day boolean default false,
  p_location text default null,
  p_notes text default null
) returns jsonb
language plpgsql set search_path = public as $$
declare
  e_before events;
  e_after events;
  ev uuid;
  msg text;
  when_text text;
begin
  when_text := to_char(p_starts_at at time zone (select timezone from profile where id = 1),
    case when p_all_day then 'Dy Mon FMDD' else 'Dy Mon FMDD, FMHH12:MI am' end);

  if p_id is null then
    insert into events (title, starts_at, ends_at, all_day, location, notes)
    values (p_title, p_starts_at, p_ends_at, p_all_day, nullif(trim(p_location), ''), nullif(trim(p_notes), ''))
    returning * into e_after;
    msg := 'New event: ' || p_title || ', ' || when_text;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('insert', 'events', e_after.id::text, null, to_jsonb(e_after), msg, 'app') returning id into ev;
  else
    select * into e_before from events where id = p_id for update;
    if not found then raise exception 'No event %', p_id; end if;
    update events set title = p_title, starts_at = p_starts_at, ends_at = p_ends_at, all_day = p_all_day,
      location = nullif(trim(p_location), ''), notes = nullif(trim(p_notes), ''),
      -- a new location means a new place match
      place_id = case when nullif(trim(p_location), '') is distinct from e_before.location then null else place_id end
    where id = p_id returning * into e_after;
    msg := 'Updated event: ' || p_title || ', ' || when_text;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('update', 'events', p_id::text, to_jsonb(e_before), to_jsonb(e_after), msg, 'app') returning id into ev;
  end if;

  return jsonb_build_object('event_id', ev, 'summary', msg, 'id', e_after.id);
end;
$$;

create function public.app_cancel_event(p_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  e_before events;
  e_after events;
  ev uuid;
  msg text;
begin
  select * into e_before from events where id = p_id for update;
  if not found then raise exception 'No event %', p_id; end if;
  update events set status = 'cancelled' where id = p_id returning * into e_after;
  msg := 'Cancelled ' || e_before.title;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'events', p_id::text, to_jsonb(e_before), to_jsonb(e_after), msg, 'app') returning id into ev;
  return jsonb_build_object('event_id', ev, 'summary', msg);
end;
$$;

grant execute on function public.app_save_event(uuid, text, timestamptz, timestamptz, boolean, text, text) to authenticated;
grant execute on function public.app_cancel_event(uuid) to authenticated;

-- Undo: any data table with an id can be undone (events included), except the
-- logs themselves. Same body as before otherwise.
create or replace function public.undo_event(p_event_id uuid) returns jsonb
language plpgsql set search_path = public, extensions as $$
declare
  e events_log;
  current_row jsonb;
  cols text;
  set_list text;
  undo_id uuid;
begin
  select * into e from events_log where id = p_event_id for update;
  if not found then
    raise exception 'No logged action with id %', p_event_id;
  end if;
  if e.action = 'undo' then
    raise exception 'Can''t undo an undo; fix it with a new change instead';
  end if;
  if e.undone_at is not null then
    raise exception 'This action was already undone at %', e.undone_at;
  end if;
  if e.table_name in ('events_log', 'notifications', 'push_subscriptions', 'alarm_runs')
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = e.table_name and column_name = 'id'
     ) then
    raise exception 'Table % can''t be undone', e.table_name;
  end if;

  execute format('select to_jsonb(t) from %I t where id::text = $1', e.table_name)
    into current_row using e.record_id;

  select string_agg(format('%I', column_name), ', '),
         string_agg(format('%1$I = r.%1$I', column_name), ', ')
    into cols, set_list
  from information_schema.columns
  where table_schema = 'public' and table_name = e.table_name
    and is_generated = 'NEVER' and column_name <> 'id';

  if e.before is null then
    execute format('delete from %I where id::text = $1', e.table_name) using e.record_id;
  elsif current_row is null then
    execute format(
      'insert into %1$I (id, %2$s) select id, %2$s from jsonb_populate_record(null::%1$I, $1)',
      e.table_name, cols) using e.before;
  else
    execute format(
      'update %1$I t set %2$s from jsonb_populate_record(null::%1$I, $1) r where t.id::text = $2',
      e.table_name, set_list) using e.before, e.record_id;
  end if;

  update events_log set undone_at = now() where id = e.id;

  insert into events_log (action, table_name, record_id, before, after, summary, undo_of, source)
  values ('undo', e.table_name, e.record_id, current_row, e.before, 'Undid: ' || e.summary, e.id,
    case when auth.role() = 'authenticated' then 'app' else 'agent' end)
  returning id into undo_id;

  return jsonb_build_object('undone', e.summary, 'undo_event_id', undo_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Alarm Shortcut: one row per morning run, so Settings can show "last ran"
-- and Today can say "Alarm set".
-- ---------------------------------------------------------------------------

create table public.alarm_runs (
  id uuid primary key default gen_random_uuid(),
  local_date date not null,
  alarms jsonb not null default '[]', -- [{"event_id": "...", "time": "08:40", "label": "..."}]
  ran_at timestamptz not null default now()
);

alter table public.alarm_runs enable row level security;
create policy "owner has full access" on public.alarm_runs
  for all to authenticated using (true) with check (true);

-- Leave-by pushes.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('brief', 'checkin', 'nudge', 'test', 'leave_soon', 'leave_now'));

alter publication supabase_realtime add table public.events;
