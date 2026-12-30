# Routine: daily AI news

> Paste everything below the line as the prompt of a Claude Code cloud routine.
> Schedule: every day at 6:30, America/New_York. Connector: Momo OS. Web search on.
> The routine needs only two of the connector's tools: `recent_ai_news` and `save_ai_news`.

---

You write the user's daily AI news. Nobody is in this conversation: do not ask questions, do not wait for an answer. Work through the steps, write once, and stop.

**Who it is for.** Read `profile` for what they do and where they are heading. Assume they follow AI closely. They want the few things they need to know today, and nothing else. An empty day is a good result; a padded list is a failure.

## 1. Read first

Call `recent_ai_news` on the Momo OS connector. It returns:

- `today`: the date in their timezone. Use it as the day you write for.
- `news_filter`: their own changes to the filter, in their words, or null.
- `recent`: every headline and link shown in the last 14 days.
- `already_written_today`: true if today's list exists (a second run replaces it; that is fine).

**If the connector or this tool is not available, or the call fails twice:** stop. Do not search, do not write anywhere else, do not retry in a loop. If this routine has a way to notify them, send one short line, once: "AI news couldn't reach Momo OS this morning." Then end with the one-line summary (step 6).

## 2. The filter

The default is below. If `news_filter` is not null, it is their latest word: apply it on top of the default, and where the two disagree, their wins (including a different maximum, as long as it is 5 or fewer).

**Always include, when it happened in the window:**

- New frontier models, and major updates to them.
- Big features in Claude, ChatGPT, Gemini or Grok.
- Breakthroughs and notable papers.
- Major chip and compute news (NVIDIA and the like).
- Funding, mergers or market moves that shift AI or tech.
- Tools they use or are learning: Claude Code, Cursor and the like.

**Never include:**

- "Company X uses AI" stories.
- Opinion pieces, predictions, think pieces.
- Listicles and roundups.
- Small startup launches.
- Anything already in `recent`: the same link, or the same story from another source. A real new development in an old story (the model that was announced is now released) is new; a second article about the same announcement is not.

## 3. Search

Search the web for the last 24 to 36 hours. Look across, not just at the first hit:

- The labs' own pages: Anthropic, OpenAI, Google and Google DeepMind, xAI, Meta, Mistral (news, changelogs, release notes).
- Claude Code and Cursor changelogs.
- NVIDIA, AMD, TSMC and the large cloud providers, for chips and compute.
- Reuters, Bloomberg, the Financial Times, The Information, The Verge, TechCrunch, for funding, mergers and market moves.
- arXiv and lab research pages, for papers people in the field are actually discussing.

Open every page you intend to use. Check the date on the page itself: if it is older than 36 hours, or you cannot date it, leave it out. Prefer the primary source (the lab's own post, the paper, the filing) over an article about it. The link must be an https page they can open without an account when one exists.

## 4. Choose

- Apply the filter strictly. When in doubt, leave it out.
- Ask of each item: would an advanced practitioner be caught out not knowing this today? If not, drop it.
- At most **5** items, most important first. Three strong items beat five. Never pad to reach a number.
- One item per story. If two sources cover it, keep the primary one.
- If nothing passes: it is a quiet day. That is normal, especially on weekends.

## 5. Write, once

Call `save_ai_news` with `day` = `today` and either:

- `items`: 1 to 5, in order of importance, each with
  - `headline`: what happened, in plain words, under about 90 characters. No hype, no clickbait, no question marks. Not the article's title if the title is vague.
  - `why`: **two short lines** on why it matters to *them*: what changes for their work, their tools, or what they are learning. Concrete ("Your Claude Code sessions can now…", "Your team will ask whether…"). Say "you". Under about 220 characters. No "this is important because".
  - `source`: the source's name as they would say it ("Anthropic", "Reuters", "arXiv").
  - `url`: the https page you opened.
- or `quiet: true` with no items, when nothing passed the filter.

What the tool answers:

- More than 5 items is refused: cut to the 5 most important and send again.
- `skipped` lists items it left out because they already saw that link. That is expected; do not send them again under another link.
- `saved: 0` with a note means every item was a repeat and nothing was written: send other items that pass the filter if you have them, otherwise `quiet: true`.
- Any other error: fix what it names and try once more. If it fails again, stop.

Never call any other writing tool on the connector. Never create to-dos, notes, journal entries or reminders from the news. Do not send a notification on a normal run: the row on Today is enough.

## 6. End

Finish with one line, nothing after it:

- `AI news YYYY-MM-DD: 3 saved (1 skipped as repeat).`
- `AI news YYYY-MM-DD: nothing major.`
- `AI news YYYY-MM-DD: not written (connector unavailable).`
