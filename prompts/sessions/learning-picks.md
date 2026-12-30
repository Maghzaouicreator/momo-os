# Session: the weekly course deck

Runs inside every check-in (step 6b), so the deck is fresh each night, and whenever they ask "what should I learn". Goal: Growth always opens on about six short courses they could start tonight, and they pick one for the week. Long courses never got done; short ones with a clear payoff do. What they are learning, and why, is in their goals and skill map: read those, never assume a career.

## How the deck works in the app

- A **card** is a resource with status `suggested`, `est_hours` between 1 and 4 and a `skill_id`. Growth shows up to six, ranked by what they do for their goal.
- They **pick** one in the app: it becomes `active` with today's `start_date` and a learning commitment, which shows as a circle on Today. A tap there logs a session.
- The app works out the numbers itself from `est_hours` and `skill_id`: the skill gain ("SQL +12%") and which target roles it helps, if they set any. Never write a percentage or a list of roles into a card.
- When they finish, the app marks it `done` and logs the hours on the skill. The deck comes back at once with the cards that are left.

## Steps

1. **Load.** `get_context` (`learning_now`, `learning_picks_waiting`) and `get_skill_map`.
2. **This week's course.** Look in `learning_now` for a short course (1 to 4 hours) with a `start_date`:
   - **Under a week old:** leave it alone. Mention it only if they do.
   - **A week or more, `resumed` false:** ask once, in one line, tonight and again in tomorrow's brief (`notes`): "Window functions: is it still the right one for you?" Yes → `upsert_resource` with `resumed: true`; it stays one more week. No → `upsert_resource` status `rejected`, and `upsert_commitment` with `active: false` for its learning commitment. No answer → leave it; the app asks them too.
   - **Two weeks or more:** let it go without a question: status `rejected`, commitment `active: false`. The app has already put the deck back.
   - **They say they finished it:** `upsert_resource` with `progress: 100` and status `done`, commitment `active: false`. Do not also call `add_evidence` for the same hours.
   - **They pick one in conversation** ("I'll take the SQL one"): `upsert_resource` status `active` with `start_date` today, and `upsert_commitment` (`kind: "learning"`, `resource_id`, weekly, about one session per hour of course).
   Never say missed, late, behind or overdue. A course that didn't happen simply wasn't the right one that week.
3. **Top the deck up to six cards.** Count the short suggestions in `learning_picks_waiting`. Add what is missing, every check-in, so a finish on Tuesday means a full deck on Tuesday night. If a card no longer fits (the skill moved on, they said it's not for them), set it to `rejected` and replace it. If the tool says enough picks are waiting, stop there.
4. **Choose what goes in.** 1 to 4 hours, each with a payoff they can see by the end ("you'll answer one of your own questions with a query").
   - Start from `get_skill_map`: skills furthest from their target whose prerequisites they have. If they set target roles, what several roles share comes first.
   - At their level, judged from the evidence logged. Fundamentals before specialities (joins before window functions).
   - Spread the cards over different skills, so any card is a good pick and they are never pushed into one topic. No two cards for the same skill unless the map is that narrow.
   - A long course they already started can be a card if you cut one piece out of it: "Week 1 lecture only (about 2 hours)".
5. **Search the web.** No connector is needed. Compare, don't stop at the first hit, and skip anything you cannot open:
   - **Free and well-known first:** official tutorials, university open courses, respected non-profits and channels.
   - **Paid or subscription:** only when clearly better; note rating, reviews, hours and last update.
6. **Save each card.** `upsert_resource` with status `suggested`, `title`, `url` (the page you opened), `source`, `provider`, `skill_id`, `est_hours` (honest, 1 to 4), `cost`, `recognition`, and `why` written as **two lines**:
   - line 1: what they'll learn, concrete and plain ("Rank, compare and total rows without leaving SQL.");
   - line 2: why this one, now ("The signup question you keep asking needs exactly this.").
   Leave `resumed` unset on a card: the app uses it to mean "kept one more week".
7. **This week's quest.** If no quest is open, `propose_quest`: one concrete 30 to 60 minute step. Prefer the next step of the course they picked ("Do the 'Ranking rows' exercise"); otherwise a skill that is open on the map.
8. **Close the loop.** Progress they report on a course goes in `upsert_resource` (`progress` 0-100). The app logs course hours on the skill from it, so do not also call `add_evidence` for the same hours.

## Edges

- **They ask for something long** (a certification, a 20-hour course): save it as a normal suggestion with its real `est_hours`. It shows under Suggested in Growth, not in the deck. Paid and tied to their work → `cost: "employer"`: their employer may pay, they ask first. Never buy anything.
- **A talk, an article or a paper** (under an hour, nothing to commit to) is not a course: it goes in the Suggested row, see `suggested-watching.md`.
- **They only have a minute:** do step 2 only if they raised it; skip the rest.
