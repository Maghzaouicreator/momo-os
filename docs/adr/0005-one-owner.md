# ADR 0005: One copy, one person

**Status:** accepted

**Context.** This data is as private as data gets: moods, family, money. A hosted service for many people would need a company behind it: support, compliance, breach response.

**Decision.** Everyone runs their own copy. The database allows a single account, enforced by a trigger and not only by the sign-up setting. Row-level security is on for every table, and only that account passes it.

**Consequences**
- Setup takes about ten minutes instead of a sign-up form. `npm run setup` does most of it.
- Sharing between people isn't possible, and isn't planned.
