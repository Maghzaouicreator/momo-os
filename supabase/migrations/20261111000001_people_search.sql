-- Momo OS · People: the connector side.
-- 1. A text edit clears a stale embedding only when the write didn't bring a
--    fresh one (the connector embeds as it writes; the app can't, so its edits
--    are re-embedded later by the connector).
-- 2. search_memory also searches people (who they are) and interactions (what
--    happened), so "who do I know in fintech?" or "who mentioned Denver?" work.

create or replace function public.people_clear_embedding() returns trigger
language plpgsql set search_path = extensions as $$ -- the vector = operator lives there
begin
  -- Compare the sources: generated columns aren't computed yet in a BEFORE trigger.
  if new.embedding is not distinct from old.embedding
     and (new.name, new.relationship, new.role, new.company, new.country, new.met_at, new.why_relevant,
          new.summary, new.aliases)
         is distinct from
         (old.name, old.relationship, old.role, old.company, old.country, old.met_at, old.why_relevant,
          old.summary, old.aliases) then
    new.embedding := null;
  end if;
  return new;
end;
$$;

create or replace function public.interactions_clear_embedding() returns trigger
language plpgsql set search_path = extensions as $$ -- the vector = operator lives there
begin
  if new.embedding is not distinct from old.embedding
     and (new.text, new.person_ids) is distinct from (old.text, old.person_ids) then
    new.embedding := null;
  end if;
  return new;
end;
$$;

create or replace function public.search_memory(
  query_text text,
  query_embedding extensions.vector(384),
  start_date date default null,
  end_date date default null,
  match_count int default 8
)
returns table (source text, id uuid, date date, content text, score double precision)
language sql stable set search_path = public, extensions as $$
  with docs as (
    select 'journal' as source, j.id, j.date, j.text as content, j.embedding, j.fts
    from journal j
    union all
    select 'weekly_summary', w.id, w.week,
      w.summary
        || coalesce(E'\nWins: ' || nullif(array_to_string(w.wins, '; '), ''), '')
        || coalesce(E'\nMisses: ' || nullif(array_to_string(w.misses, '; '), ''), ''),
      w.embedding, w.fts
    from weekly_summaries w
    union all
    select 'note', i.id, i.created_at::date, i.text, i.embedding, i.fts
    from inbox i
    union all
    -- Who someone is: dated by their last contact (or when added), so a date range finds recent people.
    select 'person', p.id, coalesce(p.last_contact_at, p.created_at)::date,
      concat_ws(' · ', p.name, nullif(concat_ws(', ', p.relationship, p.role, p.company), ''), p.country,
        p.summary),
      p.embedding, p.fts
    from people p
    union all
    -- What happened, with the names of who was there.
    select 'interaction', x.id, x.occurred_on,
      (select string_agg(p.name, ', ' order by p.name) from people p where p.id = any (x.person_ids))
        || ': ' || x.text,
      x.embedding, x.fts
    from interactions x
  ),
  filtered as (
    select * from docs
    where (start_date is null or docs.date >= start_date)
      and (end_date is null or docs.date <= end_date)
  ),
  semantic as (
    select f.source, f.id, row_number() over (order by f.embedding <=> query_embedding) as rank
    from filtered f
    where f.embedding is not null
    order by f.embedding <=> query_embedding
    limit match_count * 4
  ),
  keyword as (
    select f.source, f.id,
      row_number() over (order by ts_rank_cd(f.fts, websearch_to_tsquery('english', query_text)) desc) as rank
    from filtered f
    where f.fts @@ websearch_to_tsquery('english', query_text)
    limit match_count * 4
  )
  select f.source, f.id, f.date, f.content,
    coalesce(1.0 / (60 + s.rank), 0) + coalesce(1.0 / (60 + k.rank), 0) as score
  from filtered f
  left join semantic s on s.source = f.source and s.id = f.id
  left join keyword k on k.source = f.source and k.id = f.id
  where s.id is not null or k.id is not null
  order by score desc, f.date desc
  limit match_count;
$$;

revoke execute on function public.search_memory(text, extensions.vector, date, date, int) from public, anon;

-- An invite sent to someone's email links them to the event, so their card shows on Today that day.
create function public.event_invites_link_person() returns trigger
language plpgsql set search_path = public as $$
begin
  update events e set person_ids = e.person_ids || p.id
  from people p
  where e.id = new.event_id and lower(p.email) = lower(new.email) and not (p.id = any (e.person_ids));
  return null;
end;
$$;
create trigger link_person after insert on public.event_invites
  for each row execute function public.event_invites_link_person();
