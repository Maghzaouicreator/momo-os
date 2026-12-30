-- Momo OS · Money: the payday summary.
-- Bank exports and transactions stay on their Mac (scripts/finance). Each payday
-- review publishes one summary: net worth, buckets, goals, loan, category
-- totals, flags and nudges. No transactions, merchants or account numbers.

create table public.finance_snapshots (
  id uuid primary key default gen_random_uuid(),
  as_of date not null,          -- the date the bank data runs to
  summary jsonb not null,       -- shape: scripts/finance/summary.mjs
  published_at timestamptz not null default now(),
  opened_at timestamptz         -- null: the payday card stays expanded on Today
);
create index finance_snapshots_recent_idx on public.finance_snapshots (published_at desc);

alter table public.finance_snapshots enable row level security;
create policy "owner has full access" on public.finance_snapshots
  for all to authenticated using (true) with check (true);

-- Opening the Money screen folds the payday card back to its compact form.
create function public.app_open_finance_snapshot(p_id uuid) returns void
language sql set search_path = public as $$
  update finance_snapshots set opened_at = now() where id = p_id and opened_at is null;
$$;

grant execute on function public.app_open_finance_snapshot(uuid) to authenticated;
