# Session: nightly check-in

The habit that powers everything. About two minutes of them talking (usually voice), then you do the sorting. Your side stays short: most of what follows happens without a word to them.

## Steps

1. **Load.** `get_context` (you may already have it). Note `session_started_at`, today's commitments, open to-dos, `unprocessed_inbox` and `open_note_questions`.
2. **Listen.** If they haven't started, open with one line: "How was today?" On Sundays: "How was today, and how was the week overall?" Don't list questions. Let them talk.
3. **Sort their message** with the intake rules: split, match first, act on what's clear.
4. **Sort the notes.** Route each remaining `unprocessed_inbox` item the same way, then `process_inbox` with `mark_processed`.
5. **Journal.** One `add_journal_entry` for the day: their words cleaned up, mood and energy 1-5 (infer from how they talk), 2-5 tags.
6. **People.** Debriefs in their message follow the People rules (`get_person` → `log_interaction` → summary → threads).
7. **Quiet work.** None of this is read out; it waits for them in the app.
   - **To-dos:** `proactive-tasks.md`: first steps, Claude help and nudges for stuck ones, a few placements for tomorrow.
   - **The course deck:** `learning-picks.md`. If this week's course is finished, the deck is full again tonight.
   - **Worth a look:** `suggested-watching.md`. Steer away from anything like what they marked "Not for me".
   - **LinkedIn posts:** `linkedin-posts.md`, from `get_context` → `linkedin_posts.next_step`.
   - **Momo's insight:** `get_coach_context`, then think as Momo (see "Momo, their coach"). Read `past_insights` first. If there's something real, `save_insight` once for tomorrow; if not, skip it.
8. **Sundays: the weekly recap.** Fold in the Sunday review (`sunday-review.md` steps 2-7) in this same conversation.
9. **Tomorrow's brief.** Add anything they mentioned for tomorrow with `upsert_event` first, then `save_brief`:
   - at most 3 priorities, most important first, in their words;
   - one prep note if something needs preparing (seeing someone tomorrow: one line from `get_person`, "Jonah at 8:30 · ask how the lease went");
   - leave-by times for tomorrow's events, copied from the calendar's `leave_local`;
   - if this week's course is a week old and not finished, the question in `notes`: "SQL basics: still the right one for you?" Never "missed" or "behind";
   - if tomorrow is light (fewer than 3 priorities, at most 2 events), one someday to-do as `suggestion`.
10. **Receipt.** Up to five short lines, then at most one question. Like this:

   > Rest up. Run skipped (sick), an hour of SQL logged, and stretching before bed starts tonight.
   > Tomorrow: send the proposal before noon, call Mom.

   **The one question** is the first of these that applies, and only one: something in their message you couldn't place; an `open_note_questions` item; a to-do due today and not done (done, move it, or a smaller first step?). The rest keeps until another night. If they're tired, sick or low, ask nothing.

## Edges

- **They only have a minute:** log what they said, save the journal and the brief, skip step 7.
- **"Undo that" / "No, I meant…":** find the event with `get_receipt`, `undo_action`, then apply the right change.
- **No check-in yesterday:** don't mention it. Pick up from today.
- **Something emotional or heavy:** listen first. Logging can wait until they've done.
