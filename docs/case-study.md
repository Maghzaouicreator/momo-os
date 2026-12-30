# Case study: an assistant that does the typing

## The problem

People don't fail at planning because they lack an app. They fail because the app is one more thing to keep up with. Habit trackers, to-do lists, calendars and contact apps all ask for the same thing: come here, fill this in, every day, in five places. The first bad week breaks it, and then the app greets you with everything you missed.

Two things changed that. Claude can turn two messy minutes of talking into the right dozen records. And MCP lets it write them into a product, instead of leaving them in a chat.

## The bet

**If keeping it up costs two minutes of talking, people will keep it up.** So the design starts from the conversation, and the app is what you look at afterwards.

Four choices follow from that:

1. **Conversation in, screens out.** The app is a place to read, tick and undo. You can type into it, and you rarely have to.
2. **One question at most.** Every question is a reason to put the phone down. If something is unclear, Claude does the clear parts and asks one thing.
3. **No guilt.** A skipped run has a reason, not a broken streak. Nothing red, no counts of what you missed.
4. **Everything can be undone.** People only let software act for them when a mistake costs one tap.

## Trade-offs

| Choice | Instead of | Why | What it costs |
|---|---|---|---|
| A connector for the Claude app | Building a chat first | People already pay for Claude and already talk to it | Setup has a copy-and-paste step |
| In-app chat with your own key, second | A hosted service | No one has to trust a stranger with a diary | Each person runs their own copy |
| Claude Opus 5.5 by default | Claude Opus 5.6, the newer model at the same price | 5.6 requires 30-day data retention | Not the newest model |
| 42 narrow tools | A few general ones, or raw database access | Each can check its input and say what went wrong in words Claude can act on | A long tool list, so caching matters |
| Summaries for money | Live bank connections | The useful part is one line per payday; the risk is in the transactions | You bring your own import |
| Demo in the browser | A shared demo server | Nothing to abuse, nothing to pay for | A 6 MB first visit |

## What it costs to run

- **Hosting:** fits in Supabase's free plan and any free static host.
- **With a Claude plan:** nothing extra.
- **With an API key:** about $0.16 for a quick note and $0.25 for an evening check-in at December 2026 prices. That's measured on the test runs, where nothing is cached yet; messages later in the same conversation cost less

## What the tests changed

I wrote fifteen conversations a real person might have and scored them. The first run was humbling: the data was almost always right and the replies were almost always too long. Someone who types "dentist moved to thursday 10am" doesn't want headings, bullets and a list of other things that were noticed.

The typical reply went from 156 words to 53, and conversations that passed every check went from 4 to 12 of 15. [The details, and what still fails, are in the test notes.](../evals/README.md)

Three lessons I'd take to any product built on Claude:

- **Say what a good answer looks like, in numbers.** "Keep it short" did nothing. "30 words at most for a quick note", with an example, fixed most of it in one edit.
- **Test the tester.** My judge was failing correct answers because it couldn't see what the tools had returned. And I was asking a model to judge length, which code can count.
- **Side work leaks into the reply.** Claude was sorting old notes in every conversation, as told, and then reporting on them. It needed to be told the work is quiet.

## What I'd do next

- **Measure the bet.** The number that matters is check-ins in week four. Everything else is decoration.
- **Make setup one click.** The copy-and-paste step in the Claude app is where I'd expect to lose people.
- **A second person.** Every scenario uses Maya. Someone with shift work, or three kids, would find things she can't.
