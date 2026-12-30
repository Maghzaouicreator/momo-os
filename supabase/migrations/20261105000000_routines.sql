-- Momo OS · Routines: fixed parts of their week, like work.
-- A routine is a commitment with kind 'routine': its schedule keeps blocks on
-- the calendar (with leave-by alerts and alarms), but it is never a Today card,
-- a nudge, a weekly count or a review item. They show up no matter what.

alter table public.commitments drop constraint commitments_kind_check;
alter table public.commitments add constraint commitments_kind_check
  check (kind in ('habit', 'learning', 'routine'));
