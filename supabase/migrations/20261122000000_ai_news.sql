-- Momo OS · daily AI news from a cloud routine.
-- One row per day, written every morning by the routine through the connector
-- (save_ai_news). `items` is the day's list, most important first, at most five:
--   [{ "headline": "...", "why": "...", "url": "https://...", "source": "..." }]
-- An empty list is a quiet day: the run happened and found nothing major, so Today
-- says "Nothing major today". No row for a day means the run didn't happen, and
-- Today shows nothing. One row per day keeps a rewrite to one logged change, which
-- undo_action can revert like any other.
create table public.ai_news (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  items jsonb not null default '[]'
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The connector writes with the service role, which bypasses RLS; the app only reads.
alter table public.ai_news enable row level security;
create policy "owner has full access" on public.ai_news
  for all to authenticated using (true) with check (true);
