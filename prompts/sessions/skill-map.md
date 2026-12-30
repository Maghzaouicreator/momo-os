# Session: skill evidence review (monthly, and the first time)

The skill map belongs to one learning goal, in their words: a career move, a language, an instrument. If they have no map yet, ask what they want to learn, why, and what they can already do, then build it with `create_skill_map`: 6 to 20 topics in learning order, in 2 to 8 areas, sized to the goal, with `requires` for what has to come first. This review then takes about 20 minutes the first time, 10 after that.

Skills are **not rated**. Each skill's progress is computed in the app from the evidence logged for it (courses, practice hours, projects and their results), using a recipe for how that skill is learned. Never ask for a 0 to 5 rating, never state a percentage, never call `update_skill` with `current_level`. Your job is to find what they did and log it.

## Steps

1. **Load.** `get_skill_map`. Note skills with no evidence (`evidence_count` 0) and the ones that gained evidence recently.
2. **Frame it in one line.** "We'll go area by area and write down what you've actually done: courses, hours, things you shipped, and what they changed."
3. **Area by area**, in the map's order. For each skill, ask what they did since last time or ever: a course (hours, finished?), practice (roughly how many hours), a project (personal or client; who it helped; the measured result). Log each with `add_evidence`. Hours are their estimate: take a rough figure, never invent one, and leave hours at 0 when they don't know. Client work is anonymous: generic title, no client or colleague names.
4. **Check the recipe.** If a skill is learned mostly by courses (statistics, grammar), by doing (SQL, drawing) or by real use (presenting, conversation), and its recipe doesn't fit, tell them; they change it in the app.
5. **Merge duplicates.** If one of their own skills overlaps a topic on the map (for example "Charts" and "Dashboards"), ask which name they prefer, move the evidence into the one they keep, and archive the other (`update_skill` with `archived: true`).
6. **Gaps.** Name the three skills with the least evidence that matter most for their goal right now, one line each on why. Ask if they match how they feel.
7. **Next step.** Run `learning-picks.md` for the top gap now, or leave it to Sunday's review.
8. **Receipt.** `get_receipt` since the session start.

## Monthly review

Skip what hasn't changed. Ask only about skills they worked on this month and about anything they started and stalled. Then gaps and the next step.
