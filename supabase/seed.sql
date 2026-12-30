-- Local development only (supabase db reset). Never runs on a hosted project.
-- Maya is made up: a product designer in Chicago who is learning data analysis,
-- training for a half marathon and saving for a trip. Everyone and everything
-- around her is made up too. Sign in at http://localhost:5173 with:
--   maya@momo.test / local-dev-password

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
) values (
  '00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated',
  'maya@momo.test', crypt('local-dev-password', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
);
insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
values (
  gen_random_uuid(), '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111',
  '{"sub":"11111111-1111-1111-1111-111111111111","email":"maya@momo.test"}', 'email', now(), now(), now()
);

update public.profile set
  name = 'Maya', timezone = 'America/Chicago', wake_time = '07:00', checkin_time = '21:00', onboarded_at = now(),
  goals_summary = 'Moving from product design toward data analysis, while training for a first half marathon and saving for Japan.',
  life_rules = '{"One social plan a week","No work after 7 pm"}'
where id = 1;

-- Goals ----------------------------------------------------------------------
select public.create_skill_map('Learning: move into data analysis', 'Lead the analysis on one product decision at work',
  public.local_today() + 240, '[
  {"id":"spreadsheets","name":"Spreadsheets","area":"Foundations","area_sort":1,"summary":"Clean and summarise a messy export without code.","subtopics":["Pivot tables","Lookups"],"requires":[],"target":3,"stage":1},
  {"id":"statistics","name":"Statistics","area":"Foundations","area_sort":1,"summary":"Tell a real change from noise.","subtopics":["Distributions","Confidence intervals","A/B tests"],"requires":[],"target":4,"stage":1},
  {"id":"sql","name":"SQL","area":"Working with data","area_sort":2,"summary":"Answer your own questions from the warehouse.","subtopics":["Joins","Grouping","Window functions"],"requires":["spreadsheets"],"target":4,"stage":2},
  {"id":"python","name":"Python for analysis","area":"Working with data","area_sort":2,"summary":"Repeat an analysis with one command.","subtopics":["pandas","Notebooks"],"requires":["sql"],"target":3,"stage":3},
  {"id":"charts","name":"Charts","area":"Telling the story","area_sort":3,"summary":"Pick the chart that makes the point.","subtopics":["Chart choice","Dashboards"],"requires":["spreadsheets"],"target":4,"stage":2},
  {"id":"storytelling","name":"Presenting findings","area":"Telling the story","area_sort":3,"summary":"Turn an analysis into a decision.","subtopics":["Recommendations","Caveats"],"requires":["charts"],"target":4,"stage":3},
  {"id":"metrics","name":"Product metrics","area":"Telling the story","area_sort":3,"summary":"Choose the number that matters for a feature.","subtopics":["Activation","Retention"],"requires":["statistics"],"target":4,"stage":2}
]'::jsonb, 'app');
insert into public.goals (id, title, target, horizon) values
  ('22222222-0000-0000-0000-000000000001', 'Health: run a half marathon', 'Finish the spring half without walking', public.local_today() + 120),
  ('22222222-0000-0000-0000-000000000002', 'Family: be there for the everyday things', null, null),
  ('22222222-0000-0000-0000-000000000003', 'Money: two weeks in Japan', '$4,500 saved', public.local_today() + 200);

insert into public.skill_evidence (skill_id, kind, title, hours, finished, occurred_on, scope, people_helped, outcome)
select s.id, v.kind, v.title, v.hours, v.finished, public.local_today() - v.ago, 'personal', v.helped, v.outcome
from public.skills s join (values
  ('Spreadsheets', 'project', 'Research tracker for the design team', 6, false, 30, 5, 'Weekly summary takes 10 minutes instead of an hour'),
  ('Spreadsheets', 'course', 'Pivot tables, start to finish', 3, true, 45, null, null),
  ('SQL', 'course', 'SQL basics', 4, false, 12, null, null),
  ('SQL', 'practice', 'Queried the signup funnel', 2, false, 4, null, null),
  ('Statistics', 'course', 'Statistics for product people', 3, false, 20, null, null),
  ('Charts', 'practice', 'Redrew three team dashboards', 2, false, 9, null, null)
) as v(skill, kind, title, hours, finished, ago, helped, outcome) on s.name = v.skill;

-- Commitments and what happened ------------------------------------------------
insert into public.commitments (title, cadence, preferred_time, goal_id, created_at) values
  ('Run', '{"per":"week","times":3,"days":["tue","thu","sat"]}', 'mornings', '22222222-0000-0000-0000-000000000001', now() - interval '60 days'),
  ('Read 20 pages', '{"per":"week","times":5}', 'before bed', null, now() - interval '60 days'),
  ('Call Mom', '{"per":"week","times":1}', 'weekend', '22222222-0000-0000-0000-000000000002', now() - interval '60 days'),
  ('SQL practice', '{"per":"week","times":3}', 'evenings', (select id from public.goals where title like 'Learning:%'), now() - interval '40 days');
insert into public.occurrences (commitment_id, occurred_on, status, skip_reason)
select c.id, public.local_today() - d, case when (d * 7 + length(c.title)) % 9 = 0 then 'skipped' else 'done' end,
  case when (d * 7 + length(c.title)) % 9 = 0 then 'tired' end
from public.commitments c cross join generate_series(1, 38) d
where (d * 5 + length(c.title) * 3) % 7 < (c.cadence ->> 'times')::int;

insert into public.tasks (title, due_at, notes, priority) values
  ('Send the trip dates to Priya', (public.local_today() + time '20:00') at time zone 'America/Chicago', null, 1),
  ('Book a dentist cleaning', now() - interval '2 days', null, 2),
  ('Renew passport', now() + interval '9 days', 'needed for Japan', 1),
  ('Frame the lake photos', null, null, 3),
  ('Fix the bike brakes', null, 'squeaks since October', 2);

insert into public.briefs (date, priorities, notes, source) values
  (public.local_today(), array['Send the trip dates to Priya', 'Easy 5K before work', 'Book the dentist'], 'Gym bag by the door', 'checkin');
insert into public.inbox (text, source) values
  ('ask Leo what size running jacket he wears', 'shortcut'),
  ('idea: compare drop-off before and after the new signup screen', 'shortcut');

insert into public.journal (date, kind, text, mood, energy, tags) values
  (public.local_today() - 1, 'checkin', 'Good run along the lake, then a long afternoon of reviews. The signup query finally gave me a number I trust.', 4, 3, '{running,sql}'),
  (public.local_today() - 3, 'checkin', 'Tired. Skipped the run and scrolled too late. I keep saying I want to read more and then the phone wins.', 2, 2, '{tired,sleep}'),
  (public.local_today() - 7, 'checkin', 'Soccer ran late, so no Python tonight. This weekend for sure.', 4, 3, '{soccer,python}'),
  (public.local_today() - 14, 'checkin', 'Great game tonight. I''ll start Python tomorrow, I mean it.', 5, 4, '{soccer,python}'),
  (public.local_today() - 21, 'checkin', 'Joined the work soccer league. Also, this is the month I learn Python. It keeps coming up at work.', 4, 4, '{soccer,python}'),
  (public.local_today() - 6, 'checkin', 'Dinner with Mom and Dad. Leo is thinking about the spring half too, that would be fun.', 5, 4, '{family,running}');

-- Places and calendar ------------------------------------------------------------
insert into public.places (name, address, travel_minutes) values
  ('Home', null, 0), ('Studio', 'River North', 25), ('Dentist', 'Lincoln Square', 15), ('Lakefront trail', null, 10), ('Mom and Dad''s', 'Oak Park', 40);
create function pg_temp.bucket(id text, name text, kind text, monthly int, balance int, expected int, funded int) returns jsonb
language sql immutable as $$ select jsonb_build_object('id', id, 'name', name, 'kind', kind, 'monthly', monthly,
  'planned_monthly', monthly, 'adjustment', null, 'balance', balance, 'pace_monthly', null, 'last', jsonb_build_object(
  'payday', public.local_today() - 3, 'partial', false, 'expected', expected, 'funded', funded,
  'status', case when funded < expected then 'short' else 'funded' end)) $$;
-- Local wall-clock times, so the week looks like a week whenever this runs.
create function pg_temp.at(days int, hhmm time) returns timestamptz language sql stable
  as $$ select (public.local_today() + days + hhmm) at time zone 'America/Chicago' $$;
insert into public.events (title, starts_at, ends_at, location) values
  ('Design critique', pg_temp.at(0, '10:30'), pg_temp.at(0, '11:15'), 'Studio'),
  ('Research readout', pg_temp.at(0, '14:00'), pg_temp.at(0, '15:00'), 'Studio'),
  ('Soccer', pg_temp.at(0, '18:30'), pg_temp.at(0, '19:45'), 'Lincoln Park'),
  ('Soccer', pg_temp.at(-7, '18:30'), pg_temp.at(-7, '20:30'), 'Lincoln Park'),
  ('Soccer', pg_temp.at(-14, '18:30'), pg_temp.at(-14, '20:30'), 'Lincoln Park'),
  ('SQL study group', pg_temp.at(8, '18:30'), pg_temp.at(8, '19:45'), 'Harold Washington Library'),
  ('Dentist', pg_temp.at(1, '09:30'), pg_temp.at(1, '10:15'), 'Dentist'),
  ('Roadmap planning', pg_temp.at(1, '13:00'), pg_temp.at(1, '14:30'), 'Studio'),
  ('Coffee with Jonah', pg_temp.at(2, '08:30'), pg_temp.at(2, '09:15'), 'Corner cafe'),
  ('Dinner with Priya', pg_temp.at(3, '19:00'), pg_temp.at(3, '21:00'), 'Lula Cafe'),
  ('Long run, 8 miles', pg_temp.at(4, '08:00'), pg_temp.at(4, '09:40'), 'Lakefront trail'),
  ('Usability sessions', pg_temp.at(5, '11:00'), pg_temp.at(5, '15:00'), 'Studio'),
  ('Mom''s birthday lunch', pg_temp.at(6, '12:30'), pg_temp.at(6, '15:00'), 'Mom and Dad''s');
insert into public.events (title, starts_at, ends_at, private) values
  ('Therapy', pg_temp.at(1, '17:00'), pg_temp.at(1, '17:50'), true);

-- People ---------------------------------------------------------------------------
insert into public.people (id, name, circle, closeness, relationship, birthday, role, company, stage, summary, why_relevant, met_at) values
  ('33333333-0000-0000-0000-000000000001', 'Mom', 'family', 'inner', 'Mom', to_char(public.local_today() + 6, 'MM-DD'), null, null, null, 'Gardens, texts photos of everything she grows.', null, null),
  ('33333333-0000-0000-0000-000000000002', 'Leo', 'family', 'inner', 'Brother', to_char(public.local_today() + 70, 'MM-DD'), 'Teacher', null, null, 'Teaches seventh grade science. Getting back into running.', null, null),
  ('33333333-0000-0000-0000-000000000003', 'Priya Nair', 'friend', 'close', 'College friend', null, 'Product manager', 'Ledgerly', null, 'Works in fintech at Ledgerly. Planning the Japan trip with Maya.', null, 'College'),
  ('33333333-0000-0000-0000-000000000004', 'Jonah Reyes', 'friend', 'close', 'Friend', null, 'Chef', null, null, 'Opening a small bakery in the spring.', null, 'Running club'),
  ('33333333-0000-0000-0000-000000000005', 'Sara Lindqvist', 'network', 'known', null, null, 'Analytics lead', 'Northwind Health', 'found', 'Moved from design into analytics.', 'Made the same move from design to analytics', 'A meetup talk'),
  ('33333333-0000-0000-0000-000000000006', 'Marcus Bell', 'network', 'known', null, null, 'Data analyst', 'Parcelway', 'sent', null, 'Runs the monthly SQL study group', null);
insert into public.interactions (occurred_on, text, place, person_ids) values
  (public.local_today() - 6, 'Dinner. Leo might sign up for the spring half.', 'Mom and Dad''s', '{33333333-0000-0000-0000-000000000001,33333333-0000-0000-0000-000000000002}'),
  (public.local_today() - 15, 'Compared flights. Priya prefers going in the first half of the month.', 'Phone', '{33333333-0000-0000-0000-000000000003}'),
  (public.local_today() - 70, 'Tried his sourdough. He is looking at a space for the bakery.', 'His place', '{33333333-0000-0000-0000-000000000004}');
insert into public.threads (person_id, title, due_on) values
  ('33333333-0000-0000-0000-000000000004', 'How the lease for the bakery went', public.local_today() + 2),
  ('33333333-0000-0000-0000-000000000003', 'Settle the trip dates', public.local_today());
insert into public.gifts (person_id, title, notes, status) values
  ('33333333-0000-0000-0000-000000000001', 'Seed box from the botanic garden shop', 'She mentioned wanting heirloom tomatoes', 'idea'),
  ('33333333-0000-0000-0000-000000000002', 'Running jacket', 'ask his size', 'idea');

insert into public.drafts (scope, person_id, body, why) values
  ('coffee_chat', '33333333-0000-0000-0000-000000000005',
   'Hi Sara, your talk on moving from design to analytics stuck with me. I''m a product designer making the same move. Open to a quick 15 min chat on how you started?',
   'She made the move you want to make');

insert into public.resources (title, source, provider, url, skill_id, why, est_hours, status, progress) select
  'Window functions by example', 'other', 'Sample course', null, id,
  E'Rank, compare and total rows without leaving SQL.\nThe signup question you keep asking needs exactly this.', 2, 'suggested', 0
from public.skills where name = 'SQL';
insert into public.resources (title, source, provider, url, skill_id, why, est_hours, status, progress, start_date)
select 'SQL basics', 'other', 'Sample course', null, id, 'The base for every question you want to answer.', 8, 'active', 50, public.local_today() - 4
from public.skills where name = 'SQL';
insert into public.voice_examples (scope, their_version) values
  ('coffee_chat', 'Hi Ana, loved your piece on onboarding metrics. I''m a product designer learning analytics. Would you be up for a quick 15 min chat?'),
  ('coffee_chat', 'Hey Tom, we met at the design meetup in May. I''m digging into SQL now and thought of you. Coffee sometime?');
-- A lived-in year: history, so every chart and list has something true to show ----------

update public.events set person_ids = '{33333333-0000-0000-0000-000000000004}' where title = 'Coffee with Jonah';
update public.events set person_ids = '{33333333-0000-0000-0000-000000000003}' where title = 'Dinner with Priya';
update public.events set person_ids = '{33333333-0000-0000-0000-000000000001,33333333-0000-0000-0000-000000000002}' where title = 'Mom''s birthday lunch';

insert into public.occurrences (commitment_id, occurred_on, status)
select c.id, public.local_today() - d, 'done'
from public.commitments c cross join generate_series(39, 82) d
where (d * 5 + length(c.title) * 3) % 8 < (c.cadence ->> 'times')::int - 1;

-- The one she keeps meaning to start.
insert into public.commitments (title, cadence, preferred_time, goal_id, created_at) values
  ('Python practice', '{"per":"week","times":2}', 'evenings', (select id from public.goals where title like 'Learning:%'), now() - interval '21 days');
insert into public.occurrences (commitment_id, occurred_on, status, skip_reason, note)
select c.id, public.local_today() - v.ago, 'skipped', v.reason, v.note
from public.commitments c, (values (2, 'busy', 'soccer practice'), (7, 'busy', 'soccer ran late'), (9, 'tired', null),
  (14, 'busy', 'soccer'), (16, 'busy', 'soccer practice')) as v(ago, reason, note)
where c.title = 'Python practice';

insert into public.people (id, name, circle, closeness, relationship, birthday, role, company, stage, summary, why_relevant, met_at, last_contact_at) values
  ('33333333-0000-0000-0000-000000000007', 'Dad', 'family', 'inner', 'Dad', to_char(public.local_today() + 150, 'MM-DD'), null, null, null, 'Fixes everything twice. Wants to see the bakery when it opens.', null, null, null),
  ('33333333-0000-0000-0000-000000000008', 'Tessa Moreau', 'friend', 'close', 'Roommate from first apartment', to_char(public.local_today() + 23, 'MM-DD'), 'Nurse', null, null, 'Works nights, so lunch beats dinner.', null, 'First apartment', null),
  ('33333333-0000-0000-0000-000000000009', 'Owen Clarke', 'work', 'known', null, null, 'Data engineer', 'Fieldnote', null, 'Owns the signup tables. Happy to answer schema questions.', null, 'Work', null),
  ('33333333-0000-0000-0000-000000000010', 'Imani Brooks', 'network', 'known', null, null, 'Head of product analytics', 'Tallgrass', 'chat_booked', null, 'Hires designers who can query', 'Design meetup', now() - interval '3 days'),
  ('33333333-0000-0000-0000-000000000011', 'Felix Aubry', 'network', 'known', null, null, 'Product analyst', 'Northwind Health', 'replied', null, 'Works with Sara; offered to share a case study', null, now() - interval '5 days'),
  ('33333333-0000-0000-0000-000000000012', 'Dana Whitlock', 'network', 'known', null, null, 'Analytics manager', 'Fieldstone', 'found', null, 'Wrote about cutting a dashboard down to three numbers', null, null);
insert into public.interactions (occurred_on, text, person_ids)
select public.local_today() - v.first - n * v.every, v.text, array[v.id::uuid]
from (values
  ('33333333-0000-0000-0000-000000000001', 9, 8, 9, 'Called. Garden update.'),
  ('33333333-0000-0000-0000-000000000002', 13, 15, 4, 'Texted about training.'),
  ('33333333-0000-0000-0000-000000000003', 29, 17, 2, 'Lunch near the studio.'),
  ('33333333-0000-0000-0000-000000000008', 11, 26, 2, 'Lunch before her shift.')
) as v(id, first, every, times, text) cross join lateral generate_series(0, v.times - 1) n;
insert into public.gifts (person_id, title, notes, link, status, bought_at) values
  ('33333333-0000-0000-0000-000000000001', 'Linen gardening apron', 'Hers is falling apart', 'https://example.com/apron', 'bought', now() - interval '4 days'),
  ('33333333-0000-0000-0000-000000000008', 'Good headphones for the night shift', null, null, 'idea', null),
  (null, 'Board game for family dinners', null, null, 'idea', null);

-- Growth: the week's short courses, things worth a look, target roles and a small quest.
insert into public.resources (title, source, provider, url, skill_id, why, est_hours, status, cost)
select v.title, 'other', v.provider, 'https://example.com/course', s.id, v.learn || E'\n' || v.why, v.hours, 'suggested', v.cost
from (values
  ('Is this change real?', 'Sample University', 'Statistics', 3, 'free', 'Confidence intervals and sample size, using real product tests.', 'You called last week''s signup bump a win. This tells you if it was.'),
  ('Charts that make a point', 'Sample Studio', 'Charts', 2, 'free', 'Choose the chart from the question, then cut everything else.', 'You already redraw dashboards. This gives you the rules behind your instinct.'),
  ('Your first pandas notebook', 'Sample Academy', 'Python for analysis', 4, 'included', 'Load a file, clean it, group it, chart it.', 'The next step after SQL, and the one you keep putting off.'),
  ('Present one number', 'Sample Studio', 'Presenting findings', 1, 'free', 'A five-minute structure for walking a team through a finding.', 'Your research readouts are good. This makes the data ones land the same way.')
) as v(title, provider, skill, hours, cost, learn, why) join public.skills s on s.name = v.skill;
insert into public.resources (title, source, provider, url, why, est_hours, status, start_date) values
  ('How three teams picked their activation metric', 'youtube', 'Sample Talks', 'https://example.com/talk', 'Three honest accounts, including the one that chose wrong.', 0.5, 'suggested', public.local_today() - 6),
  ('A designer''s first year in analytics', 'blog', 'Sample Journal', 'https://example.com/article', 'She made the move you want to make, and lists what she would skip.', 0.2, 'suggested', public.local_today() - 11),
  ('Reading a funnel without fooling yourself', 'blog', 'Sample Journal', 'https://example.com/funnel', 'Short, and exactly the signup question from your check-in.', 0.25, 'suggested', public.local_today() - 19);
insert into public.roles (id, company, title, source, checked_on) values
  ('tallgrass-pa', 'Tallgrass', 'Product analyst', 'https://example.com/role', public.local_today() - 5),
  ('northwind-pa', 'Northwind Health', 'Product analyst', 'https://example.com/role', public.local_today() - 5);
insert into public.role_requirements (role_id, label, roadmap_id, min_progress, weight)
select v.role, v.label, s.roadmap_id, v.min, v.weight
from (values
  ('tallgrass-pa', 'SQL', 'SQL', 50, 'must'), ('tallgrass-pa', 'Experiment design', 'Statistics', 40, 'must'),
  ('tallgrass-pa', 'Clear visuals', 'Charts', 30, 'plus'),
  ('northwind-pa', 'SQL', 'SQL', 40, 'must'), ('northwind-pa', 'Product metrics', 'Product metrics', 40, 'must'),
  ('northwind-pa', 'Python', 'Python for analysis', 30, 'plus')
) as v(role, label, skill, min, weight) join public.skills s on s.name = v.skill;
insert into public.quests (skill_id, title, why, minutes, week)
select id, 'Find the step where most signups stop', 'One query answers the question you raised in Tuesday''s critique.', 30,
  public.local_today() - (extract(isodow from public.local_today())::int - 1)
from public.skills where name = 'SQL';

insert into public.weekly_summaries (week, summary, wins, misses)
select public.local_today() - (extract(isodow from public.local_today())::int - 1) - 7 * n, v.summary, v.wins, v.misses
from (values
  (1, 'A strong week for SQL, a thin one for sleep.', '{"First query the team used","Two good runs"}'::text[], '{"Read only twice"}'::text[]),
  (2, 'Family week. Training held.', '{"Dinner with Mom and Dad","Three runs"}', '{"No SQL practice"}'),
  (3, 'Busy at work, kept the basics.', '{"Shipped the signup redesign"}', '{"Skipped the long run"}')
) as v(n, summary, wins, misses);

insert into public.drafts (scope, body, why) values
  ('post_idea', 'The signup chart everyone liked was answering the wrong question',
   E'Angle: what a designer notices when they finally query the data themselves\nWhy now: you ran your first real funnel query this week\nFrom: your check-in');

insert into public.ai_news (day, items) values (public.local_today(), '[
  {"headline":"Sample story: assistants learn to explain a chart, not only draw it","why":"Made up for this demo. A real one says why it matters to what you are learning.","url":"https://example.com/news/1","source":"Sample News"},
  {"headline":"Sample story: a small study on how teams check AI-written queries","why":"Made up for this demo. You are learning SQL, so checking queries is close to home.","url":"https://example.com/news/2","source":"Sample News"}
]');

-- Finance: one summary per payday. Only summaries exist here, never transactions.
insert into public.finance_snapshots (as_of, published_at, opened_at, summary)
select d.day, d.day + time '18:00', now(), jsonb_build_object(
  'version', 1, 'as_of', d.day, 'next_payday', d.day + 14, 'partial', false, 'missing', '[]'::jsonb,
  'period', jsonb_build_object('from', d.day - 14, 'to', d.day, 'paydays', jsonb_build_array(d.day)),
  'net_worth', 14820 - d.n * 640 + (d.n % 3) * 170, 'cash_on_hand', 6180 - d.n * 210, 'investments', 15900 - d.n * 260,
  'debts', jsonb_build_object('card', 310, 'student_loan', 6950 + d.n * 170),
  'loan', jsonb_build_object('balance', 6950 + d.n * 170, 'rate', 0.045, 'payment', 170, 'payoff', d.day + 570),
  'buckets', jsonb_build_array(
    pg_temp.bucket('rent', 'Rent', 'non_negotiable', 1450, null, 725, 725),
    pg_temp.bucket('bills', 'Bills', 'non_negotiable', 260, null, 130, 130),
    pg_temp.bucket('emergency', 'Emergency fund', 'non_negotiable', 300, 4100, 150, 150),
    pg_temp.bucket('japan', 'Japan', 'flexible', 500, 2350 - d.n * 240, 250, 250),
    pg_temp.bucket('groceries', 'Groceries', 'flexible', 480, 120, 240, 240),
    pg_temp.bucket('fun', 'Fun', 'flexible', 320, 35, 160, 110)),
  'goals', jsonb_build_array(
    jsonb_build_object('id', 'japan', 'name', 'Two weeks in Japan', 'note', 'With Priya, first half of the month', 'target', 4500,
      'saved', 2350 - d.n * 240, 'progress', round((2350 - d.n * 240) / 4500.0, 2), 'plan_monthly', 500, 'pace_monthly', 480,
      'eta_at_plan', d.day + 135, 'eta_at_pace', d.day + 140, 'deadline', d.day + 200, 'paydays_left', 14,
      'needed_per_payday', 154, 'status', 'on_track', 'shortfall', 0),
    jsonb_build_object('id', 'emergency', 'name', 'Three months of costs', 'note', null, 'target', 6000, 'saved', 4100,
      'progress', 0.68, 'plan_monthly', 300, 'pace_monthly', 300, 'eta_at_plan', d.day + 190, 'eta_at_pace', d.day + 190,
      'deadline', null, 'status', 'on_track', 'shortfall', 0)),
  'categories', '[{"id":"groceries","amount":412,"avg":430,"change_pct":-4},{"id":"eating_out","amount":236,"avg":190,"change_pct":24},{"id":"transport","amount":88,"avg":90,"change_pct":-2},{"id":"health","amount":64,"avg":70,"change_pct":-9},{"id":"shopping","amount":140,"avg":165,"change_pct":-15}]'::jsonb,
  'flags', '[{"level":"watch","title":"Eating out is up 24%","detail":"$46 above your usual month. Still inside the plan."},{"level":"info","title":"3 transactions to sort","detail":"Two transfers and one refund"}]'::jsonb,
  'nudges', '["At this pace Japan is paid for ten weeks before you need it."]'::jsonb)
from (select n, public.local_today() - 3 - n * 14 as day from generate_series(0, 8) n) d;

-- How she uses the app, for the overnight routine to learn from: Money is hardly opened, long courses are passed on.
insert into public.screen_visits (day, screen, visits)
select public.local_today() - d, s.screen, 1 + d % 3
from generate_series(1, 38) d join (values ('today', 1), ('calendar', 2), ('people', 2), ('growth', 3), ('commitments', 3), ('money', 33)) as s(screen, every)
  on d % s.every = 0;
insert into public.resources (title, source, provider, url, skill_id, why, est_hours, status, updated_at)
select v.title, 'other', v.provider, 'https://example.com/course', s.id, 'Sample course', v.hours, v.status, now() - make_interval(days => v.ago)
from (values
  ('Python bootcamp', 'Sample Academy', 'Python for analysis', 40, 'rejected', 5),
  ('Data analysis, the full path', 'Sample University', 'Python for analysis', 60, 'rejected', 12),
  ('Statistics, the lecture series', 'Sample University', 'Statistics', 12, 'rejected', 19),
  ('SQL masterclass', 'Sample Academy', 'SQL', 9, 'rejected', 26),
  ('Joins in 40 minutes', 'Sample Talks', 'SQL', 0.7, 'done', 6),
  ('What a p-value is, and isn''t', 'Sample Journal', 'Statistics', 0.3, 'done', 13),
  ('Three charts to stop using', 'Sample Studio', 'Charts', 0.5, 'done', 20)
) as v(title, provider, skill, hours, status, ago) join public.skills s on s.name = v.skill;

-- What Claude wrote when the overnight routine ran on this data (evals/results/demo.json), word for word.
insert into public.learnings (learned_on, noticed, change) values (public.local_today(),
  'You passed on all four long courses (9 to 60 hours) and took three things under an hour, like "Joins in 40 minutes".',
  'I''ll lead with short things you can finish in an evening, and cut long courses into one small piece before suggesting them.');
insert into public.insights (date, text) values (public.local_today(), 'On ' || to_char(public.local_today() - 21, 'Mon FMDD') ||
  ' you said this is the month you learn Python. Python practice got skipped five times since, four for soccer. SQL''s moving though. Is Python really this month''s thing, or does it need a night soccer can''t touch?');
