<img src="docs/images/readme/hero.webp" alt="Momo OS. For everything you meant to do. Talk for two minutes a day, Claude does the rest." width="100%">

<p align="center">
  <a href="https://maghzaouicreator.github.io/momo-os/"><img src="docs/images/readme/go-demo.webp" alt="Try the demo" height="42"></a>&nbsp;
  <a href="https://maghzaouicreator.github.io/momo-os/film/"><img src="docs/images/readme/go-film.webp" alt="Watch the film" height="42"></a>&nbsp;
  <a href="docs/self-hosting.md"><img src="docs/images/readme/go-own.webp" alt="Run your own" height="42"></a>&nbsp;
  <a href="docs/case-study.md"><img src="docs/images/readme/go-study.webp" alt="The case study" height="42"></a>
</p>

**Momo OS is a personal operating system you talk to.** Claude remembers, sorts and prepares, so you only do the parts that need you. The demo is the whole app with a made-up person's life in it. It runs entirely in your browser, so tap anything.

<a href="https://maghzaouicreator.github.io/momo-os/film/"><img src="docs/images/film.gif" alt="Say how the day went once: the run, the dentist and the to-do all land where they belong" width="100%"></a>

<p align="center"><sub><a href="https://maghzaouicreator.github.io/momo-os/film/">The full film</a> is 2 min 15 s, with sound.</sub></p>

## What it does

<img src="docs/images/readme/say.webp" alt="You say: Tired today, skipped my run. Soccer ran late again, so no Python. The dentist moved to 11 tomorrow. And I need to ask Leo his jacket size. Momo OS logs the skipped run, moves the dentist and says to leave at 10:25, plans the message to Leo for tomorrow at 6:30 pm, and writes tomorrow's brief." width="100%">

Claude logs the skipped run with its reason, notices that soccer keeps winning over Python, moves the appointment, works out when to leave, saves the to-do and writes tomorrow's brief. You get two or three sentences back, and every change has an Undo.

<img src="docs/images/readme/screens.webp" alt="Four iPhones: the morning with when to leave, the evening check-in, this week's course picks, and the people to keep close" width="100%">

| | |
|---|---|
| **Today** | Only what needs you now. In the evening it turns into the check-in. |
| **Calendar** | When to leave, not only when it starts, with a notification 15 minutes before and one when it's time. Private events show a neutral label. |
| **Momo** | Holds you to it. If you keep saying "this month I learn Python" and soccer keeps winning, Momo asks whether you mean it. |
| **Overnight** | Momo looks at what you opened, skipped and finished, and changes one thing. Every change is listed in Settings, and "Not true" removes it. |
| **Commitments** | Promises with reasons, not streaks with guilt. |
| **Growth** | Say what you want to learn and get a skill map. It fills in from what you did, never from how you rate yourself. |
| **People** | What you last talked about, what to ask next, birthdays and gifts. Momo drafts; you send. |
| **Finance** | One calm summary per payday. Transactions are never stored. |

Turn off what you don't want. It stays out of sight.

<img src="docs/images/readme/laptop.webp" alt="Momo OS on a laptop: the day, the schedule and what's waiting for tonight" width="100%">

## Two ways to connect

- **Your Claude plan.** Momo OS is a connector (a remote MCP server), so you talk in the Claude app you already use.
- **An API key.** You talk inside Momo OS. The key stays on your own server.

Both use the same tools, rules and data.

The connector is a standard remote MCP server, and ChatGPT, Gemini and Grok accept those too: [how to add it](docs/self-hosting.md#chatgpt-gemini-or-grok). It's built and tested with Claude.

## Try it

You need [Node 22.18 or newer](https://nodejs.org).

```bash
git clone https://github.com/Maghzaouicreator/momo-os && cd momo-os
npm install
npm run demo
```

No account, no key, no database to install. To use it with your own life, follow [Run your own copy](docs/self-hosting.md).

## How it's built

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#f7f1e8", "primaryTextColor": "#1c1b1a", "primaryBorderColor": "#d9cfbf", "lineColor": "#8d8a85", "edgeLabelBackground": "#f7f1e8", "tertiaryTextColor": "#1c1b1a"}}}%%
flowchart TB
  you([You]) -->|talk| claude[Claude app]
  you -->|talk or tap| app[Momo OS app]
  claude -->|"&nbsp;&nbsp;MCP, 42 tools&nbsp;&nbsp;"| tools
  app -->|chat| agent[Agent loop]
  agent -->|"&nbsp;&nbsp;Messages API&nbsp;&nbsp;"| api[Claude API]
  agent --> tools[Tool handlers]
  tools --> db[(Postgres)]
  app -->|row-level security| db
  db --> log[Change log and Undo]
  classDef lilac fill:#dfddff,stroke:#c4c0ff,color:#1c1b1a
  classDef amber fill:#ffc777,stroke:#f0b15a,color:#1c1b1a
  classDef peach fill:#ffd3a8,stroke:#f2bd8b,color:#1c1b1a
  classDef mint fill:#bff0d8,stroke:#9fdcc0,color:#1c1b1a
  classDef indigo fill:#4a45ee,stroke:#4a45ee,color:#ffffff
  class you amber
  class claude,api lilac
  class app,agent peach
  class tools indigo
  class db,log mint
```

React and TypeScript on the front, Postgres and Deno edge functions on Supabase behind it. Some parts worth opening:

- **[One set of tools, two front doors.](docs/adr/0003-same-tools-in-the-app.md)** The connector and in-app chat run the same handlers: [`mcp/tools.ts`](supabase/functions/mcp/tools.ts), [`_shared/agent.ts`](supabase/functions/_shared/agent.ts).
- **Everything Claude does can be undone.** Each write goes through one function that records before and after: [`_shared/db.ts`](supabase/functions/_shared/db.ts).
- **[The demo is the real app.](docs/adr/0004-the-demo-is-the-app.md)** Postgres compiled to WebAssembly runs the real migrations in the page: [`app/src/demo`](app/src/demo).
- **The prompt is a product, so it's tested.** Fifteen conversations, scored: [`evals`](evals).
- **[The instructions](prompts/project-instructions.md)** are plain Markdown. Change how Momo behaves without touching code.

## Does it work?

Most of this product is a prompt and a set of tools, and neither fails loudly. So fifteen conversations run against the real server and get scored, by counting where possible and by a second model where not.

<img src="docs/images/readme/score.webp" alt="95 of 98 checks pass; the first run got 80 of 97. A typical reply is 53 words; it used to be 156." width="100%">

The two runs differ in a few checks. [What failed, what changed, and what still fails](evals/README.md)

`npm test` runs the logic and demo tests with nothing else installed. `npm run test:api` plays a full check-in against a local server: 57 checks.

## What's where

```
app/         the web app (add it to a phone's home screen), and its demo mode
supabase/    database migrations, sample data and the server functions
prompts/     how Claude behaves: instructions and session guides
evals/       conversations that test it
shortcuts/   iPhone Shortcuts: capture from the Action Button, leave-on-time alarms
docs/        self-hosting, case study, design decisions, glossary
```

## Credits

Built by Mohamed Maghzaoui with [Claude Code](https://claude.com/claude-code). The look is inspired by Oura's app; the project isn't affiliated with Oura or Anthropic. Third-party code is listed in [NOTICES.md](NOTICES.md).

[MIT license](LICENSE)

<img src="docs/images/readme/end.webp" alt="Momo OS. Do what you say." width="100%">
