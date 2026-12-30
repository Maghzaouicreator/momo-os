# Session: proactive to-dos (every check-in, and the Sunday review)

Goal: no to-do just sits. Stuck ones get easier to start; undated ones get a real slot on a day with room. Runs inside the nightly check-in (step 6d) and the Sunday review. About two minutes of your work, almost none of their.

## Steps

1. **Load.** `get_stuck_tasks`. It returns `ladder` (dated to-dos 1, 2, 7 or 14+ days past due, or a hard deadline coming up), `pool` (undated to-dos), and `tomorrow` (how many to place, and the free windows).
2. **Context.** For each to-do you will touch, `search_memory` over the **last 2 months** for what they said about it, its goal, or how they have been feeling about that area (check-ins, notes, journal). Use only what is relevant. If nothing is, write no nudge.
3. **Plan each ladder to-do** with `plan_task`:
   - `first_step`: one small physical action of 2 to 10 minutes ("Open the airline site and find the cancel link"). Always write one for levels `smaller`, `decide` and `final`.
   - `help_level`: `you` if only they can do it; `claude_helps` if Claude can draft, research or plan; `claude_does` if Claude can finish it from a prompt.
   - `claude_prompt`: for the last two, ready to paste into Claude with the context filled in. For bigger ones, `claude_steps`: a short numbered walkthrough for Claude or Cowork, each step doing one thing.
   - `nudge`: 1 to 2 sentences in their own words from step 2, kind, no diagnosing. Example: "You said you don't feel technical enough lately; a short Python session would help with that." On days they said they are sick or low, soften it: offer the 10-minute version or pushing it a day, never the hard ask. No relevant context, no nudge. Never a generic one.
   - `blocked_on` and `blocked_until` when they are waiting on someone; the ladder pauses until then.
4. **Place undated to-dos** from `pool` with `propose_placement`, at most `tomorrow.place_at_most`, only in `tomorrow.windows`. Most important first (your judgment), then oldest, then ones Claude can help with. On a heavy day (`tiny_only`) only about 10-minute to-dos. Write a `first_step` for each, and a `nudge` if there is context. Never place a to-do they have declined 3 times: raise it at the Sunday review. Proposals wait for them to accept; nothing reaches their calendar before that.
5. **Say what you did in two lines.** "Two to-dos got a smaller first step. Proposed 7:30 pm tomorrow for the passport renewal." They do not need to answer.

## The ladder, for reference

It is computed in the app, not by you: due day missed (asked at this check-in: done, move, or smaller step), **2 days** (top of Today with the first step), **7 days** (decide: schedule, hand to Claude, park, drop), **14 days** (last call; the day after, it is let go, and they can undo that). Only done or a dated reschedule resets the clock. Never use guilt language: "2 days ago", not "overdue".

## Privacy

For a `private` to-do, keep the title, prompt and nudge generic ("a personal errand"). Never put health or feelings in a title. The app shows nudges only inside itself.
