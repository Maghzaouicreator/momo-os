-- Momo OS · People: the card on Today.
-- It shows only when something applies, 4 rows at most, in this order:
--   1. a meeting today with someone they know
--   2. a thread due today or in the next 3 days
--   3. a birthday within 7 days (14 while no gift is bought) for family, friends and inner people
--   4. reach out: inner or close people past their rhythm, 2 a day at most, most overdue first.
--      The day's picks stay the same all day; someone shown rests for 3 days after.
-- One person appears once, on their most urgent row.

create function public.app_people_today() returns jsonb
language plpgsql set search_path = public as $$
declare
  today date := local_today();
  tz text := (select timezone from profile where id = 1);
  rows jsonb := '[]';
  seen uuid[] := '{}';
  r record;
  picks uuid[] := '{}';
begin
  -- 1. Meetings today that haven't ended (an hour's grace).
  for r in
    select s.id, s.display_title, s.starts_at, e.person_ids
    from event_schedule s join events e on e.id = s.id
    where cardinality(e.person_ids) > 0 and e.status = 'confirmed'
      and (s.starts_at at time zone tz)::date = today
      and coalesce(s.ends_at, s.starts_at) + interval '1 hour' > now()
    order by s.starts_at
  loop
    exit when jsonb_array_length(rows) >= 4;
    rows := rows || jsonb_build_object(
      'kind', 'meeting', 'id', r.id, 'title', r.display_title, 'starts_at', r.starts_at,
      'person_id', r.person_ids[1],
      'names', (select jsonb_agg(p.name order by array_position(r.person_ids, p.id)) from people p where p.id = any (r.person_ids)));
    seen := seen || r.person_ids;
  end loop;

  -- 2. Threads due soon.
  for r in
    select t.id, t.title, t.due_on, p.id as person_id, p.name
    from threads t join people p on p.id = t.person_id
    where t.status = 'open' and t.due_on between today and today + 3 and not (p.id = any (seen))
    order by t.due_on, t.created_at
  loop
    exit when jsonb_array_length(rows) >= 4;
    continue when r.person_id = any (seen); -- one row per person
    rows := rows || jsonb_build_object('kind', 'thread', 'id', r.id, 'title', r.title, 'due_on', r.due_on,
      'person_id', r.person_id, 'name', r.name);
    seen := seen || r.person_id;
  end loop;

  -- 3. Birthdays, with where the gift stands.
  for r in
    select s.id as person_id, s.name, s.relationship, s.birthday_in_days, g.gift
    from people_status s
    join people p on p.id = s.id
    cross join lateral (
      select case
        when exists (select 1 from gifts x where x.person_id = s.id and x.status = 'bought') then 'bought'
        when exists (select 1 from gifts x where x.person_id = s.id and x.status = 'given' and x.given_at > now() - interval '60 days') then 'given'
        when exists (select 1 from gifts x where x.person_id = s.id and x.status = 'idea') then 'idea'
        else 'none'
      end as gift
    ) g
    where (p.circle in ('family', 'friend') or p.closeness = 'inner')
      and s.birthday_in_days <= case when g.gift in ('bought', 'given') then 7 else 14 end
      and not (s.id = any (seen))
    order by s.birthday_in_days, s.name
  loop
    exit when jsonb_array_length(rows) >= 4;
    rows := rows || jsonb_build_object('kind', 'birthday', 'person_id', r.person_id, 'name', r.name,
      'relationship', r.relationship, 'in_days', r.birthday_in_days, 'gift', r.gift);
    seen := seen || r.person_id;
  end loop;

  -- 4. Reach out: today's picks first (stable through the day), then the most overdue who
  --    haven't been shown in the last 3 days.
  for r in
    select s.id as person_id, s.name, s.last_contact_on, s.overdue_days, s.last_nudged_on
    from people_status s
    join people p on p.id = s.id
    where p.closeness in ('inner', 'close') and s.overdue_days > 0 and not (s.id = any (seen))
      and (s.last_nudged_on is null or s.last_nudged_on = today or s.last_nudged_on <= today - 3)
    order by (s.last_nudged_on = today) desc nulls last, s.overdue_days desc, s.name
    limit 2
  loop
    exit when jsonb_array_length(rows) >= 4;
    rows := rows || jsonb_build_object('kind', 'reach_out', 'person_id', r.person_id, 'name', r.name,
      'last_contact_on', r.last_contact_on);
    if r.last_nudged_on is distinct from today then picks := picks || r.person_id; end if;
  end loop;

  -- Remember who was asked about today. Bookkeeping, not a change they'd undo: not logged.
  if cardinality(picks) > 0 then
    update people set last_nudged_on = today where id = any (picks);
  end if;

  return rows;
end;
$$;

grant execute on function public.app_people_today() to authenticated;
