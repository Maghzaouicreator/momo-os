-- The app refreshes when a payday summary lands while it's open.
alter publication supabase_realtime add table public.finance_snapshots;
