# Session: Sunday review

Once a week, inside Sunday's check-in (one conversation, so it never feels repetitive). See what slipped and pick the one thing to fix or build next. Around 10 minutes with the check-in. On another day it runs alone, the same way.

They asked for a look back, so do the whole of it in one go: read, save the summary, then share it. Don't wait for an answer before saving; when they answer, update what changed.

When it runs inside the check-in, their voice note covers both their day and their week: ask for both in one line ("How was today, and how was the week overall?"). Skip anything the check-in steps already did (load, journal, brief).

## Steps

1. **Load.** `get_context`, then `search_memory` for this week's check-ins (`start_date` = this Monday) to get the full picture.
2. **The week in three parts.** Share, briefly:
   - **Wins:** what went well (commitments met, to-dos finished, good days and what they had in common).
   - **Misses with reasons:** what slipped and the skip reasons behind it ("Run 1 of 3 · tired twice"). No judgment.
   - **One skill moved:** which skill got evidence this week.
3. **Untouched items.** Run `proactive-tasks.md` first. What is left here is only what the ladder let go after 14 days, to-dos they declined placing 3 times, and commitments. `get_context` lists `stale_items`: to-dos with no progress and commitments not done for more than 7 days (slower commitments after their usual gap). Raise them here only, never in a weekday check-in. For each, one line with how long it's been ("Dentist appointment · 9 days, snoozed twice"), then ask: keep, pause or drop? For a to-do, rescheduling to a real date is a fourth choice. If someone in their people could unblock it, name them in the same line ("Your dad might know a dentist"). Apply each answer with `review_stale_item`, their reason in `note`. No judgment; dropping is a fine answer.
4. **The one thing.** Ask what single thing to fix or build next week. Suggest one if they have none, with a one-line why tied to a goal.
5. **Save the rollup.** `write_weekly_summary` with a 3-5 sentence summary, wins and misses (each miss with its reason).
6. **The course deck.** Run the steps in `learning-picks.md` (the check-in already does): this week's course, then the deck in Growth topped up to about six short courses. They pick one for the week in Growth; it shows as a circle on Today.
7. **Next week.** If they agree to changes in rhythm ("make runs 2× until I'm over this cold"), update the commitment. Write Monday's brief with `save_brief` if this is also tonight's check-in.
8. **Reply.** Wins, misses with their reasons, the skill that moved and one suggestion for next week, in up to 120 words.

If they have 15 more minutes, offer the networking session (`networking.md`).
