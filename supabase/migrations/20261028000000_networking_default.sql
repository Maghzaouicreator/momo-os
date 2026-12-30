-- Momo OS · MVP iteration 1, networking by default.
-- A weekly target (7 drafts toward one coffee chat) that their check-ins can
-- steer for the current week, their LinkedIn connections (from LinkedIn's own
-- data export, the only allowed way), and drafts released through the week.

alter table public.profile
  -- {"weekly_drafts": 7, "focus": "Northwind", "until": "2026-11-01", "target_override": 10}
  add column networking jsonb not null default '{"weekly_drafts": 7}';

-- LinkedIn's "Connections" export (Settings → Data privacy → Get a copy of
-- your data). Used to rank people they already know, or who work where they work.
create table public.linkedin_connections (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null default '',
  profile_url text unique,
  company text,
  position text,
  connected_on date,
  imported_at timestamptz not null default now()
);

create index linkedin_connections_company_idx on public.linkedin_connections (lower(company));

alter table public.linkedin_connections enable row level security;
create policy "owner has full access" on public.linkedin_connections
  for all to authenticated using (true) with check (true);

-- Drafts can wait to appear on Today, so a weekly batch arrives about one a day.
alter table public.drafts add column release_at timestamptz;

-- This week's networking numbers: the target (steer or default), drafts
-- prepared, messages sent and chats booked since Monday.
create function public.networking_week() returns jsonb
language sql stable set search_path = public as $$
  with p as (select networking n from profile where id = 1),
       wk as (select date_trunc('week', local_today())::date monday)
  select jsonb_build_object(
    'monday', (select monday from wk),
    'target_drafts', case
      when (select n->>'until' from p) is not null and (select (n->>'until')::date from p) >= local_today()
        then coalesce((select (n->>'target_override')::int from p), (select (n->>'weekly_drafts')::int from p), 7)
      else coalesce((select (n->>'weekly_drafts')::int from p), 7) end,
    'focus', case
      when (select (n->>'until')::date from p) >= local_today() then (select n->>'focus' from p) end,
    'drafts_prepared', (select count(*) from drafts where created_at >= (select monday from wk)),
    'sent', (select count(*) from drafts where status = 'sent' and sent_at >= (select monday from wk)),
    'chats_booked', (select count(*) from people where stage in ('chat_booked', 'followed_up')
                       and updated_at >= (select monday from wk)),
    'connections_imported', (select count(*) from linkedin_connections)
  );
$$;
