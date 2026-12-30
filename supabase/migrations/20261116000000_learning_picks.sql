-- Momo OS · Learning picks, richer
-- A pick says what it costs, what recognition it earns, and who else may pay.
-- And learning feeds the evidence ledger: progress on a resource logs course hours.

alter table public.resources
  add column provider text,                                   -- the course's site or channel
  add column cost text not null default 'free'
    check (cost in ('free', 'included', 'employer', 'paid')),  -- included: in a subscription they have; employer: may pay, they ask first
  add column recognition text not null default 'none'
    check (recognition in ('none', 'certificate', 'credential', 'well_known')),
  add column resumed boolean not null default false;          -- picking something back up (e.g. a course left at week 4)

-- Progress on a resource becomes course hours on its skill, once, as it moves.
create function public.resource_logs_hours() returns trigger
language plpgsql set search_path = public as $$
declare
  gained numeric;
begin
  if new.skill_id is null or new.est_hours is null or new.progress <= coalesce(old.progress, 0) then
    return new;
  end if;
  gained := round(new.est_hours * (new.progress - coalesce(old.progress, 0)) / 100, 1);
  if gained > 0 then
    insert into skill_evidence (skill_id, kind, title, hours, finished)
    values (new.skill_id, 'course', new.title, gained, new.progress >= 100);
  end if;
  return new;
end;
$$;

create trigger resource_progress_evidence
  after update of progress on public.resources
  for each row execute function public.resource_logs_hours();
