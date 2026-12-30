-- Momo OS · Setup for a new person.
-- What onboarding saves (areas, what has been explained), a skill map for any
-- goal, and the in-app conversation with Claude.

-- ---------------------------------------------------------------------------
-- Onboarding
-- ---------------------------------------------------------------------------

alter table public.profile
  add column areas text[] not null default '{calendar,commitments,growth,people,money}'
    check (areas <@ '{calendar,commitments,growth,people,money}'::text[]),
  add column onboarded_at timestamptz,              -- null: the app opens on the four setup steps
  add column tips_seen text[] not null default '{}'; -- screens that have introduced themselves

create function public.app_finish_onboarding(
  p_name text, p_timezone text, p_wake time, p_checkin time, p_areas text[]
) returns void
language plpgsql set search_path = public as $$
begin
  if nullif(trim(p_name), '') is null then raise exception 'What should Momo call you?'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown timezone %', p_timezone;
  end if;
  update profile set name = trim(p_name), timezone = p_timezone, wake_time = p_wake, checkin_time = p_checkin,
    areas = p_areas, onboarded_at = coalesce(onboarded_at, now())
  where id = 1;
end;
$$;
grant execute on function public.app_finish_onboarding(text, text, time, time, text[]) to authenticated;

create function public.app_tip_seen(p_tip text) returns void
language sql set search_path = public as $$
  update profile set tips_seen = array_append(tips_seen, p_tip) where id = 1 and not p_tip = any (tips_seen);
$$;
grant execute on function public.app_tip_seen(text) to authenticated;

-- ---------------------------------------------------------------------------
-- A goal and its skill map, in one transaction. Topics are checked before they
-- get here (functions/_shared/skill_map.mjs). Topic ids carry the goal's id, so
-- two maps can both have "Writing".
-- ---------------------------------------------------------------------------

create function public.create_skill_map(
  p_goal text, p_target text, p_horizon date, p_topics jsonb, p_source text default 'app'
) returns jsonb
language plpgsql set search_path = public as $$
declare
  g goals;
  t jsonb;
  prefix text;
  ev uuid;
  n int := 0;
begin
  insert into goals (title, target, horizon) values (trim(p_goal), p_target, p_horizon) returning * into g;
  prefix := left(g.id::text, 8) || '-';

  for t in select value from jsonb_array_elements(p_topics) loop
    n := n + 1;
    insert into skill_roadmap (id, area, area_sort, topic, sort, subtopics, summary, suggested_target, requires, stage)
    values (
      prefix || (t ->> 'id'), t ->> 'area', (t ->> 'area_sort')::smallint, t ->> 'name', n,
      array(select jsonb_array_elements_text(t -> 'subtopics')), t ->> 'summary', (t ->> 'target')::smallint,
      array(select prefix || r from jsonb_array_elements_text(t -> 'requires') r), (t ->> 'stage')::smallint
    );
    insert into skills (goal_id, name, area, roadmap_id, sort, target_level, current_level)
    values (g.id, t ->> 'name', t ->> 'area', prefix || (t ->> 'id'), n, (t ->> 'target')::smallint, null);
  end loop;

  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('insert', 'goals', g.id::text, null, to_jsonb(g), 'New goal: ' || g.title || ' · ' || n || ' skills', p_source)
  returning id into ev;
  return jsonb_build_object('goal_id', g.id, 'skills', n, 'event_id', ev);
end;
$$;
revoke execute on function public.create_skill_map(text, text, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_skill_map(text, text, date, jsonb, text) to service_role;

-- Undoing a map deletes its goal, and the goal's skills with it. The topics go too.
create function public.drop_unused_topic() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from skill_roadmap r where r.id = old.roadmap_id
    and not exists (select 1 from skills s where s.roadmap_id = r.id)
    and not exists (select 1 from role_requirements q where q.roadmap_id = r.id);
  return null;
end;
$$;
create trigger skills_drop_unused_topic after delete on public.skills
  for each row when (old.roadmap_id is not null) execute function public.drop_unused_topic();

-- The app saves a map they looked over (from Claude's draft or a starter map).
create function public.app_create_skill_map(p_goal text, p_topics jsonb) returns jsonb
language sql security definer set search_path = public as $$
  select create_skill_map(p_goal, null, null, p_topics, 'app');
$$;
revoke execute on function public.app_create_skill_map(text, jsonb) from public, anon;
grant execute on function public.app_create_skill_map(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Conversations with Momo in the app. Only the chat function writes them.
-- ---------------------------------------------------------------------------

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  build text not null,                         -- the instructions and tools it was started with
  messages jsonb not null default '[]',        -- exactly as sent to and from Claude, never edited
  usage jsonb not null default '{}',           -- tokens so far
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.chats enable row level security;
create policy "owner can read" on public.chats for select to authenticated using (true);
create policy "owner can delete" on public.chats for delete to authenticated using (true);

-- One owner ---------------------------------------------------------------------------
-- Every rule in this database is "the signed-in person", so there can only be one. Sign-ups are
-- off in the project's settings; this holds even if someone turns them back on.

create function public.one_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users) then
    raise exception 'This Momo OS already has its owner';
  end if;
  return new;
end $$;
revoke all on function public.one_owner() from public, anon, authenticated;
create trigger one_owner before insert on auth.users for each row execute function public.one_owner();
