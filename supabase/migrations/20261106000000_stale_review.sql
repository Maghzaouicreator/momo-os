-- Momo OS · stuck detector.
-- A to-do or commitment untouched for more than 7 days is raised once at the
-- Sunday review: keep, pause, drop (or reschedule a to-do). "Keep" sets
-- stale_reviewed_at, so it isn't asked about again for another 7 days.

alter table public.tasks add column stale_reviewed_at timestamptz;
alter table public.commitments add column stale_reviewed_at timestamptz;
