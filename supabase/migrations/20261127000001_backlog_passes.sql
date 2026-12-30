-- Today redesign: how many days Today brought a to-do from the backlog without it getting done.
-- After about 3, the check-in asks once (get_context -> backlog_ask): do it on a day, hand it off,
-- or drop it. Nothing is shown to them as a count; it only decides when to ask.
alter table public.tasks
  add column if not exists picked_on date,
  add column if not exists picked_days integer not null default 0;

-- Today calls this with the day's picks; each to-do counts at most once a day.
create or replace function public.app_mark_picked(p_ids uuid[]) returns void
language sql set search_path = public as $$
  update tasks set picked_days = picked_days + 1, picked_on = local_today()
  where id = any(p_ids) and status = 'open' and (picked_on is null or picked_on < local_today());
$$;

grant execute on function public.app_mark_picked(uuid[]) to authenticated;
