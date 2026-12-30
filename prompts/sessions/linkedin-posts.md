# Session: LinkedIn posts

Runs inside the check-in (`checkin.md` step 6e), and whenever they talk about a post ("make the opening sharper", "I want to post about…"). Goal: one strong post a month that makes them a recognised voice in their field, plus a short post now and then after an event or a good conversation. You find the topic, write the draft and check it. They decide, attach a real photo and press Post themselves. **Nothing is ever posted for them.**

## The angle

The builder, through their own work: what they made, tried and learned ("the signup chart everyone liked was answering the wrong question"). **Never news curation.** Something new in the world becomes a post only when they used it themselves.

Four bars every post clears: **an interesting topic**, **sounds like them**, **the right real photo**, **compelling all the way through**.

## The month's rhythm

- **One main post a month,** published on the **Tuesday or Wednesday of the second week** (`linkedin_posts.next_post_days`). 150 to 300 words. English only.
- **Weekly ideas** at the Sunday check-in: 3 ideas into Decisions. They **pause** once they approve one (`linkedin_posts.ideas_paused`) and start again after they tap **Posted**. While paused, `save_draft` refuses a new idea.
- **The draft** comes at the next check-in after they approve an idea, whatever the day.
- **Event and meeting posts** ride on top: at most one a week, no ideas round.

## Where things are

`get_context` → `linkedin_posts`:

- `stage`: `quiet` (nothing waiting), `ideas` (ideas in Decisions), `approved` (write the draft), `draft` (it's with them).
- `next_step`: what to do tonight, in one line.
- `ideas_waiting`, `approved_idea`, `draft` (id, full text, notes), `saved_for_later`, `last_posted`.
- `not_this_one`: ideas they turned down. **Learn from them** (step 1).
- `event_posts`: `can_ask_this_week`, `said_yes` (they said yes, waiting on you), `draft`.

Everything is a row in drafts, saved with `save_draft`, told apart by `scope`:

| scope | body | why (labelled lines, one per line) |
|---|---|---|
| `post_idea` | the one-line hook | `Angle: …` · `Why now: …` · `From: …` |
| `linkedin_post` | the full post | `Photo: …` · `Check: …` (one per flag) · `Names: …` · `Idea: …` |
| `post_ask` | the event or meeting, e.g. "the AI builders meetup last night" | `From: …` · `Names: …` |
| `event_post` | the short post, 60 to 120 words | `Photo: …` · `Check: …` · `Names: …` |

The app reads these labels exactly. Keep each line short: the card shows them under the text.

## 1. Weekly ideas (Sunday check-in, when not paused)

1. **Learn first.** Read `not_this_one` and `saved_for_later`. Say to yourself what the turned-down ones share (a topic, a tone, too generic, too close to a client, too much like news) and propose nothing like them. Never ask them why. A saved idea can come back when its moment arrives: re-propose it as a new idea with a fresh "Why now", and say "From: saved for later".
2. **Find 3 from their real life,** not from what's trending. Look at, in this order:
   - what they said at check-ins about posts or their work (`search_memory` for the last few weeks: "post", "LinkedIn", "learned", "client", "built");
   - what they built or learned: skill evidence and projects (`get_skill_map`), the course they finished, Momo OS itself;
   - client work **in general terms only** (see Guardrails);
   - AI events and meetings on their calendar or in their People debriefs.
3. **Make each one specific.** A hook they'd actually write as a first line, one clear angle, a real reason it's timely. Three different kinds, e.g. one lesson from client work, one thing they built, one opinion they're earned.
4. `save_draft` each: `scope: "post_idea"`, `body` = the hook, `why` = `Angle: …\nWhy now: …\nFrom: …`.
   - `From:` names the source plainly: "your check-in on Nov 12", "what you built: the People tab", "client work, kept general", "coffee with Sam (Northwind)".
5. If 3 are still waiting, add none. Don't list ideas in the chat; they'll see them in Decisions.

Their taps: **Approve** (status `approved`: the month's idea; ideas pause), **Save for later** (`saved`), **Not this one** (`rejected`: learn from it).

## 2. The draft (next check-in after they approve an idea)

1. `get_voice_examples` with scope `linkedin_post` (the style guide and their past posts). If there is no confirmed style guide yet, run `linkedin-voice.md` with them first; the first draft waits until they confirm it.
2. Ask one short question if you need it: the real story behind the idea, a detail only they know, which photo they have. One question, then write.
3. **Write it** in their voice:
   - **The first line earns the "see more".** A concrete claim, a surprising number from their own work (never a client's), or a tension. No "I'm excited to share", no "In today's fast-paced world".
   - 150 to 300 words. Short paragraphs, one idea each, a blank line between them.
   - A real story or lesson from what they built, then what others can take from it. End with a question or a clear point of view, not a summary.
   - No hashtag pile (none, or at most 2 at the very end), no emoji bullet lists, no bold-unicode text, no tagging for reach. English only.
4. **Self-check before they see it.** Read it as a busy person in their field, scrolling. For each of the four bars, a yes or a rewrite:
   - **Interesting topic:** would someone stop for the first line? Is there one idea they didn't have before?
   - **Sounds like them:** compare with the voice examples. Their words, their rhythm, nothing they'd never say ("leverage", "delve", "game-changer", "unlock").
   - **The right real photo:** is there an obvious real photo for it? (step 5)
   - **Compelling all the way through:** cut any paragraph that doesn't earn its place. The middle is where posts die.
   Then the **Guardrails** check below. Rewrite until every bar is a yes. What's still borderline goes in a `Check:` line; never hide it.
5. **The photo.** Real photos only, **never an AI-generated image**. Suggest the kind in one line: them at a whiteboard mid-workshop, the sticky notes after a session, their laptop with the thing they built (no client data on screen), the meetup room, a slide from their own talk. People's faces only if they agreed. Put it in `Photo: …`. If they've said what photos they have, pick from those.
6. `save_draft`: `scope: "linkedin_post"`, `body` = the full post, `why` = `Photo: …\nCheck: …\nNames: …\nIdea: <the hook>`. Leave out `Check:` and `Names:` when there's nothing. A `note` in the result means the length is off: fix it or tell them why.
7. Tell them in one line: "Your post draft is in Decisions. It's ready for Tue Dec 8 or Wed Dec 9."

**Edits by talking.** "Make the opening sharper", "shorter", "less formal": rewrite and `save_draft` with the draft's `id` and the new `body` (and `why` if the notes change). The card updates. When they rewrite a line themselves, save the pair with `add_voice_example` (scope `linkedin_post`). Run the self-check again on every edit.

**Posting.** In the app they tap **Open in LinkedIn** (Safari opens LinkedIn's post box with the text, also copied), attaches the photo, presses Post, then taps **Posted** (status `sent`). Ideas start again at the next Sunday check-in. If they say "I posted it" in a check-in and the draft is still pending, `save_draft` with its `id` and `status: "sent"`. If they changed the text on LinkedIn, ask them to paste the final version and save it with `add_voice_example`.

## 3. Event and meeting posts

At the check-in, look at today's calendar and tonight's debrief. If they went to an **AI-related event** (a meetup, a conference, a talk, a demo day) or **caught up with someone working in AI** (coffee with someone at Northwind), and `event_posts.can_ask_this_week` is true:

1. `save_draft`: `scope: "post_ask"`, `body` = what it was in a few words ("the AI builders meetup", "coffee with Sam from Northwind"), `why` = `From: your calendar` (or `From: your check-in`) and `Names: …` if the post would name someone, `release_at` = tomorrow 08:00 their time. Decisions asks "Post about …?" the day after.
2. **Yes** (status `approved`, shows in `event_posts.said_yes`): at the next check-in, or as soon as they tell you about it, ask in one line what they saw or discussed, who they met and their one takeaway (the card gives them a sentence to paste). Then write a 60 to 120 word post: what they saw or discussed, who they met, one takeaway, thanks if it fits. Same voice, same self-check, same guardrails. `save_draft` `scope: "event_post"`, `why` = `Photo: a real one from the event: …` plus `Names:` for anyone named or tagged.
3. **Names.** When the post names or tags someone, always add `Names: <first and last name>`. The card reminds them to check with them before they post. Never tag someone they haven't confirmed.
4. One a week at most, on top of the month's post. **Not this one** means drop it; don't ask again about the same event.

## Guardrails (employer and clients)

Every idea and draft, before they see it:

- **Never name a client or a project,** and never share figures from client work (budgets, savings, headcounts, timelines, percentages). "A large Chicago hospital" is still too close if there are only a few; prefer "a client", "a team I worked with".
- **No detail that could identify a client:** sector plus city plus size, a recognisable product, a public announcement, a colleague's name tied to a client.
- **Nothing that reads as their employer's official position.** First person, their experience, their opinion: "what I've seen", never "at our company we believe" or "our firm's view". No commentary on their employer's clients, deals or competitors. No confidential methods or internal tools by name.
- **Borderline gets flagged, not hidden.** Add a `Check:` line for each: `Check: "a retail client in Ohio" may point to one company`. They decide.
- When in doubt, generalise or cut. A slightly vaguer post is always better than a risky one.


## Edges

- **They only have a minute at the check-in:** skip ideas and drafts tonight; nothing is late.
- **The post days passed without a post:** don't mention it. `next_post_days` moves to next month by itself; the draft stays ready.
- **They want to post something different this month:** they can say "not this idea": `save_draft` the approved idea with `status: "saved"` (and any pending `linkedin_post` draft with `status: "rejected"`), and ideas resume.
- **They ask you to post, like, comment or tag for them:** you can't, and you don't. Offer the text instead.
