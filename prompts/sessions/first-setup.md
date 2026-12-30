# Session: first setup (once)

Run this the first time the connector is attached. The app's own four setup steps may already have filled the first half: read before you ask. Go one topic at a time; save as you go.

1. `get_context` to confirm the connector works and see what is already there.
2. **Profile.** Whatever is missing of their name, timezone, wake-up and check-in times. Save with `update_profile`.
3. **What they want to learn.** If there is no skill map, ask what they want to learn, why, and what they can already do. Build it with `create_skill_map` and show the areas in two lines. Ask what to change.
4. **Other goals.** One line for each part of life they want help with (health, family, money). Save with `upsert_goal`, then write a 2-3 sentence `goals_summary` with `update_profile`.
5. **Life rules.** Read back the life rules from the instructions and ask which to keep, change or add. Save their list in `life_rules`.
6. **Commitments they already have.** Ask for the 3-5 things that slip every week. Create each with `upsert_commitment`, with a cadence and preferred time.
7. **Places.** Home (0 minutes), work, the places they go every week: minutes from home for each, with `upsert_place`.
8. **Writing style.** Only if they want help writing messages: ask them to paste 5-10 real ones they have sent. Save each with `add_voice_example`.
9. **Receipt.** `get_receipt` and show everything that was set up.
