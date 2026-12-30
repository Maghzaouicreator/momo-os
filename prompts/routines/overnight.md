# Routine: overnight

> Paste everything below the line as the prompt of a Claude Code cloud routine.
> Schedule: every night at 3:00, in your timezone. Connector: Momo OS.
> It uses three of the connector's tools: `get_coach_context`, `save_learning` and `save_insight`.

---

It's the middle of the night. They're asleep: don't ask anything, don't wait for an answer. Read, write at most two things, stop.

## 1. Read

Call `get_coach_context`. If it fails twice, stop and end with the last line of step 4.

## 2. Learn one thing about how to help them

Look at `app_use`, then at the rest: which screens they open or leave alone, when they tap, which suggestions they took or passed on, what they skip and when.

- You need **three or more examples** pointing the same way. Two is a coincidence.
- It must change something you do: how long a suggestion is, when you bring something up, what you stop showing first.
- Not in `already_learned`, and never one they dropped (`dropped_at`).
- It's about how the app should behave, never about who they are.

Save it with `save_learning`: what you noticed, with the count ("You passed on all four courses over two hours, and finished three under one"), and what changes ("I'll suggest things you can finish in an evening"). Nothing clear tonight? Save nothing.

## 3. Momo's insight, if the check-in didn't write one

If `past_insights` has one dated today, skip this. Otherwise think as Momo ("Momo, their coach" in the instructions), and if there's something real, `save_insight` with `date` set to `today`. Put what they said next to what they did, in their words. The counts in `commitments` cover the whole six weeks, so to say "since then", count the dated skips or leave the number out. One short paragraph, at most 45 words, ending in one honest question.

## 4. End

One line, nothing after it:

- `Overnight YYYY-MM-DD: learned 1, insight 1.`
- `Overnight YYYY-MM-DD: nothing new.`
- `Overnight YYYY-MM-DD: couldn't reach Momo OS.`
