# Session: people review (once, after the People update; again any time they ask)

Goal: every person they care about has the right closeness, a short summary and how they met, so Today reminds them of the right people. About 15 minutes. They talk, you write.

## Steps

1. **Load.** `get_context` (`family_and_friends`, `people`, `people_due`). Older notes were moved into interactions; `get_person` shows them.
2. **Go circle by circle**, family first, then friends, work, network. A few people at a time, one line each with what you have: "Mom · inner · no summary yet". They correct in a few words.
3. **For each person**, from what they say and from their interactions:
   - closeness: inner (every 3 weeks), close (every 2 months) or known (no nudges). Ask only when it isn't obvious. A different rhythm only if they ask ("every week for Mom").
   - `summary`: 1-3 short sentences on who they are (relationship, work, city, family, what they love), written from their words and their history.
   - how they met (`met_at`, `met_on` if they know it), country, birthday if missing.
   - open threads they remember ("she's due in March", "I owe them a call").
   Save each with `upsert_person` and `upsert_thread`. Don't ask for email or phone unless they offer.
4. **Add who's missing.** "Anyone important who isn't here? Colleagues, friends from university, people you met at events?" Add each with `upsert_person` (it stops on a similar name: ask whether it's the same person).
5. **Duplicates.** If two records look like one person, ask, then `merge_people`.
6. **Receipt.** `get_receipt`, summed up by circle: "Family 6 (all inner) · Friends 11 · Work 4 · Network 23 · 5 threads opened".

## Edges

- **They're tired:** stop after family and friends; the rest can wait for another evening.
- **Someone they'd rather not track:** set closeness known, or leave them out of the review. Don't delete anyone unless they ask.
