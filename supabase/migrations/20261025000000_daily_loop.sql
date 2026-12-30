-- Momo OS · daily loop
-- What the web app and the push scheduler need on top of the foundation:
-- who made each change, push subscriptions, a notification log, app actions
-- that write and log in one transaction, live updates and the 5-minute tick.

-- ---------------------------------------------------------------------------
-- Who made a change: the agent in Claude, a tap in the app, or the scheduler.
-- The check-in receipt shows only the agent's changes.
-- ---------------------------------------------------------------------------

alter table public.events_log
  add column source text not null default 'agent' check (source in ('agent', 'app', 'system'));

-- ---------------------------------------------------------------------------
-- Settings the app edits
-- ---------------------------------------------------------------------------

alter table public.profile
  add column nudge_cap smallint not null default 3 check (nudge_cap between 0 and 3),
  -- Where the check-in push and card send them: the Momo OS project in Claude.
  add column checkin_url text;

-- ---------------------------------------------------------------------------
-- Push
-- ---------------------------------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count int not null default 0
);

-- One row per notification sent, so nothing goes out twice and Settings can
-- show "last push delivered".
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('brief', 'checkin', 'nudge', 'test')),
  local_date date not null,
  ref_id text not null default '', -- commitment or task id for nudges
  title text not null,
  body text not null,
  url text,
  delivered int not null default 0,
  failed int not null default 0,
  sent_at timestamptz not null default now()
);

create unique index notifications_once_idx on public.notifications (kind, local_date, ref_id)
  where kind <> 'test';

do $$
declare t text;
begin
  foreach t in array array['push_subscriptions', 'notifications']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner has full access" on public.%I
       for all to authenticated using (true) with check (true)', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- App actions. Each writes the change and its events_log row in one
-- transaction, marked source = 'app', and returns the event id for Undo.
-- Security invoker: RLS still applies.
-- ---------------------------------------------------------------------------

create function public.app_log_occurrence(
  p_commitment_id uuid,
  p_status text,
  p_skip_reason text default null,
  p_snoozed_until timestamptz default null,
  p_note text default null
) returns jsonb
language plpgsql set search_path = public as $$
declare
  c commitments;
  o occurrences;
  ev uuid;
  msg text;
  snoozes int;
begin
  select * into c from commitments where id = p_commitment_id;
  if not found then raise exception 'No commitment %', p_commitment_id; end if;

  insert into occurrences (commitment_id, occurred_on, status, skip_reason, snoozed_until, note)
  values (p_commitment_id, local_today(), p_status, p_skip_reason, p_snoozed_until, p_note)
  returning * into o;

  msg := case p_status
    when 'done' then 'Done: ' || c.title
    when 'skipped' then 'Skipped ' || c.title || ' · ' || replace(p_skip_reason, 'dont_want', 'didn''t want to')
    else 'Snoozed ' || c.title
  end;

  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('insert', 'occurrences', o.id::text, null, to_jsonb(o), msg, 'app')
  returning id into ev;

  select count(*) into snoozes from occurrences
  where commitment_id = p_commitment_id and status = 'snoozed' and occurred_on = local_today();

  return jsonb_build_object('event_id', ev, 'summary', msg, 'snoozes_today', snoozes);
end;
$$;

-- Tasks: done, snooze, or skip for today (a skip is a snooze to tomorrow
-- morning with the reason kept in the log).
create function public.app_update_task(
  p_task_id uuid,
  p_action text, -- done | snooze | skip | reopen
  p_until timestamptz default null,
  p_reason text default null
) returns jsonb
language plpgsql set search_path = public as $$
declare
  t_before tasks;
  t_after tasks;
  ev uuid;
  msg text;
begin
  select * into t_before from tasks where id = p_task_id for update;
  if not found then raise exception 'No task %', p_task_id; end if;

  if p_action = 'done' then
    update tasks set status = 'done', completed_at = now(), last_progress_at = now()
    where id = p_task_id returning * into t_after;
    msg := 'Done: ' || t_before.title;
  elsif p_action in ('snooze', 'skip') then
    if p_until is null then raise exception 'A snooze needs a time'; end if;
    update tasks set snoozed_until = p_until, snooze_count = snooze_count + 1
    where id = p_task_id returning * into t_after;
    msg := case when p_action = 'skip'
      then 'Skipped ' || t_before.title || ' today · ' || coalesce(replace(p_reason, 'dont_want', 'didn''t want to'), 'no reason')
      else 'Snoozed ' || t_before.title end;
  elsif p_action = 'reopen' then
    update tasks set status = 'open', completed_at = null
    where id = p_task_id returning * into t_after;
    msg := 'Reopened ' || t_before.title;
  else
    raise exception 'Unknown action %', p_action;
  end if;

  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'tasks', p_task_id::text, to_jsonb(t_before), to_jsonb(t_after), msg, 'app')
  returning id into ev;

  return jsonb_build_object('event_id', ev, 'summary', msg, 'snooze_count', t_after.snooze_count);
end;
$$;

create function public.app_set_commitment_active(p_commitment_id uuid, p_active boolean) returns jsonb
language plpgsql set search_path = public as $$
declare
  c_before commitments;
  c_after commitments;
  ev uuid;
  msg text;
begin
  select * into c_before from commitments where id = p_commitment_id for update;
  if not found then raise exception 'No commitment %', p_commitment_id; end if;

  update commitments
  set active = p_active, paused_at = case when p_active then null else now() end
  where id = p_commitment_id returning * into c_after;

  msg := (case when p_active then 'Resumed ' else 'Paused ' end) || c_before.title;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'commitments', p_commitment_id::text, to_jsonb(c_before), to_jsonb(c_after), msg, 'app')
  returning id into ev;

  return jsonb_build_object('event_id', ev, 'summary', msg);
end;
$$;

grant execute on function public.app_log_occurrence(uuid, text, text, timestamptz, text) to authenticated;
grant execute on function public.app_update_task(uuid, text, timestamptz, text) to authenticated;
grant execute on function public.app_set_commitment_active(uuid, boolean) to authenticated;

-- Undo from the app: same function as the connector's undo_action, now also
-- open to the signed-in user, and the undo row records who did it.
create or replace function public.undo_event(p_event_id uuid) returns jsonb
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

  insert into events_log (action, table_name, record_id, before, after, summary, undo_of, source)
  values ('undo', e.table_name, e.record_id, current_row, e.before, 'Undid: ' || e.summary, e.id,
    case when auth.role() = 'authenticated' then 'app' else 'agent' end)
  returning id into undo_id;

  return jsonb_build_object('undone', e.summary, 'undo_event_id', undo_id);
end;
$$;

grant execute on function public.undo_event(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Live updates: the app refreshes while they talk to Claude.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.events_log, public.inbox;

-- ---------------------------------------------------------------------------
-- The tick: every 5 minutes, pg_cron calls the notify function, which decides
-- whether a brief, check-in reminder or nudge is due. The project URL and the
-- shared secret live in Vault (set once per environment, see README).
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'momo-os-tick',
  '*/5 * * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'momo_os_project_url')
      || '/functions/v1/notify',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'momo_os_cron_secret')
    ),
    body := '{"tick": true}'::jsonb,
    timeout_milliseconds := 20000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'momo_os_cron_secret');
  $cron$
);
