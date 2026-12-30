-- Momo OS · Growth roadmap, weekly quest, role benchmark
-- skills have prerequisites and stages; one quest a week.
-- target roles, each a dated list of requirements mapped to skills. Empty until one is added.
--

-- ---------------------------------------------------------------------------
-- Prerequisites and stages on the roadmap topics
-- ---------------------------------------------------------------------------

alter table public.skill_roadmap
  add column requires text[] not null default '{}',     -- topic ids to get going on first
  add column stage smallint not null default 1 check (stage between 1 and 4);

-- ---------------------------------------------------------------------------
-- The weekly quest: one concrete 30 to 60 minute step
-- ---------------------------------------------------------------------------

create table public.quests (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills (id) on delete cascade,
  title text not null,                          -- "Do the 'Create a branch' step of GitHub Skills"
  why text,
  url text,
  minutes integer not null default 45 check (minutes between 5 and 180),
  week date not null,                           -- the Monday of its week
  status text not null default 'proposed' check (status in ('proposed', 'done', 'skipped')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create unique index quests_one_open_per_week on public.quests (week) where status = 'proposed';

alter table public.quests enable row level security;
create policy "owner has full access" on public.quests
  for all to authenticated using (true) with check (true);

-- Finishing a quest logs its time as practice on the skill.
create function public.app_finish_quest(p_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  b quests;
  a quests;
  ev uuid;
begin
  select * into b from quests where id = p_id;
  if not found then raise exception 'No quest %', p_id; end if;
  if b.status <> 'proposed' then raise exception 'This quest is already %', b.status; end if;
  update quests set status = 'done', done_at = now() where id = p_id returning * into a;
  insert into skill_evidence (skill_id, kind, title, hours)
  values (a.skill_id, 'practice', a.title, round(a.minutes / 60.0, 1));
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'quests', a.id::text, to_jsonb(b), to_jsonb(a), 'Quest done: ' || left(a.title, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

create function public.app_skip_quest(p_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  b quests;
  a quests;
  ev uuid;
begin
  select * into b from quests where id = p_id;
  if not found then raise exception 'No quest %', p_id; end if;
  update quests set status = 'skipped' where id = p_id returning * into a;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'quests', a.id::text, to_jsonb(b), to_jsonb(a), 'Quest skipped: ' || left(a.title, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

grant execute on function public.app_finish_quest(uuid) to authenticated;
grant execute on function public.app_skip_quest(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Target roles and what they ask for
-- ---------------------------------------------------------------------------

create table public.roles (
  id text primary key,
  company text not null,
  title text not null,
  source text not null,          -- where the requirements were read
  checked_on date not null,      -- postings change: refresh every few months
  note text
);

create table public.role_requirements (
  id uuid primary key default gen_random_uuid(),
  role_id text not null references public.roles (id) on delete cascade,
  label text not null,                                        -- the posting's wording, short
  roadmap_id text not null references public.skill_roadmap (id),
  min_progress smallint not null check (min_progress between 1 and 100),
  weight text not null default 'must' check (weight in ('must', 'plus'))
);
create index role_requirements_role on public.role_requirements (role_id);

alter table public.roles enable row level security;
alter table public.role_requirements enable row level security;
create policy "owner can read" on public.roles for select to authenticated using (true);
create policy "owner can read" on public.role_requirements for select to authenticated using (true);

