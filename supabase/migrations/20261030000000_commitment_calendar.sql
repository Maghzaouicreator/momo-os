-- Momo OS · commitments on the calendar.
-- A commitment can carry a weekly pattern; Momo OS keeps the next weeks of
-- calendar blocks for it. A block they moved or cancelled stays as they left it,
-- because each block remembers the slot (date) it was made for.

alter table public.commitments
  -- [{"days": ["mon","thu","fri"], "time": "12:00", "minutes": 60, "every": 1,
  --   "anchor": "2026-10-26", "location": null}]
  add column schedule jsonb;

alter table public.events
  add column commitment_id uuid references public.commitments (id) on delete set null,
  add column slot_date date; -- the day this block was planned for

create unique index events_commitment_slot_idx on public.events (commitment_id, slot_date)
  where commitment_id is not null;

-- Creates the missing blocks for the next p_weeks weeks. Idempotent: a slot
-- that already has a block (moved, edited or cancelled) is never recreated.
create function public.plan_commitment_events(p_weeks int default 4) returns int
language plpgsql set search_path = public as $$
declare
  c commitments;
  pat jsonb;
  d date;
  tz text := (select timezone from profile where id = 1);
  today date := local_today();
  every int;
  anchor date;
  starts timestamptz;
  made int := 0;
  day_keys text[] := array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
begin
  for c in select * from commitments where active and schedule is not null loop
    for pat in select * from jsonb_array_elements(c.schedule) loop
      every := greatest(coalesce((pat->>'every')::int, 1), 1);
      anchor := coalesce((pat->>'anchor')::date, date_trunc('week', today)::date);
      for d in select generate_series(today, today + p_weeks * 7, interval '1 day')::date loop
        continue when d < anchor;
        continue when not (pat->'days' ? day_keys[extract(isodow from d)::int]);
        -- every N weeks, counted from the anchor's week
        continue when ((date_trunc('week', d)::date - date_trunc('week', anchor)::date) / 7) % every <> 0;
        starts := (d + (pat->>'time')::time) at time zone tz;
        continue when starts <= now();
        continue when exists (select 1 from events where commitment_id = c.id and slot_date = d);
        insert into events (title, starts_at, ends_at, location, commitment_id, slot_date, notes)
        values (c.title, starts, starts + make_interval(mins => coalesce((pat->>'minutes')::int, 60)),
          nullif(pat->>'location', ''), c.id, d, 'From your commitment');
        made := made + 1;
      end loop;
    end loop;
  end loop;
  return made;
end;
$$;

revoke execute on function public.plan_commitment_events(int) from public, anon, authenticated;

-- A new pattern, a pause or a resume replaces future blocks they never touched.
create function public.commitments_replan() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.schedule is distinct from old.schedule or new.active is distinct from old.active then
    delete from events
    where commitment_id = new.id and starts_at > now() and updated_at = created_at;
  end if;
  return new;
end;
$$;

create trigger commitments_replan after update on public.commitments
  for each row execute function public.commitments_replan();

-- "Starts in 15 min" pushes for blocks without a place.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('brief', 'checkin', 'nudge', 'test', 'leave_soon', 'leave_now', 'event_soon'));

-- Expose the link to the commitment in the calendar view (new columns go at the end).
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
  e.commitment_id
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
where e.status = 'confirmed' and pr.id = 1;
