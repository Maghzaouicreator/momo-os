-- Momo OS · foundation
-- Sixteen tables for one person's days, plus the functions the MCP connector
-- uses for memory search, commitment status and undo.
--
-- Rules live in one table (commitments) and what actually happened lives in
-- another (occurrences), so patterns can be found later.

create extension if not exists vector with schema extensions;

-- Embeddings come from Supabase's built-in gte-small model (384 dimensions).

-- ---------------------------------------------------------------------------
-- Always-loaded core
-- ---------------------------------------------------------------------------

create table public.profile (
  id smallint primary key default 1 check (id = 1),
  name text not null default '',
  timezone text not null default 'UTC',
  goals_summary text not null default '',
  life_rules text[] not null default '{}',
  preferences jsonb not null default '{}',
  -- Writing style per scope, e.g. {"coffee_chat": "Short, warm, no emojis..."}
  style_guide jsonb not null default '{}',
  wake_time time not null default '07:00',
  checkin_time time not null default '21:00',
  updated_at timestamptz not null default now()
);

insert into public.profile default values;

-- ---------------------------------------------------------------------------
-- Capture and memory
-- ---------------------------------------------------------------------------

create table public.inbox (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  source text not null default 'app' check (source in ('shortcut', 'app', 'claude', 'other')),
  embedding extensions.vector(384),
  fts tsvector generated always as (to_tsvector('english', text)) stored,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index inbox_unprocessed_idx on public.inbox (created_at) where processed_at is null;

create table public.journal (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  kind text not null default 'checkin' check (kind in ('checkin', 'reflection', 'note')),
  text text not null,
  mood smallint check (mood between 1 and 5),
  energy smallint check (energy between 1 and 5),
  tags text[] not null default '{}',
  embedding extensions.vector(384),
  fts tsvector generated always as (to_tsvector('english', text)) stored,
  created_at timestamptz not null default now()
);

create index journal_date_idx on public.journal (date desc);

create table public.weekly_summaries (
  id uuid primary key default gen_random_uuid(),
  week date not null unique, -- Monday of the week
  summary text not null,
  wins text[] not null default '{}',
  misses text[] not null default '{}',
  embedding extensions.vector(384),
  fts tsvector generated always as (to_tsvector('english', summary)) stored,
  created_at timestamptz not null default now()
);

create table public.briefs (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  priorities text[] not null default '{}',
  notes text,
  -- [{"event": "Dentist", "starts_at": "...", "leave_at": "...", "place": "..."}]
  leave_by jsonb not null default '[]',
  source text not null default 'checkin' check (source in ('checkin', 'fallback')),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Goals and growth
-- ---------------------------------------------------------------------------

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  target text,
  horizon date,
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'dropped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  name text not null,
  target_level smallint not null default 4 check (target_level between 1 and 5),
  current_level smallint not null default 1 check (current_level between 0 and 5),
  -- [{"date": "2026-10-24", "note": "Built RAG demo", "delta": 0}]
  evidence jsonb not null default '[]',
  last_assessed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (goal_id, name)
);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source text not null default 'other'
    check (source in ('udemy', 'certification', 'youtube', 'blog', 'university', 'book', 'other')),
  url text,
  skill_id uuid references public.skills (id) on delete set null,
  why text,
  est_hours numeric,
  start_date date,
  status text not null default 'suggested'
    check (status in ('suggested', 'committed', 'active', 'done', 'rejected')),
  progress numeric not null default 0 check (progress between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Commitments and tasks
-- ---------------------------------------------------------------------------

create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  goal_id uuid references public.goals (id) on delete set null,
  resource_id uuid references public.resources (id) on delete set null,
  kind text not null default 'habit' check (kind in ('habit', 'learning')),
  -- {"per": "day" | "week" | "month", "times": 3, "every": 1, "days": ["tue", "thu", "sat"]}
  cadence jsonb not null default '{"per": "week", "times": 1}',
  preferred_time text, -- plain words: "mornings", "before bed", "19:00"
  -- {"if_none_by": "thu", "at": "18:00"}
  nudge_rule jsonb,
  active boolean not null default true,
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cadence_shape check (
    cadence ? 'per' and cadence->>'per' in ('day', 'week', 'month')
    and coalesce((cadence->>'times')::int, 1) >= 1
    and coalesce((cadence->>'every')::int, 1) >= 1
  )
);

create table public.occurrences (
  id uuid primary key default gen_random_uuid(),
  commitment_id uuid not null references public.commitments (id) on delete cascade,
  occurred_on date not null,
  due_at timestamptz,
  status text not null check (status in ('done', 'skipped', 'snoozed')),
  skip_reason text check (skip_reason in ('tired', 'busy', 'sick', 'forgot', 'dont_want', 'other')),
  snoozed_until timestamptz,
  progress numeric, -- minutes, pages or percent, depending on the commitment
  note text,
  created_at timestamptz not null default now(),
  constraint skip_has_reason check (status <> 'skipped' or skip_reason is not null)
);

create index occurrences_commitment_idx on public.occurrences (commitment_id, occurred_on desc);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  notes text,
  goal_id uuid references public.goals (id) on delete set null,
  due_at timestamptz,
  priority smallint not null default 2 check (priority between 1 and 3), -- 1 = high
  status text not null default 'open' check (status in ('open', 'done', 'skipped', 'dropped')),
  snooze_count int not null default 0,
  snoozed_until timestamptz,
  last_progress_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_open_idx on public.tasks (due_at) where status = 'open';

-- ---------------------------------------------------------------------------
-- People, voice and drafts
-- ---------------------------------------------------------------------------

create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text,
  company text,
  profile_url text,
  goal_id uuid references public.goals (id) on delete set null,
  stage text not null default 'found'
    check (stage in ('found', 'drafted', 'sent', 'replied', 'chat_booked', 'followed_up')),
  why_relevant text,
  tags text[] not null default '{}',
  notes text,
  last_contact_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.voice_examples (
  id uuid primary key default gen_random_uuid(),
  scope text not null, -- coffee_chat, follow_up, text_family, linkedin_post...
  ai_draft text,       -- null when it's one of their real messages
  their_version text not null,
  created_at timestamptz not null default now()
);

create index voice_examples_scope_idx on public.voice_examples (scope, created_at desc);

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  person_id uuid references public.people (id) on delete set null,
  body text not null,
  why text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'sent', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Places and the action log
-- ---------------------------------------------------------------------------

create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  address text,
  travel_minutes int not null check (travel_minutes >= 0),
  created_at timestamptz not null default now()
);

-- Every write the agent makes, for receipts and undo.
create table public.events_log (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('insert', 'update', 'delete', 'undo')),
  table_name text not null,
  record_id text not null, -- uuid, or '1' for profile
  before jsonb,
  after jsonb,
  summary text not null, -- one plain sentence for the receipt
  undo_of uuid references public.events_log (id),
  undone_at timestamptz,
  created_at timestamptz not null default now()
);

create index events_log_created_idx on public.events_log (created_at desc);
create index events_log_record_idx on public.events_log (table_name, record_id);

-- ---------------------------------------------------------------------------
-- Vector indexes
-- ---------------------------------------------------------------------------

create index journal_embedding_idx on public.journal
  using hnsw (embedding extensions.vector_cosine_ops);
create index weekly_summaries_embedding_idx on public.weekly_summaries
  using hnsw (embedding extensions.vector_cosine_ops);
create index inbox_embedding_idx on public.inbox
  using hnsw (embedding extensions.vector_cosine_ops);

create index journal_fts_idx on public.journal using gin (fts);
create index weekly_summaries_fts_idx on public.weekly_summaries using gin (fts);
create index inbox_fts_idx on public.inbox using gin (fts);

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profile', 'goals', 'skills', 'resources', 'commitments', 'tasks', 'people', 'drafts']
  loop
    execute format(
      'create trigger touch_updated_at before update on public.%I
       for each row execute function public.touch_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- One user. The connector uses the service role and bypasses RLS; the web app
-- signs in as the single user. Public sign-ups are off in config.
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'profile', 'inbox', 'journal', 'weekly_summaries', 'briefs', 'goals', 'skills', 'resources',
    'commitments', 'occurrences', 'tasks', 'people', 'voice_examples', 'drafts', 'places', 'events_log'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner has full access" on public.%I
       for all to authenticated using (true) with check (true)', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Local "today" in their timezone
-- ---------------------------------------------------------------------------

create function public.local_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone (select timezone from public.profile where id = 1))::date;
$$;

-- ---------------------------------------------------------------------------
-- Commitment status: where each commitment stands in its current period.
-- "This week 1 of 3" rather than streaks (no shame UI).
-- ---------------------------------------------------------------------------

create view public.commitment_status with (security_invoker = true) as
with today as (select public.local_today() as d)
select
  c.id,
  c.title,
  c.kind,
  c.goal_id,
  c.resource_id,
  c.cadence,
  c.preferred_time,
  c.nudge_rule,
  c.active,
  p.period_start,
  coalesce((c.cadence->>'times')::int, 1) as target,
  (
    select count(*)::int from public.occurrences o
    where o.commitment_id = c.id and o.status = 'done' and o.occurred_on >= p.period_start
  ) as done_this_period,
  exists (
    select 1 from public.occurrences o
    where o.commitment_id = c.id and o.status = 'done' and o.occurred_on = t.d
  ) as done_today,
  (
    select max(o.occurred_on) from public.occurrences o
    where o.commitment_id = c.id and o.status = 'done'
  ) as last_done_on,
  (
    select o.skip_reason from public.occurrences o
    where o.commitment_id = c.id and o.status = 'skipped'
    order by o.occurred_on desc, o.created_at desc limit 1
  ) as last_skip_reason,
  (
    select o.snoozed_until from public.occurrences o
    where o.commitment_id = c.id and o.status = 'snoozed' and o.snoozed_until > now()
    order by o.created_at desc limit 1
  ) as snoozed_until,
  c.created_at > now() - interval '24 hours' as is_new
from public.commitments c
cross join today t
cross join lateral (
  select case c.cadence->>'per'
    when 'day' then t.d
    when 'month' then date_trunc('month', t.d)::date
    else
      -- Weeks start Monday; "every 2 weeks" counts in blocks anchored on creation week.
      date_trunc('week', t.d)::date - 7 * (
        ((date_trunc('week', t.d)::date - date_trunc('week', c.created_at)::date) / 7)
        % coalesce((c.cadence->>'every')::int, 1)
      )
  end as period_start
) p;

-- ---------------------------------------------------------------------------
-- Memory search: semantic + keyword, merged with reciprocal rank fusion.
-- ---------------------------------------------------------------------------

create function public.search_memory(
  query_text text,
  query_embedding extensions.vector(384),
  start_date date default null,
  end_date date default null,
  match_count int default 8
)
returns table (source text, id uuid, date date, content text, score double precision)
language sql stable set search_path = public, extensions as $$
  with docs as (
    select 'journal' as source, j.id, j.date, j.text as content, j.embedding, j.fts
    from journal j
    union all
    select 'weekly_summary', w.id, w.week,
      w.summary
        || coalesce(E'\nWins: ' || nullif(array_to_string(w.wins, '; '), ''), '')
        || coalesce(E'\nMisses: ' || nullif(array_to_string(w.misses, '; '), ''), ''),
      w.embedding, w.fts
    from weekly_summaries w
    union all
    select 'note', i.id, i.created_at::date, i.text, i.embedding, i.fts
    from inbox i
  ),
  filtered as (
    select * from docs
    where (start_date is null or docs.date >= start_date)
      and (end_date is null or docs.date <= end_date)
  ),
  semantic as (
    select f.source, f.id, row_number() over (order by f.embedding <=> query_embedding) as rank
    from filtered f
    where f.embedding is not null
    order by f.embedding <=> query_embedding
    limit match_count * 4
  ),
  keyword as (
    select f.source, f.id,
      row_number() over (order by ts_rank_cd(f.fts, websearch_to_tsquery('english', query_text)) desc) as rank
    from filtered f
    where f.fts @@ websearch_to_tsquery('english', query_text)
    limit match_count * 4
  )
  select f.source, f.id, f.date, f.content,
    coalesce(1.0 / (60 + s.rank), 0) + coalesce(1.0 / (60 + k.rank), 0) as score
  from filtered f
  left join semantic s on s.source = f.source and s.id = f.id
  left join keyword k on k.source = f.source and k.id = f.id
  where s.id is not null or k.id is not null
  order by score desc, f.date desc
  limit match_count;
$$;

-- ---------------------------------------------------------------------------
-- Undo: revert one logged action and log the undo itself.
-- An insert is deleted, an update restores the "before" row, a delete is
-- re-inserted. Later edits to the same row are overwritten.
-- ---------------------------------------------------------------------------

create function public.undo_event(p_event_id uuid) returns jsonb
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
  if e.table_name not in (
    'profile', 'inbox', 'journal', 'weekly_summaries', 'briefs', 'goals', 'skills', 'resources',
    'commitments', 'occurrences', 'tasks', 'people', 'voice_examples', 'drafts', 'places'
  ) then
    raise exception 'Table % can''t be undone', e.table_name;
  end if;

  execute format('select to_jsonb(t) from %I t where id::text = $1', e.table_name)
    into current_row using e.record_id;

  -- Writable columns only (skip generated ones like fts).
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

  insert into events_log (action, table_name, record_id, before, after, summary, undo_of)
  values ('undo', e.table_name, e.record_id, current_row, e.before, 'Undid: ' || e.summary, e.id)
  returning id into undo_id;

  return jsonb_build_object('undone', e.summary, 'undo_event_id', undo_id);
end;
$$;

-- Only the connector (service role) calls these.
revoke execute on function public.undo_event(uuid) from public, anon, authenticated;
revoke execute on function public.search_memory(text, extensions.vector, date, date, int) from public, anon;
