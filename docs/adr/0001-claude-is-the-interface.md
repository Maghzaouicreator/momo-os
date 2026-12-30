# ADR 0001: Claude is the interface, the app is the result

**Status:** accepted

**Context.** Most planning apps ask people to type into forms, and most people stop after two weeks. Talking is easier, and Claude is already good at sorting what someone says. We could build our own assistant, or let Claude work directly on the data.

**Decision.** All data entry happens in conversation. A remote MCP server gives Claude typed tools over one Postgres database, and the app shows what came out of it. The app can also change everything by hand, but nothing requires it.

**Why**
- It runs on a Claude subscription people already pay for: no API bill, no key.
- The intake rules live in a prompt that anyone can read and change.
- Sorting happens while the person is there, so an unclear note gets one question instead of a guess.

**Consequences**
- If nobody talks to Claude for a day, notes from the phone wait in the inbox. [ADR 0002](0002-routines-fill-the-gaps.md) covers the work that can't wait.
- Tool descriptions and error messages are part of the product, because Claude reads them.
