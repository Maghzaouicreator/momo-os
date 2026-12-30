-- Momo OS · People: what the app can change by hand.
-- Claude does most of the writing; here they correct a field or the summary,
-- adds a note or a thread, marks one done, says "talked today", or adds
-- someone with a name and a circle. Each change is logged for undo.

-- Add someone, or save their card. Only the keys present in p_fields change.
create function public.app_save_person(p_id uuid, p_fields jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  p_before people;
  p_after people;
  ev uuid;
  allowed text[] := array['name', 'circle', 'closeness', 'relationship', 'role', 'company', 'summary', 'met_on',
    'met_at', 'country', 'email', 'phone', 'birthday', 'rhythm_days'];
  k text;
  f jsonb := '{}';
begin
  for k in select jsonb_object_keys(p_fields) loop
    if k = any (allowed) then
      -- Empty text clears a field.
      f := f || jsonb_build_object(k, case when p_fields->>k is null or trim(p_fields->>k) = '' then null else p_fields->k end);
    end if;
  end loop;
  if f ? 'name' and f->>'name' is null then raise exception 'A name is needed'; end if;

  if p_id is null then
    if f->>'name' is null then raise exception 'A name is needed'; end if;
    insert into people (name, circle, closeness, stage, relationship, role, company, summary, met_on, met_at, country,
      email, phone, birthday, rhythm_days)
    select trim(r.name), coalesce(r.circle, 'friend'),
      coalesce(r.closeness, case coalesce(r.circle, 'friend') when 'family' then 'inner' when 'friend' then 'close' else 'known' end),
      case when r.circle = 'network' then 'found' end,
      r.relationship, r.role, r.company, r.summary, r.met_on, r.met_at, r.country, r.email, r.phone, r.birthday, r.rhythm_days
    from jsonb_populate_record(null::people, f) r
    returning * into p_after;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('insert', 'people', p_after.id::text, null, to_jsonb(p_after), 'New person: ' || p_after.name, 'app')
    returning id into ev;
    return jsonb_build_object('event_id', ev, 'id', p_after.id);
  end if;

  select * into p_before from people where id = p_id for update;
  if not found then raise exception 'No person %', p_id; end if;
  p_after := jsonb_populate_record(p_before, f);
  if f ? 'name' then p_after.name := trim(p_after.name); end if;
  -- Only the network circle is in the pipeline.
  if p_after.circle = 'network' then p_after.stage := coalesce(p_after.stage, 'found');
  else p_after.stage := null;
  end if;
  update people set
    name = p_after.name, circle = p_after.circle, closeness = p_after.closeness, stage = p_after.stage,
    relationship = p_after.relationship, role = p_after.role, company = p_after.company, summary = p_after.summary,
    met_on = p_after.met_on, met_at = p_after.met_at, country = p_after.country, email = p_after.email,
    phone = p_after.phone, birthday = p_after.birthday, rhythm_days = p_after.rhythm_days
  where id = p_id returning * into p_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'people', p_id::text, to_jsonb(p_before), to_jsonb(p_after), 'Updated ' || p_after.name, 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev, 'id', p_id);
end;
$$;

-- A note they add themselves becomes an interaction ("talked today" is a short one).
create function public.app_add_note(p_person_id uuid, p_text text, p_date date default null) returns jsonb
language plpgsql set search_path = public as $$
declare
  p people;
  x interactions;
  ev uuid;
begin
  select * into p from people where id = p_person_id;
  if not found then raise exception 'No person %', p_person_id; end if;
  if nullif(trim(p_text), '') is null then raise exception 'Write what happened'; end if;
  insert into interactions (occurred_on, text, source, person_ids)
  values (coalesce(p_date, local_today()), trim(p_text), 'app', array[p_person_id])
  returning * into x;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('insert', 'interactions', x.id::text, null, to_jsonb(x), p.name || ': ' || left(x.text, 60), 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev, 'id', x.id);
end;
$$;

-- Add or edit a thread: something to come back to, with or without a date.
create function public.app_save_thread(p_id uuid, p_person_id uuid, p_title text, p_due_on date) returns jsonb
language plpgsql set search_path = public as $$
declare
  t_before threads;
  t_after threads;
  ev uuid;
begin
  if nullif(trim(p_title), '') is null then raise exception 'Say what it is'; end if;
  if p_id is null then
    insert into threads (person_id, title, due_on) values (p_person_id, trim(p_title), p_due_on) returning * into t_after;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('insert', 'threads', t_after.id::text, null, to_jsonb(t_after), 'New thread: ' || t_after.title, 'app')
    returning id into ev;
  else
    select * into t_before from threads where id = p_id for update;
    if not found then raise exception 'No thread %', p_id; end if;
    update threads set title = trim(p_title), due_on = p_due_on where id = p_id returning * into t_after;
    insert into events_log (action, table_name, record_id, before, after, summary, source)
    values ('update', 'threads', p_id::text, to_jsonb(t_before), to_jsonb(t_after), 'Updated thread: ' || t_after.title, 'app')
    returning id into ev;
  end if;
  return jsonb_build_object('event_id', ev, 'id', t_after.id);
end;
$$;

create function public.app_set_thread_done(p_id uuid, p_done boolean) returns jsonb
language plpgsql set search_path = public as $$
declare
  t_before threads;
  t_after threads;
  ev uuid;
begin
  select * into t_before from threads where id = p_id for update;
  if not found then raise exception 'No thread %', p_id; end if;
  update threads set status = case when p_done then 'done' else 'open' end where id = p_id returning * into t_after;
  insert into events_log (action, table_name, record_id, before, after, summary, source)
  values ('update', 'threads', p_id::text, to_jsonb(t_before), to_jsonb(t_after),
    case when p_done then 'Done: ' else 'Reopened: ' end || t_after.title, 'app')
  returning id into ev;
  return jsonb_build_object('event_id', ev);
end;
$$;

grant execute on function public.app_save_person(uuid, jsonb) to authenticated;
grant execute on function public.app_add_note(uuid, text, date) to authenticated;
grant execute on function public.app_save_thread(uuid, uuid, text, date) to authenticated;
grant execute on function public.app_set_thread_done(uuid, boolean) to authenticated;
