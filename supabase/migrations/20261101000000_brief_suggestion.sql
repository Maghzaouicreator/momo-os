-- Momo OS · someday to-dos come back when the day has room.
-- The brief can carry one suggestion: a someday to-do and what they said about it.
-- From Today they schedule it (it gets a due time today) or let it wait.

alter table public.briefs
  -- {"task_id": "...", "title": "Renew passport", "said": "before the summer trip"}
  add column suggestion jsonb;

create function public.app_schedule_task(p_task_id uuid, p_due_at timestamptz) returns jsonb
language plpgsql set search_path = public as $$
declare
  t_before tasks;
  t_after tasks;
  ev uuid;
  msg text;
begin
  select * into t_before from tasks where id = p_task_id for update;
  if not found then raise exception 'No task %', p_task_id; end if;
  update tasks set due_at = p_due_at, snoozed_until = null where id = p_task_id returning * into t_after;
  msg := 'Scheduled ' || t_before.title || ' for today';

  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'tasks', p_task_id::text, to_jsonb(t_before), to_jsonb(t_after), msg, 'app')
  returning id into ev;

  return jsonb_build_object('event_id', ev, 'summary', msg);
end;
$$;

grant execute on function public.app_schedule_task(uuid, timestamptz) to authenticated;
