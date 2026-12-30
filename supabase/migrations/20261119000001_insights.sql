-- Momo's insight (ADR 0002): at most one per day, written at the check-in, shown on
-- Today with a tiny ×. Hiding means "seen", nothing more. Momo reads all of them back
-- so it can tell when it keeps saying the same thing.
create table public.insights (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  text text not null check (length(trim(text)) > 0),
  goal_ids uuid[] not null default '{}',
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index insights_date_idx on public.insights (date desc);

alter table public.insights enable row level security;
create policy "owner has full access" on public.insights
  for all to authenticated using (true) with check (true);

-- Hide from Today (the ×). Logged like every app tap, so Undo brings it back.
create or replace function public.app_hide_insight(p_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  i_before insights;
  i_after insights;
  ev uuid;
  msg text := 'Hid Momo''s insight';
begin
  select * into i_before from insights where id = p_id for update;
  if not found then raise exception 'No insight %', p_id; end if;
  update insights set hidden_at = coalesce(hidden_at, now()), updated_at = now()
  where id = p_id returning * into i_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'insights', p_id::text, to_jsonb(i_before), to_jsonb(i_after), msg, 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev, 'summary', msg);
end;
$$;

grant execute on function public.app_hide_insight(uuid) to authenticated;
