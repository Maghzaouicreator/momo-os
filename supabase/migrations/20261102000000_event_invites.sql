-- Momo OS · invite someone to an event by email.
-- They tap Send; the invite goes out from their Gmail as a real calendar invite
-- (text/calendar), so it lands in their Google Calendar with Yes / No / Maybe.
-- When the event moves or is cancelled, the tick sends an update to everyone
-- invited. `sent_fingerprint` is what the invitee last saw (title, times, place,
-- status), so a travel-time refresh never triggers an email.

create table public.event_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  sequence int not null default 0,       -- iCalendar SEQUENCE: bumped on every update
  sent_fingerprint text,                  -- what the invitee last received
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (event_id, email)
);

alter table public.event_invites enable row level security;
create policy "owner has full access" on public.event_invites
  for all to authenticated using (true) with check (true);
