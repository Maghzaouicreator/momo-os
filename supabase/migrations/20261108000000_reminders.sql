-- Momo OS · light reminders for small recurring things.
-- A reminder is a commitment with kind 'reminder' (shampoo on Mon/Thu, nails
-- on Friday, clean the room on the 1st). On its day it shows on Today with
-- Done and Skip only: no week count, no rhythm stats, no stuck-detector review.
-- Its day is cadence.days (weekdays) or cadence.dates (days of the month, e.g. [1]).

alter table public.commitments drop constraint commitments_kind_check;
alter table public.commitments add constraint commitments_kind_check
  check (kind in ('habit', 'learning', 'routine', 'reminder'));
