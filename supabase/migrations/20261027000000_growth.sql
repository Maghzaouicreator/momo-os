-- Momo OS · growth
-- The skill map (one per learning goal, see create_skill_map),
-- learning picks they commit to, the networking pipeline with drafts they
-- approve and send themselves, and their edits feeding the writing-style bank.

-- ---------------------------------------------------------------------------
-- Topics of a skill map. Empty until someone says what they want to learn.
-- ---------------------------------------------------------------------------

create table public.skill_roadmap (
  id text primary key,
  area text not null,
  area_sort smallint not null,
  topic text not null,
  sort smallint not null,
  subtopics text[] not null default '{}',
  summary text not null,
  suggested_target smallint not null check (suggested_target between 1 and 5),
  source text                      -- where the topic came from, when there is a page to open
);

alter table public.skill_roadmap enable row level security;
create policy "owner can read" on public.skill_roadmap for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Skills: an area, an optional roadmap topic, an order, and "not rated yet"
-- (current_level null) for topics added before they have assessed them.
-- ---------------------------------------------------------------------------

alter table public.skills
  add column area text,
  add column roadmap_id text references public.skill_roadmap (id),
  add column sort smallint,
  add column archived boolean not null default false;

alter table public.skills alter column current_level drop default;
alter table public.skills alter column current_level drop not null;

-- ---------------------------------------------------------------------------
-- Drafts: when they approved and sent them.
-- ---------------------------------------------------------------------------

alter table public.drafts
  add column approved_at timestamptz,
  add column sent_at timestamptz;

-- ---------------------------------------------------------------------------
-- App actions for decisions, logged for Undo.
-- ---------------------------------------------------------------------------

-- Approve a draft, possibly edited. An edit becomes a writing-style example
-- (the AI draft and their version), silently.
create function public.app_approve_draft(p_draft_id uuid, p_body text) returns jsonb
language plpgsql set search_path = public as $$
declare
  d_before drafts;
  d_after drafts;
  ev uuid;
  who text;
  edited boolean;
begin
  select * into d_before from drafts where id = p_draft_id for update;
  if not found then raise exception 'No draft %', p_draft_id; end if;
  select name into who from people where id = d_before.person_id;
  edited := trim(p_body) <> trim(d_before.body);

  if edited then
    insert into voice_examples (scope, ai_draft, their_version) values (d_before.scope, d_before.body, p_body);
  end if;

  update drafts set body = p_body, status = 'approved', approved_at = now()
  where id = p_draft_id returning * into d_after;

  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'drafts', p_draft_id::text, to_jsonb(d_before), to_jsonb(d_after),
    'Approved message' || coalesce(' to ' || who, '') || case when edited then ' (edited)' else '' end, 'app')
  returning id into ev;

  return jsonb_build_object('event_id', ev, 'edited', edited);
end;
$$;

create function public.app_reject_draft(p_draft_id uuid) returns jsonb
language plpgsql set search_path = public as $$
declare
  d_before drafts;
  d_after drafts;
  ev uuid;
begin
  select * into d_before from drafts where id = p_draft_id for update;
  if not found then raise exception 'No draft %', p_draft_id; end if;
  update drafts set status = 'rejected' where id = p_draft_id returning * into d_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'drafts', p_draft_id::text, to_jsonb(d_before), to_jsonb(d_after), 'Rejected a draft', 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

-- "Did you send it?" Yes moves the person to Sent; No puts the draft back.
create function public.app_confirm_sent(p_draft_id uuid, p_sent boolean) returns jsonb
language plpgsql set search_path = public as $$
declare
  d_before drafts;
  d_after drafts;
  p_before people;
  p_after people;
  ev uuid;
  stages text[] := array['found', 'drafted', 'sent', 'replied', 'chat_booked', 'followed_up'];
begin
  select * into d_before from drafts where id = p_draft_id for update;
  if not found then raise exception 'No draft %', p_draft_id; end if;

  if not p_sent then
    update drafts set status = 'pending', approved_at = null where id = p_draft_id returning * into d_after;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('update', 'drafts', p_draft_id::text, to_jsonb(d_before), to_jsonb(d_after), 'Draft kept for later', 'app')
    returning id into ev;
    return jsonb_build_object('event_id', ev);
  end if;

  update drafts set status = 'sent', sent_at = now() where id = p_draft_id returning * into d_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'drafts', p_draft_id::text, to_jsonb(d_before), to_jsonb(d_after), 'Marked a message sent', 'app')
  returning id into ev;

  if d_before.person_id is not null then
    select * into p_before from people where id = d_before.person_id for update;
    update people set
      stage = case when array_position(stages, stage) < 3 then 'sent' else stage end,
      last_contact_at = now()
    where id = d_before.person_id returning * into p_after;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('update', 'people', p_after.id::text, to_jsonb(p_before), to_jsonb(p_after),
      p_after.name || ': message sent', 'app');
  end if;

  return jsonb_build_object('event_id', ev);
end;
$$;

create function public.app_set_person_stage(p_person_id uuid, p_stage text) returns jsonb
language plpgsql set search_path = public as $$
declare
  p_before people;
  p_after people;
  ev uuid;
begin
  select * into p_before from people where id = p_person_id for update;
  if not found then raise exception 'No person %', p_person_id; end if;
  update people set stage = p_stage,
    last_contact_at = case when p_stage in ('sent', 'replied', 'chat_booked', 'followed_up') then now() else last_contact_at end
  where id = p_person_id returning * into p_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'people', p_person_id::text, to_jsonb(p_before), to_jsonb(p_after),
    p_before.name || ': ' || replace(p_before.stage, '_', ' ') || ' → ' || replace(p_stage, '_', ' '), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

-- Commit to a learning pick: it becomes a learning commitment (N sessions a
-- week) starting today. Reject keeps it out of future suggestions.
create function public.app_decide_resource(p_resource_id uuid, p_commit boolean, p_times_per_week int default 2)
returns jsonb
language plpgsql set search_path = public as $$
declare
  r_before resources;
  r_after resources;
  c commitments;
  ev uuid;
  goal uuid;
begin
  select * into r_before from resources where id = p_resource_id for update;
  if not found then raise exception 'No resource %', p_resource_id; end if;

  if not p_commit then
    update resources set status = 'rejected' where id = p_resource_id returning * into r_after;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('update', 'resources', p_resource_id::text, to_jsonb(r_before), to_jsonb(r_after),
      'Passed on ' || r_before.title, 'app') returning id into ev;
    return jsonb_build_object('event_id', ev);
  end if;

  update resources set status = 'active', start_date = coalesce(start_date, local_today())
  where id = p_resource_id returning * into r_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'resources', p_resource_id::text, to_jsonb(r_before), to_jsonb(r_after),
    'Committed to ' || r_before.title, 'app') returning id into ev;

  select goal_id into goal from skills where id = r_before.skill_id;
  insert into commitments (title, kind, resource_id, goal_id, cadence)
  values (r_before.title, 'learning', p_resource_id, goal,
    jsonb_build_object('per', 'week', 'times', greatest(1, least(p_times_per_week, 7))))
  returning * into c;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('insert', 'commitments', c.id::text, null, to_jsonb(c),
    'New learning commitment: ' || c.title || ', ' || p_times_per_week || '× a week', 'app');

  return jsonb_build_object('event_id', ev, 'commitment_id', c.id);
end;
$$;

grant execute on function public.app_approve_draft(uuid, text) to authenticated;
grant execute on function public.app_reject_draft(uuid) to authenticated;
grant execute on function public.app_confirm_sent(uuid, boolean) to authenticated;
grant execute on function public.app_set_person_stage(uuid, text) to authenticated;
grant execute on function public.app_decide_resource(uuid, boolean, int) to authenticated;

alter publication supabase_realtime add table public.drafts, public.people, public.resources;
