-- People schedules: someone's usual week (work, school, gym), so the calendar can
-- overlay it and Claude knows when they're free before suggesting a plan.
-- Shape (validated in the app and the mcp tool, not here):
-- { "timezone": "America/New_York", "note": "...", "updated_on": "2026-11-08",
--   "blocks": [{ "label": "Work", "kind": "work|school|gym|other", "days": [1,2],  -- ISO weekdays, 1 = Monday
--                "start": "12:00", "end": "20:00", "every_weeks": 2, "anchor": "2026-11-21",
--                "soft": true, "note": "..." }] }
alter table public.people add column if not exists schedule jsonb;
comment on column public.people.schedule is 'Their usual week: recurring blocks for the calendar overlay and for planning with them.';
