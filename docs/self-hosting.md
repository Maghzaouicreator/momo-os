# Run your own copy

About ten minutes. Your data lives in your own Supabase project, and nobody else can reach it.

**You need**
- [Node 22.18 or newer](https://nodejs.org)
- The [Supabase command line](https://supabase.com/docs/guides/local-development/cli/getting-started) and a Supabase account (the free plan is enough)
- Claude: a paid plan, an API key, or both

## 1. The database and the server

Create an empty project at [supabase.com/dashboard](https://supabase.com/dashboard), then:

```bash
git clone https://github.com/Maghzaouicreator/momo-os && cd momo-os
npm install
supabase login
supabase link
npm run setup
```

`npm run setup` creates the tables, turns public sign-ups off, makes the secrets, deploys the functions and asks for the email and password you'll sign in with. It's safe to run again.

## 2. The app

`npm run dev` opens it on your computer. To use it on your phone, put it online:

```bash
npm run build
```

That makes `app/dist`, plain files for any static host (Vercel, Netlify, Cloudflare Pages). On a host that builds for you, use `app` as the folder and copy the three values from `app/.env.local` into its settings; they're public by design.

On an iPhone, open the address in Safari, tap Share, then **Add to Home Screen**. Notifications work from there.

## 3. Connect Claude

**With a Claude plan.** `npm run connector` prints an address. In Claude, open Settings, Connectors, **Add custom connector**, and paste it. Then create a project called Momo OS, paste `prompts/project-instructions.md` as its instructions and add the files in `prompts/sessions` as its knowledge. Say "check-in" to start. Copy that project's address into Momo OS under Settings so the app opens it for you.

**With an API key.** `npm run claude-key` asks for the key and keeps it on your server. You then talk to Momo inside the app, and pay Anthropic for what you use.

You can do both. They share the same data.

### ChatGPT, Gemini or Grok

The address `npm run connector` prints works with any app that takes a remote MCP server. Add it as a custom connector without sign-in, then paste `prompts/project-instructions.md` as the project's instructions, the same as with Claude.

- **ChatGPT:** [developer mode](https://developers.openai.com/api/docs/guides/developer-mode), on the web. Which plans may write through a connector changes, so check yours.
- **Gemini:** [add a custom app](https://support.google.com/gemini/answer/17209137) on gemini.google.com.
- **Grok:** [grok.com/connectors](https://docs.x.ai/grok/connectors), New Connector, Custom.

Momo OS is written and scored with Claude. Other models get the same tools and rules, but nobody has scored them yet.

## Optional

- **Let Momo learn overnight:** add [prompts/routines/overnight.md](../prompts/routines/overnight.md) as a nightly Claude Code routine with your Momo OS connector. It writes at most two things: one lesson about how to help you, and one question for the morning
- **Capture from the Action Button or Siri:** [shortcuts/quick-capture.md](../shortcuts/quick-capture.md)
- **Alarms for leaving on time:** [shortcuts/leave-by-alarms.md](../shortcuts/leave-by-alarms.md)
- **Real transit times:** add `GOOGLE_MAPS_API_KEY` to `supabase/functions/.env.hosted` and run `npm run setup` again
- **LinkedIn connections:** drop your own `Connections.csv` export into a conversation and Claude imports it

## Finance

Momo OS stores summaries, never transactions: a row per payday in `finance_snapshots`. There is no bank connection in this version. The shape of a row is in the sample data at the end of `supabase/seed.sql`; anything that can write that row, such as a script over your bank's CSV export, fills the Finance screen.

## Work on it

```bash
supabase start
npm run setup:local
npm run dev
```

This runs everything on your computer with Maya's sample data. `npm test` needs nothing running; `npm run test:api` and `npm run evals` need the local copy.

## Security

- The connector address contains a 256-bit secret. Anyone who has it can read your data. To replace it, delete `MCP_SECRET` from `.env.hosted`, run `npm run setup`, and update the address in Claude.
- `.env.hosted` and `app/.env.local` stay on your computer and are ignored by git.
- An event you mark private shows a neutral label on the lock screen and wherever others might see it.
