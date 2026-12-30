-- Momo OS · discreet mode.
-- A life area (goal), commitment, event or to-do can be private. Anything in a
-- private life area is private too. Private items show a neutral label they pick
-- ("Personal") on Today, the calendar, pushes and alarm labels; the real title
-- shows only after they tap.

alter table public.profile add column private_label text not null default 'Personal'
  check (length(trim(private_label)) between 1 and 40);
alter table public.goals add column private boolean not null default false;
alter table public.commitments add column private boolean not null default false;
alter table public.events add column private boolean not null default false;
alter table public.tasks add column private boolean not null default false;

-- New columns at the end: is_private (its own flag, its commitment's, or its
-- life area's), display_title (the label when private) and private (its own flag).
create or replace view public.event_schedule with (security_invoker = true) as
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
  t.travel_minutes is not null and t.source = 'default' as travel_estimated,
  case when t.travel_minutes > 0
    then e.starts_at - make_interval(mins => t.travel_minutes + pr.arrive_early_minutes)
  end as leave_at,
  coalesce(e.address, p.address) as address,
  t.source as travel_source,
  e.commitment_id,
  coalesce(e.goal_id, c.goal_id) as goal_id,
  priv.is_private,
  case when priv.is_private then pr.private_label else e.title end as display_title,
  e.private -- its own flag only (what the event sheet edits)
from public.events e
cross join public.profile pr
left join public.commitments c on c.id = e.commitment_id
left join public.goals g on g.id = coalesce(e.goal_id, c.goal_id)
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
  select
    case
      when e.all_day then null
      when e.location is null and p.id is null then null
      when e.location ~* '(zoom\.us|meet\.google|teams\.microsoft|webex|https?://)' then null
      when e.travel_minutes is not null then e.travel_minutes
      when p.id is not null then p.travel_minutes
      when e.transit_minutes is not null then e.transit_minutes
      else pr.default_travel_minutes
    end as travel_minutes,
    case
      when e.travel_minutes is not null then 'manual'
      when p.id is not null then 'place'
      when e.transit_minutes is not null then 'transit'
      else 'default'
    end as source
) t
cross join lateral (
  select e.private or coalesce(c.private, false) or coalesce(g.private, false) as is_private
) priv
where e.status = 'confirmed' and pr.id = 1;

-- The app's event save keeps the private flag (one more optional argument).
drop function public.app_save_event(uuid, text, timestamptz, timestamptz, boolean, text, text, uuid);

create function public.app_save_event(
  p_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_all_day boolean default false,
  p_location text default null,
  p_notes text default null,
  p_goal_id uuid default null,
  p_private boolean default false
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
    insert into events (title, starts_at, ends_at, all_day, location, notes, goal_id, private)
    values (p_title, p_starts_at, p_ends_at, p_all_day, nullif(trim(p_location), ''), nullif(trim(p_notes), ''),
      p_goal_id, p_private)
    returning * into e_after;
    msg := 'New event: ' || p_title || ', ' || when_text;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('insert', 'events', e_after.id::text, null, to_jsonb(e_after), msg, 'app') returning id into ev;
  else
    select * into e_before from events where id = p_id for update;
    if not found then raise exception 'No event %', p_id; end if;
    update events set title = p_title, starts_at = p_starts_at, ends_at = p_ends_at, all_day = p_all_day,
      location = nullif(trim(p_location), ''), notes = nullif(trim(p_notes), ''), goal_id = p_goal_id,
      private = p_private,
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

grant execute on function public.app_save_event(uuid, text, timestamptz, timestamptz, boolean, text, text, uuid, boolean)
  to authenticated;
