-- Momo OS · MVP iteration 1, smart travel time.
-- Each located event gets its real address and the public transit time from
-- home (Google Places + Routes), looked up once per change. Order of
-- precedence for travel time: the event's own override, a matching saved
-- place, the transit lookup, then the default estimate.

alter table public.events
  add column address text,
  add column transit_minutes int check (transit_minutes >= 0),
  add column travel_lookup_at timestamptz,   -- when the lookup ran (null = to do)
  add column travel_lookup_error text;

-- A changed location or start time means a new lookup.
create function public.events_reset_travel() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.location is distinct from old.location or new.starts_at is distinct from old.starts_at then
    new.address := null;
    new.transit_minutes := null;
    new.travel_lookup_at := null;
    new.travel_lookup_error := null;
  end if;
  return new;
end;
$$;

create trigger events_reset_travel before update on public.events
  for each row execute function public.events_reset_travel();

-- Same view, now aware of transit lookups; new columns are added at the end.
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
  t.source as travel_source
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
