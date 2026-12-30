-- Today redesign: labels the LLM gives each to-do once, when it's made, so the backlog can
-- bring it onto the right day with plain arithmetic (app/src/lib/backlog.ts). All optional:
-- an unlabelled to-do counts as 30 minutes with no place and no person.
alter table public.tasks
  add column if not exists size_minutes integer check (size_minutes is null or size_minutes between 1 and 600),
  add column if not exists kind text check (kind is null or kind in ('call', 'errand', 'online', 'home', 'with_someone')),
  add column if not exists place text,
  add column if not exists person_id uuid references public.people(id) on delete set null;

comment on column public.tasks.size_minutes is 'Rough size in minutes (5, 30, 90, 240). Set by the LLM when the to-do is made.';
comment on column public.tasks.kind is 'call, errand, online, home or with_someone: same-kind to-dos come on the same day.';
comment on column public.tasks.place is 'Where it has to be done; matched against the day''s event locations.';
comment on column public.tasks.person_id is 'Who it needs; it comes on a day they are seeing them.';
