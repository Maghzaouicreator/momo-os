-- Momo OS · LinkedIn messages are connection notes.
-- Without LinkedIn Premium they can only reach new people with the note sent
-- with a connection request, which LinkedIn caps at 200 characters.

alter table public.drafts
  add constraint drafts_linkedin_note_length
  check (scope not in ('coffee_chat', 'follow_up', 'linkedin_outreach') or char_length(body) <= 200);

create or replace function public.app_approve_draft(p_draft_id uuid, p_body text) returns jsonb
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
  if d_before.scope in ('coffee_chat', 'follow_up', 'linkedin_outreach') and char_length(p_body) > 200 then
    raise exception 'A LinkedIn note is 200 characters at most (this one is %)', char_length(p_body);
  end if;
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
