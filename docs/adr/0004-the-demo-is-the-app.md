# ADR 0004: The demo is the real app with a database in the page

**Status:** accepted

**Context.** A public demo needs to be instant, free to run, safe from strangers, and true to the product. A shared server fails the first three. Mock data scattered through the components fails the last, and rots.

**Decision.** `npm run demo` builds the same app and swaps two modules: the database client and the Claude client. The database is Postgres itself (PGlite, compiled to WebAssembly). It runs the real migrations and the same sample data as local development. Conversations are recordings of real runs, labelled as such, and their changes are made in the visitor's own copy.

**Why**
- No component knows it is in a demo. If a migration breaks, the demo's test breaks.
- Every visitor gets a private copy, and reloading starts it over.
- Nobody can spend our API credits.

**Consequences**
- The first visit downloads about 6 MB.
- Free typing isn't possible in the demo. It says so.
