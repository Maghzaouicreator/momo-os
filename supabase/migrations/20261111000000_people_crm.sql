-- Momo OS · People: one hub for everyone they know.
-- People gain a 'work' circle, closeness (inner / close / known) with a
-- keep-in-touch rhythm, how they met, contact basics, a summary Claude keeps
-- and aliases for matching. What happened lives in interactions; what someone
-- mentioned with a date lives in threads; events can involve people.
--
-- Interactions and events hold their people as a uuid array, so one debrief is
-- one logged row and undo puts it back whole. Deleting a person removes them
-- from those arrays.

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

alter table public.people drop constraint people_circle_check;
alter table public.people add constraint people_circle_check
  check (circle in ('family', 'friend', 'work', 'network'));

alter table public.people
  add column closeness text not null default 'known' check (closeness in ('inner', 'close', 'known')),
  add column rhythm_days int check (rhythm_days > 0), -- own keep-in-touch rhythm; null = closeness default
  add column met_on date,
  add column met_at text,                             -- "DataConf 2026", "Ledgerly onboarding"
  add column country text,
  add column email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column phone text,
  add column summary text,                            -- the stable things to know; Claude rewrites it
  add column aliases text[] not null default '{}',    -- "Jon", "Jonah R." — for matching, never shown
  add column linkedin_connection_id uuid references public.linkedin_connections (id) on delete set null,
  add column last_nudged_on date,                     -- last day Today asked them to reach out
  add column embedding extensions.vector(384),
  add column fts tsvector generated always as (to_tsvector('english',
    coalesce(name, '') || ' ' || coalesce(relationship, '') || ' ' || coalesce(role, '') || ' ' ||
    coalesce(company, '') || ' ' || coalesce(country, '') || ' ' || coalesce(met_at, '') || ' ' ||
    coalesce(why_relevant, '') || ' ' || coalesce(summary, ''))) stored;

comment on column public.people.notes is 'Deprecated: moved to interactions (20261111000000_people_crm).';

create unique index people_email_idx on public.people (lower(email)) where email is not null;
create index people_linkedin_idx on public.people (linkedin_connection_id) where linkedin_connection_id is not null;
create index people_embedding_idx on public.people using hnsw (embedding extensions.vector_cosine_ops);
create index people_fts_idx on public.people using gin (fts);

-- ---------------------------------------------------------------------------
-- Interactions: what happened, with whom
-- ---------------------------------------------------------------------------

create table public.interactions (
  id uuid primary key default gen_random_uuid(),
  occurred_on date not null,
  text text not null check (length(trim(text)) > 0),
  place text,                                  -- where: "Corner Cafe", "Zoom", "DataConf"
  source text not null default 'claude' check (source in ('claude', 'app', 'event', 'message')),
  person_ids uuid[] not null check (cardinality(person_ids) > 0),
  event_id uuid references public.events (id) on delete set null,
  embedding extensions.vector(384),
  fts tsvector generated always as (to_tsvector('english', text)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index interactions_people_idx on public.interactions using gin (person_ids);
create index interactions_date_idx on public.interactions (occurred_on desc);
create index interactions_embedding_idx on public.interactions using hnsw (embedding extensions.vector_cosine_ops);
create index interactions_fts_idx on public.interactions using gin (fts);

-- ---------------------------------------------------------------------------
-- Threads: open loops someone mentioned ("interview Nov 12", "wants a Stripe intro")
-- ---------------------------------------------------------------------------

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  due_on date,                                 -- null: never on Today, only on their page
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  interaction_id uuid references public.interactions (id) on delete set null, -- where it came up
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index threads_person_idx on public.threads (person_id, status);
create index threads_due_idx on public.threads (due_on) where status = 'open';

-- ---------------------------------------------------------------------------
-- Events involve people
-- ---------------------------------------------------------------------------

alter table public.events add column person_ids uuid[] not null default '{}';
create index events_people_idx on public.events using gin (person_ids);

-- ---------------------------------------------------------------------------
-- Housekeeping triggers
-- ---------------------------------------------------------------------------

create trigger touch_updated_at before update on public.interactions
  for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.threads
  for each row execute function public.touch_updated_at();

-- A searchable text changed: drop the stale embedding so the connector re-embeds it.
create function public.people_clear_embedding() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Compare the sources: generated columns aren't computed yet in a BEFORE trigger.
  if (new.name, new.relationship, new.role, new.company, new.country, new.met_at, new.why_relevant,
      new.summary, new.aliases)
     is distinct from
     (old.name, old.relationship, old.role, old.company, old.country, old.met_at, old.why_relevant,
      old.summary, old.aliases) then
    new.embedding := null;
  end if;
  return new;
end;
$$;
create trigger clear_embedding before update on public.people
  for each row execute function public.people_clear_embedding();

create function public.interactions_clear_embedding() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.text is distinct from old.text then new.embedding := null; end if;
  return new;
end;
$$;
create trigger clear_embedding before update on public.interactions
  for each row execute function public.interactions_clear_embedding();

-- Threads record when they were closed.
create function public.threads_done_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.done_at := coalesce(new.done_at, now());
  elsif new.status = 'open' then
    new.done_at := null;
  end if;
  return new;
end;
$$;
create trigger done_at before insert or update on public.threads
  for each row execute function public.threads_done_at();

-- Last contact = the latest interaction or sent message. A new interaction only
-- moves it forward (a contact date Claude set by hand stays); an edit or delete
-- recomputes it for everyone touched, so undoing a debrief puts it back too.
create function public.people_refresh_last_contact(p_ids uuid[]) returns void
language sql set search_path = public as $$
  update people p set last_contact_at = greatest(
    (select max((i.occurred_on + time '12:00') at time zone pr.timezone)
       from interactions i where p.id = any (i.person_ids)),
    (select max(d.sent_at) from drafts d where d.person_id = p.id and d.status = 'sent')
  )
  from profile pr
  where pr.id = 1 and p.id = any (p_ids)
    and p.last_contact_at is distinct from greatest(
      (select max((i.occurred_on + time '12:00') at time zone pr.timezone)
         from interactions i where p.id = any (i.person_ids)),
      (select max(d.sent_at) from drafts d where d.person_id = p.id and d.status = 'sent'));
$$;

create function public.interactions_last_contact() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update people p set last_contact_at = greatest(p.last_contact_at,
      (new.occurred_on + time '12:00') at time zone pr.timezone)
    from profile pr
    where pr.id = 1 and p.id = any (new.person_ids);
    return null;
  end if;
  perform people_refresh_last_contact(
    coalesce(case when tg_op <> 'DELETE' then new.person_ids end, '{}') ||
    coalesce(case when tg_op <> 'INSERT' then old.person_ids end, '{}'));
  return null;
end;
$$;
create trigger last_contact after insert or update or delete on public.interactions
  for each row execute function public.interactions_last_contact();

-- A deleted person leaves the people arrays; an interaction left with no one goes too.
create function public.people_forget() returns trigger
language plpgsql set search_path = public as $$
begin
  update interactions set person_ids = array_remove(person_ids, old.id)
    where old.id = any (person_ids) and cardinality(person_ids) > 1;
  delete from interactions where person_ids = array[old.id];
  update events set person_ids = array_remove(person_ids, old.id) where old.id = any (person_ids);
  return null;
end;
$$;
create trigger forget after delete on public.people
  for each row execute function public.people_forget();

-- ---------------------------------------------------------------------------
-- Keep-in-touch and birthdays, shared by the app, the push tick and the connector.
-- Rhythm = their own, else inner 21 days, close 60, known none. The clock starts at
-- the last contact, or when they were added. A Feb 29 birthday falls on Feb 28
-- in other years.
-- ---------------------------------------------------------------------------

create function public.next_birthday(p_birthday text, p_from date) returns date
language plpgsql immutable set search_path = '' as $$
declare
  m int := split_part(p_birthday, '-', 1)::int;
  d int := split_part(p_birthday, '-', 2)::int;
  y int := extract(year from p_from)::int;
  candidate date;
begin
  if p_birthday is null then return null; end if;
  for i in 0..1 loop
    candidate := make_date(y + i, m, 1)
      + (least(d, extract(day from make_date(y + i, m, 1) + interval '1 month - 1 day')::int) - 1);
    if candidate >= p_from then return candidate; end if;
  end loop;
  return null;
end;
$$;

create view public.people_status with (security_invoker = true) as
with t as (select public.local_today() as today, (select timezone from public.profile where id = 1) as tz)
select
  p.id,
  p.name,
  p.circle,
  p.closeness,
  p.relationship,
  p.role,
  p.company,
  p.stage,
  p.birthday,
  coalesce(p.rhythm_days, case p.closeness when 'inner' then 21 when 'close' then 60 end) as rhythm_days,
  (p.last_contact_at at time zone t.tz)::date as last_contact_on,
  r.due_on,
  case when r.due_on is not null then t.today - r.due_on end as overdue_days, -- > 0: past their rhythm
  b.next_birthday,
  b.next_birthday - t.today as birthday_in_days,
  p.last_nudged_on
from public.people p
cross join t
cross join lateral (
  select coalesce((p.last_contact_at at time zone t.tz)::date, (p.created_at at time zone t.tz)::date)
    + coalesce(p.rhythm_days, case p.closeness when 'inner' then 21 when 'close' then 60 end) as due_on
) r
cross join lateral (select public.next_birthday(p.birthday, t.today) as next_birthday) b;

-- ---------------------------------------------------------------------------
-- Access and live updates
-- ---------------------------------------------------------------------------

alter table public.interactions enable row level security;
create policy "owner has full access" on public.interactions
  for all to authenticated using (true) with check (true);
alter table public.threads enable row level security;
create policy "owner has full access" on public.threads
  for all to authenticated using (true) with check (true);

alter publication supabase_realtime add table public.interactions, public.threads;

-- ---------------------------------------------------------------------------
-- Move what's already there
-- ---------------------------------------------------------------------------

-- Closeness from circle: family inner, friends close, network known.
update public.people set closeness = case circle when 'family' then 'inner' when 'friend' then 'close' else 'known' end;

-- Each "YYYY-MM-DD: text" line of notes becomes an interaction; undated lines
-- continue the entry above them. Undated text before any date becomes the summary.
do $$
declare
  p record;
  line text;
  cur_date date;
  cur_text text;
  preface text;
begin
  for p in select id, notes from public.people where nullif(trim(notes), '') is not null loop
    cur_date := null; cur_text := null; preface := null;
    foreach line in array regexp_split_to_array(p.notes, E'\n') loop
      continue when trim(line) = '';
      if line ~ '^\d{4}-\d{2}-\d{2}:' then
        if cur_date is not null then
          insert into public.interactions (occurred_on, text, source, person_ids)
          values (cur_date, cur_text, 'claude', array[p.id]);
        end if;
        cur_date := substr(line, 1, 10)::date;
        cur_text := trim(substr(line, 12));
      elsif cur_date is not null then
        cur_text := cur_text || E'\n' || trim(line);
      else
        preface := concat_ws(E'\n', preface, trim(line));
      end if;
    end loop;
    if cur_date is not null and nullif(trim(cur_text), '') is not null then
      insert into public.interactions (occurred_on, text, source, person_ids)
      values (cur_date, cur_text, 'claude', array[p.id]);
    end if;
    if preface is not null then
      update public.people set summary = coalesce(summary, preface) where id = p.id;
    end if;
  end loop;
end;
$$;

-- People already linked to a LinkedIn connection by profile link.
update public.people p set linkedin_connection_id = lc.id
from public.linkedin_connections lc
where p.linkedin_connection_id is null and p.profile_url is not null
  and rtrim(lower(p.profile_url), '/') = rtrim(lower(lc.profile_url), '/');
