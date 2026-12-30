-- Momo OS · Growth evidence
-- Skills are rated by what they did, not by a number they say. One table of
-- evidence (courses, practice hours, projects, outcomes) and a recipe on each
-- skill saying how much each kind counts.

create table public.skill_evidence (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills (id) on delete cascade,
  kind text not null check (kind in ('course', 'practice', 'project')),
  occurred_on date not null default public.local_today(),
  title text not null,
  hours numeric not null default 0 check (hours >= 0),
  finished boolean not null default false,        -- courses: completed
  scope text not null default 'personal' check (scope in ('personal', 'client')),
  people_helped integer check (people_helped >= 0),
  outcome text,                                    -- the measured result, in a line
  url text,
  created_at timestamptz not null default now()
);
create index skill_evidence_skill on public.skill_evidence (skill_id, occurred_on desc);

alter table public.skill_evidence enable row level security;
create policy "owner has full access" on public.skill_evidence
  for all to authenticated using (true) with check (true);

-- The recipe: how a skill is learned. Weights sum to 1; targets say what "enough" is.
alter table public.skills
  add column recipe text not null default 'mixed' check (recipe in ('learning', 'practice', 'delivery', 'mixed')),
  add column weights jsonb,   -- {"course":.5,"practice":.2,"project":.2,"outcome":.1}; null = the recipe's preset
  add column targets jsonb;   -- {"course":20,"practice":60,"project":2,"outcome":2}; null = defaults

-- Log one piece of evidence from the app. Client work keeps only a generic title.
create function public.app_add_evidence(
  p_skill_id uuid, p_kind text, p_title text, p_hours numeric default 0, p_finished boolean default false,
  p_scope text default 'personal', p_people integer default null, p_outcome text default null,
  p_url text default null, p_date date default null
) returns jsonb
language plpgsql set search_path = public as $$
declare
  s skills;
  x skill_evidence;
  ev uuid;
begin
  select * into s from skills where id = p_skill_id;
  if not found then raise exception 'No skill %', p_skill_id; end if;
  if nullif(trim(p_title), '') is null then raise exception 'Say what you did'; end if;
  insert into skill_evidence (skill_id, kind, occurred_on, title, hours, finished, scope, people_helped, outcome, url)
  values (p_skill_id, p_kind, coalesce(p_date, local_today()), trim(p_title), coalesce(p_hours, 0),
          coalesce(p_finished, false), coalesce(p_scope, 'personal'), p_people, nullif(trim(p_outcome), ''), nullif(trim(p_url), ''))
  returning * into x;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('insert', 'skill_evidence', x.id::text, null, to_jsonb(x), s.name || ': ' || left(x.title, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev, 'id', x.id);
end;
$$;

-- Change how a skill counts: its recipe, weights or targets.
create function public.app_set_skill_recipe(p_skill_id uuid, p_recipe text, p_weights jsonb default null, p_targets jsonb default null)
returns jsonb
language plpgsql set search_path = public as $$
declare
  b skills;
  a skills;
  ev uuid;
begin
  select * into b from skills where id = p_skill_id;
  if not found then raise exception 'No skill %', p_skill_id; end if;
  update skills set recipe = p_recipe, weights = p_weights, targets = p_targets, updated_at = now()
  where id = p_skill_id returning * into a;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'skills', a.id::text, to_jsonb(b), to_jsonb(a), a.name || ': counts as ' || p_recipe, 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

grant execute on function public.app_add_evidence(uuid, text, text, numeric, boolean, text, integer, text, text, date) to authenticated;
grant execute on function public.app_set_skill_recipe(uuid, text, jsonb, jsonb) to authenticated;
