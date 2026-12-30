-- Momo OS · LinkedIn posts: a post idea can be saved for later.
-- Posts live in drafts, told apart by scope (post_idea, linkedin_post, post_ask, event_post;
-- scope is free text, so nothing to change there). This only widens the status check to
-- allow 'saved'. Until it is applied, "Save for later" in the app says it can't save yet.

alter table public.drafts drop constraint if exists drafts_status_check;
alter table public.drafts
  add constraint drafts_status_check check (status in ('pending', 'approved', 'sent', 'rejected', 'saved'));
