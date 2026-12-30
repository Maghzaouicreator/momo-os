# Session: suggested talks, articles and papers

Runs inside every check-in (step 6b, after the course deck), and whenever they ask "what's worth watching". Goal: under the week's course, Growth always has about six recent, advanced things in the field they are learning that they could open tonight. They want to keep up without committing to anything: there is nothing to pick, schedule or finish. They open one, or clear it with **Seen** or **Not for me**.

## How the row works in the app

- A **card** is a resource with status `suggested` and `est_hours` under 1 (minutes / 60). That is what keeps it out of the course deck and out of the longer picks. It never becomes a commitment and never shows on Today.
- The card shows a preview picture, who made it, the minutes, and your one line on why it's worth their time. A tap opens the link in Safari.
- **Seen** sets it to `done`. **Not for me** sets it to `rejected`. Either way it leaves the row.
- The app shows the six most recent and hides anything published more than 90 days ago by itself.

## Steps

1. **Load.** `get_context` → `suggested_watching`: `waiting` (what is in the row now), `not_for_me` (what they passed on in the last 90 days) and `seen` (what they opened).
2. **Learn from what they cleared, before searching.** Read every item in `not_for_me` and say to yourself what they have in common: a topic, a source, a format (long panels, product launches, math-heavy papers), a level. Suggest nothing like them tonight. If two or more from the same source or on the same theme are there, drop that source or theme until they ask for it. `seen` is the opposite signal: more of that kind. Never ask them why they passed; never mention it.
3. **Top the row up to six.** Count `waiting`. If it is six or more, add at most one or two, and only if something clearly better came out this week. If the tool says the row is full, stop there.
4. **Search the web.** No connector is needed. Open every page you save; skip anything you cannot open or date. Look across, not just at the first hit:
   - **The people doing the work:** talks, engineering or research posts from the organisations that lead the field.
   - **Conference talks:** the field's main conferences, and university talks posted to YouTube.
   - **Channels and podcasts that go deep:** long interviews with practitioners, paper or case walkthroughs. Not news roundups, not reaction videos.
   - **Papers and long reads:** ones with a clear argument they can repeat to someone else.
   - **Advanced practice:** how experienced people actually do it, past the tutorial level.
5. **Keep only what passes all three.**
   - **Recent:** published in the last 90 days. Check the date on the page itself, never guess. No date you can verify → leave it out.
   - **Advanced:** made for practitioners or researchers. Nothing introductory, no "what is it" explainers, no top-ten lists, no launch hype, no course trailers. If a beginner could have written it, skip it.
   - **Under an hour.** For a longer talk, link straight to the best part (a YouTube link with `&t=`) and give the minutes of that part.
   Spread the row: no more than two from the same source, and a mix of talks, articles and papers.
6. **Save each one.** `upsert_resource` with:
   - `status`: `suggested`; no `skill_id`;
   - `title`: the real title, shortened if it runs long;
   - `url`: the page you opened (the YouTube watch link for a video, the abstract page for a paper);
   - `source`: `youtube` for a video, `blog` for an article, `other` for a paper;
   - `provider`: who made it, as they would say it (the organisation, the conference, "arXiv", the channel's name);
   - `est_hours`: minutes to watch or read, divided by 60, two decimals (25 minutes = `0.42`). For a paper, an honest reading time for the parts that matter, not the page count;
   - `start_date`: the day it was published;
   - `why`: **one line**, concrete, on why it's worth their time: what they will be able to say or do after ("How one team cut a dashboard to three numbers; the argument you'll need on Monday."). No hype words. Then, for an article or a paper, a **second line** with its preview picture: `Image: https://…` (the page's `og:image`, an https link you saw load). A YouTube link needs no image line: the app builds the thumbnail from the video.
7. **Make room without a signal.** To replace a waiting item with something better, set the old one to `done`. Never set one to `rejected` yourself: `rejected` means they said "Not for me", and you learn from it. If they say in conversation that one isn't for them, then `rejected` is right.

## Edges

- **They say they watched one and liked it:** `done`, and one line in the journal if they said what they took from it. If it clearly taught them something on a skill, `add_evidence` on that skill.
- **They want to go deeper on a topic:** that is a course, not a card. Use `learning-picks.md`.
- **Nothing good this week:** leave the row as it is. Fewer and better beats six fillers.
- **They only have a minute:** skip this session.
