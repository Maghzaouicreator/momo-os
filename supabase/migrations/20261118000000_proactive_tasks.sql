-- Momo OS · Proactive tasks
-- Stuck to-dos escalate on a ladder (computed in the app); undated ones are placed when a day
-- has room; Claude can attach a first step, how it can help, and a short nudge from what they have said.
--

alter table public.tasks
  add column help_level text check (help_level in ('you', 'claude_helps', 'claude_does')),
  add column first_step text,                  -- one small action, 2 to 10 minutes
  add column claude_prompt text,               -- paste into Claude on their computer
  add column claude_steps text,                -- a short walkthrough for Claude or Cowork
  add column blocked_on text,                  -- a person or thing it waits on
  add column blocked_until date,               -- when to ask about it again
  add column hard_deadline boolean not null default false, -- a real date: warns 2 days before
  add column nudge text,                       -- 1 to 2 sentences from what they have said
  add column nudge_at timestamptz,
  add column proposed_slot timestamptz,        -- a placement waiting for them to accept
  add column proposed_at timestamptz,
  add column placed_at timestamptz,
  add column place_declined_count int not null default 0;

-- Accept a proposed slot, or one they picked: the to-do gets its due time and shows on Today.
create function public.app_accept_placement(p_task_id uuid, p_at timestamptz default null) returns jsonb
language plpgsql set search_path = public as $$
declare
  b tasks;
  a tasks;
  ev uuid;
  slot timestamptz;
begin
  select * into b from tasks where id = p_task_id for update;
  if not found then raise exception 'No task %', p_task_id; end if;
  slot := coalesce(p_at, b.proposed_slot);
  if slot is null then raise exception 'No slot to accept'; end if;
  update tasks set due_at = slot, placed_at = now(), proposed_slot = null, proposed_at = null, snoozed_until = null
  where id = p_task_id returning * into a;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'tasks', p_task_id::text, to_jsonb(b), to_jsonb(a), 'Placed: ' || left(b.title, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

-- Not now: the proposal goes away; three of these and it waits for the Sunday review.
create function public.app_decline_placement(p_task_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  b tasks;
  a tasks;
  ev uuid;
begin
  select * into b from tasks where id = p_task_id for update;
  if not found then raise exception 'No task %', p_task_id; end if;
  update tasks set proposed_slot = null, proposed_at = null, place_declined_count = place_declined_count + 1
  where id = p_task_id returning * into a;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'tasks', p_task_id::text, to_jsonb(b), to_jsonb(a), 'Not now: ' || left(b.title, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

-- Let a stuck to-do go: marked skipped (or dropped), never deleted, and undoable.
create function public.app_close_task(p_task_id uuid, p_status text default 'skipped') returns jsonb
language plpgsql set search_path = public as $$
declare
  b tasks;
  a tasks;
  ev uuid;
begin
  if p_status not in ('skipped', 'dropped') then raise exception 'Use skipped or dropped'; end if;
  select * into b from tasks where id = p_task_id for update;
  if not found then raise exception 'No task %', p_task_id; end if;
  update tasks set status = p_status where id = p_task_id returning * into a;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'tasks', p_task_id::text, to_jsonb(b), to_jsonb(a),
          case p_status when 'dropped' then 'Dropped: ' else 'Let go: ' end || left(b.title, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

-- The last step of the ladder: a dated to-do untouched for 15 days after its due day is marked
-- skipped. The app calls this when it opens and gets the logged events back, to offer Undo.
create function public.app_auto_skip_stuck() returns jsonb
language plpgsql set search_path = public as $$
declare
  t tasks;
  a tasks;
  ev uuid;
  out jsonb := '[]'::jsonb;
  tz text := (select timezone from profile where id = 1);
begin
  for t in
    select * from tasks
    where status = 'open' and due_at is not null
      and (local_today() - (due_at at time zone tz)::date) >= 15
      and (blocked_on is null or (blocked_until is not null and blocked_until <= local_today()))
    for update
  loop
    update tasks set status = 'skipped' where id = t.id returning * into a;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('update', 'tasks', t.id::text, to_jsonb(t), to_jsonb(a), 'Let go after two weeks: ' || left(t.title, 60), 'app')
    returning id into ev;
    out := out || jsonb_build_array(jsonb_build_object('event_id', ev, 'title', t.title, 'private', t.private));
  end loop;
  return out;
end;
$$;

grant execute on function public.app_accept_placement(uuid, timestamptz) to authenticated;
grant execute on function public.app_decline_placement(uuid) to authenticated;
grant execute on function public.app_close_task(uuid, text) to authenticated;
grant execute on function public.app_auto_skip_stuck() to authenticated;
