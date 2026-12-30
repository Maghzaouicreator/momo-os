-- Notes are sorted in any conversation with Claude (ADR 0001). A note Claude can't
-- sort with confidence stays waiting with one open question, asked at the next check-in.
alter table public.inbox add column question text;

comment on column public.inbox.question is
  'Open question on a note Claude could not sort with confidence; asked at the next check-in. Null = just waiting.';
