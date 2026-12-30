-- Momo OS · LinkedIn post ideas and drafts live in `drafts` too, but they aren't
-- networking. Leave them out of the week's networking counts (drafts prepared, sent).
CREATE OR REPLACE FUNCTION public.networking_week()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with p as (select networking n from profile where id = 1),
       wk as (select date_trunc('week', local_today())::date monday),
       nd as (select * from drafts where scope not in ('post_idea', 'linkedin_post', 'post_ask', 'event_post'))
  select jsonb_build_object(
    'monday', (select monday from wk),
    'target_drafts', case
      when (select n->>'until' from p) is not null and (select (n->>'until')::date from p) >= local_today()
        then coalesce((select (n->>'target_override')::int from p), (select (n->>'weekly_drafts')::int from p), 7)
      else coalesce((select (n->>'weekly_drafts')::int from p), 7) end,
    'focus', case
      when (select (n->>'until')::date from p) >= local_today() then (select n->>'focus' from p) end,
    'drafts_prepared', (select count(*) from nd where created_at >= (select monday from wk)),
    'sent', (select count(*) from nd where status = 'sent' and sent_at >= (select monday from wk)),
    'chats_booked', (select count(*) from people where stage in ('chat_booked', 'followed_up')
                       and updated_at >= (select monday from wk)),
    'connections_imported', (select count(*) from linkedin_connections)
  );
$function$;
