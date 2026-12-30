# ADR 0003: Chat inside the app uses the connector's own tools

**Status:** accepted

**Context.** Some people have an API key and no subscription, or would rather not switch apps. A Claude subscription can't power another product's chat, so in-app chat needs the API.

**Decision.** One edge function runs the agent loop with the Messages API and calls the same tool handlers the MCP server uses, with the same instructions. There is no second set of tools or rules. The key is a server secret, and the browser never sees it.

**Why**
- One set of instructions and tools to improve. The scenarios in `evals/` run through the connector, and what they teach applies here too.
- The stable part (instructions and 42 tools) comes first in every request and is cached, so a conversation mostly pays for what's new.

**Consequences**
- The default model is Claude Opus 5.5. Claude Opus 5.6 requires 30-day data retention, and this is a diary; `CLAUDE_MODEL` changes it.
- Conversation history is only ever added to, never edited, which keeps the cache valid.
