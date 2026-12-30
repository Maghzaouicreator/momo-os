-- Momo OS · People tab with gifts.
-- People now has circles: 'network' (the networking pipeline, as before) and
-- 'family' / 'friend' (the People tab). Family and friends have a relationship
-- and a birthday (MM-DD, no year), and no pipeline stage.
-- Gifts belong to a person, or to no one: "Other" (for the house, or several
-- people). Each goes idea → bought → given.

alter table public.people alter column stage drop not null;
alter table public.people add column circle text not null default 'network'
  check (circle in ('network', 'family', 'friend'));
alter table public.people add column relationship text; -- "Wife", "Mom", "Brother"
alter table public.people add column birthday text check (birthday ~ '^\d{2}-\d{2}$'); -- "05-22"
alter table public.people add constraint people_stage_for_network
  check ((circle = 'network') = (stage is not null));

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references public.people (id) on delete set null, -- null: Other (the house, several people)
  title text not null,
  notes text,          -- their words: size, colour, why
  link text,           -- where to buy it, when they gave one
  status text not null default 'idea' check (status in ('idea', 'bought', 'given')),
  bought_at timestamptz,
  given_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gifts_person_idx on public.gifts (person_id, status);

alter table public.gifts enable row level security;
create policy "owner has full access" on public.gifts
  for all to authenticated using (true) with check (true);

-- The app moves a gift along: idea → bought → given (or back), logged for undo.
create function public.app_set_gift_status(p_gift_id uuid, p_status text) returns jsonb
language plpgsql set search_path = public as $$
declare
  g_before gifts;
  g_after gifts;
  ev uuid;
  msg text;
begin
  select * into g_before from gifts where id = p_gift_id for update;
  if not found then raise exception 'No gift %', p_gift_id; end if;
  update gifts set status = p_status, updated_at = now(),
    bought_at = case when p_status = 'idea' then null when p_status = 'bought' then coalesce(bought_at, now()) else bought_at end,
    given_at = case when p_status = 'given' then now() else null end
  where id = p_gift_id returning * into g_after;
  msg := case p_status when 'bought' then 'Bought: ' when 'given' then 'Given: ' else 'Back to ideas: ' end || g_before.title;

  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'gifts', p_gift_id::text, to_jsonb(g_before), to_jsonb(g_after), msg, 'app')
  returning id into ev;

  return jsonb_build_object('event_id', ev, 'summary', msg);
end;
$$;

grant execute on function public.app_set_gift_status(uuid, text) to authenticated;
