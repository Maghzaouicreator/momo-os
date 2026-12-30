-- Momo OS · what they really sent teaches their writing style.
-- When they confirm a LinkedIn note was sent and it differs from the approved
-- draft (they changed it in LinkedIn), they can paste the final text. It becomes
-- the draft's body and a writing-style example (approved draft → what they sent).

create function public.app_confirm_sent_text(p_draft_id uuid, p_text text) returns jsonb
language plpgsql set search_path = public as $$
declare
  d drafts;
  r jsonb;
begin
  select * into d from drafts where id = p_draft_id for update;
  if not found then raise exception 'No draft %', p_draft_id; end if;
  if nullif(trim(p_text), '') is null then raise exception 'Paste the message you sent'; end if;

  if trim(p_text) <> trim(d.body) then
    insert into voice_examples (scope, ai_draft, their_version) values (d.scope, d.body, trim(p_text));
    update drafts set body = trim(p_text) where id = p_draft_id;
  end if;
  r := public.app_confirm_sent(p_draft_id, true);
  return r || jsonb_build_object('learned', trim(p_text) <> trim(d.body));
end;
$$;

grant execute on function public.app_confirm_sent_text(uuid, text) to authenticated;
