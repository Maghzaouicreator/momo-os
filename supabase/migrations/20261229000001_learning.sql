-- Learning overnight: what the person opens, and what a night's look at it taught Momo.
-- Both stay on their own server. Nothing here leaves it except to their own Claude.

-- One row per screen per day: enough to see what they use and what they leave alone.
create table public.screen_visits (
  day date not null,
  screen text not null check (screen in ('today', 'calendar', 'commitments', 'growth', 'people', 'money')),
  visits int not null default 1,
  primary key (day, screen)
);
alter table public.screen_visits enable row level security;
create policy "owner has full access" on public.screen_visits
  for all to authenticated using (true) with check (true);

create function public.app_saw(p_screen text) returns void
language sql set search_path = public as $$
  insert into screen_visits (day, screen) values (local_today(), p_screen)
  on conflict (day, screen) do update set visits = screen_visits.visits + 1;
$$;
grant execute on function public.app_saw(text) to authenticated;

-- At most one a night. Dropped = they said it's not true: never followed, never learned again.
create table public.learnings (
  id uuid primary key default gen_random_uuid(),
  learned_on date not null unique default public.local_today(),
  noticed text not null check (length(trim(noticed)) between 1 and 200),
  change text not null check (length(trim(change)) between 1 and 200),
  dropped_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.learnings enable row level security;
create policy "owner has full access" on public.learnings
  for all to authenticated using (true) with check (true);

create function public.app_drop_learning(p_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  l_before learnings;
  l_after learnings;
  ev uuid;
begin
  select * into l_before from learnings where id = p_id for update;
  if not found then raise exception 'No learning %', p_id; end if;
  update learnings set dropped_at = coalesce(dropped_at, now()) where id = p_id returning * into l_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'learnings', p_id::text, to_jsonb(l_before), to_jsonb(l_after), 'Not true: ' || l_before.noticed, 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev, 'summary', 'Forgotten');
end;
$$;
grant execute on function public.app_drop_learning(uuid) to authenticated;
