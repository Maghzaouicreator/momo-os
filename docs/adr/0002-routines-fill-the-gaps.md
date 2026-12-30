# ADR 0002: Scheduled routines fill what a missed check-in leaves

**Status:** accepted

**Context.** At first everything ran inside the evening check-in: the coach's insight, learning picks, drafts. After a week without check-ins, all of it had gone stale at once, and a less useful app gave fewer reasons to check in.

**Decision.** Work that has to happen on a schedule runs in Claude routines with the same connector attached. They only fill in what the check-in didn't do.

**Why**
- The check-in goes back to being for talking.
- One quiet week no longer freezes the whole app.

**Consequences**
- An insight written without tonight's check-in can't use what they would have said. It reads the last six weeks and says so.
- A routine can fail without anyone noticing, so each one ends by naming what it couldn't do.
