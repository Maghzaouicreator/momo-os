-- Momo OS · People: pushes for family only. A birthday the
-- morning of (and 3 days before while no gift is bought), and a family thread due
-- today. Meetings with family add a line to the existing event pushes instead.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('brief', 'checkin', 'nudge', 'test', 'leave_soon', 'leave_now', 'event_soon', 'people'));
