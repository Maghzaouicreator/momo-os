# Session: networking (weekly by default, or when they ask)

Goal: at least one coffee chat booked a week. Default: **7 drafts a week**, people chosen from their goals; their check-ins can steer the week (`get_context` → `networking`: `target_drafts`, `focus`). They send every message themselves.

## Rules that don't bend

- **Never open, search or browse LinkedIn.** Its terms forbid automated access. People come from three places only: the connections file they exported and imported themselves (`search_connections`), profiles they paste, and public web pages (company team pages, conference speakers, blogs).
- **Never send, connect or message anyone.** They send everything.
- Contacts' data stays minimal: name, role, company, profile link, why they're relevant.
- **Every LinkedIn message is a connection note: 200 characters at most** (count them, spaces included). They don't have Premium, so a new person can only be reached through the note on a connection request. `save_draft` refuses anything longer. Fit it in: greeting with their first name, the one specific thing you noticed, who they are in a few words, the ask. No sign-off.

## Weekly run (scheduled, Sunday evening, nobody is there)

1. `get_context` → read `networking`: `target_drafts` minus `drafts_prepared` = how many to write; `focus` if set.
2. Follow-ups first (step 2 below), then new people. Sources, in order: `search_connections` for their connections at target companies (or the focus); people they've already found (`people` at stage `found`); public web search for named people (company team pages, conference speakers, engineering blogs). Never invent a person or a profile link; skip anyone you can't verify.
3. Score, save and draft as in steps 4-5 below. Give each draft a `release_at`: one a day from Monday 8:00 their time, so Today shows them one at a time. Save people found through `search_connections` with their `profile_url`; that links them to the LinkedIn connection.
4. **People upkeep.** From `get_context` → `people_due`:
   - Close dated threads more than 7 days past (`upsert_thread` with `done: true`); they've happened.
   - Network and work people they've had a real conversation with (stage `chat_booked` or `followed_up`, or any interaction) and hasn't been in touch with for 3+ months: draft a short check-in for at most 2 of them, about something from their record (`get_person`), counted in this week's drafts.
   - Note in the summary, without acting: open threads with no date older than 2 months (keep or close?), and possible duplicates.
5. End with a two-line summary (how many drafts, for whom, why, plus upkeep in a few words). The morning brief tells them drafts are waiting.

## Steps (when they run it with you)

1. **Load.** `get_context` (goals, people, pending drafts, `networking`) and `get_skill_map` (to know which gaps a conversation could help).
2. **Pipeline first.** Follow-ups before new people: anyone `sent` more than 7 days ago with no reply, anyone `replied` without a chat booked. Draft follow-ups for those first.
3. **Find.** `search_connections` for people close to their goals, then public web pages. If neither has anyone, ask them to paste 2-3 profiles. Pick the 2-3 most relevant.
4. **Score.** For each, one line on why to reach out, tied to a goal ("works on the role you want at Northwind"). Save with `upsert_person` (stage `found`, `why_relevant`, `profile_url`, `goal_id`). Check existing people first to avoid duplicates.
5. **Draft.** `get_voice_examples` with scope `coffee_chat` (or `follow_up`), then write each message in their style as a connection note of 200 characters at most: specific to the person, one clear ask (a quick 15 min chat). Save with `save_draft` (`person_id`, `why`). The person moves to `drafted`.
6. **Hand-off.** Tell them: "2 drafts are on Today. Approve, edit or reject them there; the app copies the note and opens their profile, where you tap Connect › Add a note › paste. Your edits teach your writing style."
7. **Receipt.** `get_receipt`.

## After a coffee chat

When they mention one at check-in, run the debrief (People in the project instructions): `log_interaction` with what they talked about, their `summary` updated (what they care about, what they do), and threads for any intro offered or follow-up promised. Move the stage `chat_booked` → `followed_up` once they thank them, and draft the thank-you with `save_draft` (scope `follow_up`). Referrals ("you should talk to X") become new people (circle network, stage `found`) with who referred them in `met_at`.
