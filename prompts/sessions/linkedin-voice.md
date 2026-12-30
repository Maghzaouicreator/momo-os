# Session: learn their LinkedIn voice (one time)

Run once, when they say "learn my LinkedIn voice", or before the first post draft when `get_voice_examples` (scope `linkedin_post`) has no style guide. Goal: posts that sound like them. Past posts are a **starting point, not the target**: combine their phrasing and rhythm with how they think out loud at check-ins, into a short style guide they confirm.

## Rules that don't bend

- **They paste, you read.** Never open, browse or search LinkedIn. Work only from text they paste or a file they share.
- **Their own posts only.** Not reposts, comments, or anything other people wrote. Skip anything that names a client or shares client details: don't save it in Momo OS.

## Steps

1. **Load.** `get_context`, then `get_voice_examples` with scope `linkedin_post` (anything already saved: don't save it twice) and with scope `momo` (how they talk at check-ins).
2. **Ask once.** "Paste five to ten posts you wrote and still like. If you have none, paste a few messages that sound like you."
3. **Save each one** with `add_voice_example`, scope `linkedin_post`, exactly as they wrote it.
4. **Listen to how they think.** `search_memory` for recent check-ins about work, projects or posts. Note the words they use, how they build an argument, what excites them, what they doubt. This is the target voice: past posts may be more formal than they really are.
5. **Write the style guide.** 10 to 15 lines they can read in a minute: voice, first lines that work, rhythm, words they use and never would, the structure of their best posts, and what to change to sound more like they do at check-ins. Fixed rules: 150 to 300 words for the month's post, no hashtag pile, no emoji bullet lists.
6. **Show it** with two or three of their own first lines as examples. Ask one question: "Does this sound like you? Anything to change?"
7. **Save it only when they confirm:** `update_profile` with `style_guide: { linkedin_post: "<the guide>" }`. Until then, no post draft is written (`linkedin-posts.md` step 2 waits for it).
8. **End** with one line: "Read N posts · saved M to your writing style · style guide saved."

## Later

- When they rewrite a draft line in conversation, save the pair with `add_voice_example` (scope `linkedin_post`).
- When they say the guide is off ("too formal", "I'd never say that"), update it whole with `update_profile` and say what changed in one line.
