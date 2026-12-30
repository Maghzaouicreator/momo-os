// Momo's agent loop: one message from them in, tools run, one reply out.
//
// A hand-written loop rather than the SDK's runner because three things matter here:
// tools run one at a time and in order (they write to a database), the conversation is
// saved after every step (a phone can lock mid check-in), and each tool call is shown.

import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";

type Message = Anthropic.Beta.Messages.BetaMessageParam;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

export interface AgentTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; status: "running" | "done" | "failed" };

export interface AgentResult {
  messages: Message[];
  usage: Usage;
  stopped: "done" | "refused" | "cut_off" | "too_many_steps";
}

export interface Usage { input: number; output: number; cache_read: number; cache_write: number }

// Opus 5.5 rather than 5.6: 5.6 requires 30-day data retention, and this is someone's diary.
// It is also the model the scenarios in evals/ are run on.
export const DEFAULT_MODEL = "claude-opus-5-5";
const MAX_STEPS = 24; // a full check-in with a course deck takes about 15

export async function runAgent(opts: {
  client: Anthropic;
  model?: string;
  system: string;
  tools: AgentTool[];
  messages: Message[]; // ends with their new message; earlier turns are never edited
  onEvent?: (e: AgentEvent) => void;
  save?: (messages: Message[], usage: Usage) => Promise<void>;
}): Promise<AgentResult> {
  const { client, tools, onEvent = () => {}, save = async () => {} } = opts;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const messages = [...opts.messages];
  const usage: Usage = { input: 0, output: 0, cache_read: 0, cache_write: 0 };

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = client.beta.messages.stream({
      model: opts.model ?? DEFAULT_MODEL,
      max_tokens: 16_000,
      output_config: { effort: "medium" },
      // If a safety check declines a request, another Claude model answers in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // Two cache points. Tools and instructions never change between messages (no dates or
      // names in them), and the second one moves along with the conversation.
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      cache_control: { type: "ephemeral" },
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
      })),
      messages,
    });
    stream.on("text", (delta) => onEvent({ type: "text", delta }));
    const reply = await stream.finalMessage();

    usage.input += reply.usage.input_tokens;
    usage.output += reply.usage.output_tokens;
    usage.cache_read += reply.usage.cache_read_input_tokens ?? 0;
    usage.cache_write += reply.usage.cache_creation_input_tokens ?? 0;

    // A refused or cut-off reply can hold half a tool call: keep nothing from it.
    if (reply.stop_reason === "refusal") return { messages, usage, stopped: "refused" };
    if (reply.stop_reason === "max_tokens") return { messages, usage, stopped: "cut_off" };

    messages.push({ role: "assistant", content: reply.content });
    if (reply.stop_reason !== "tool_use") {
      await save(messages, usage);
      return { messages, usage, stopped: "done" };
    }

    const results: ToolResult[] = [];
    for (const block of reply.content) {
      if (block.type !== "tool_use") continue;
      onEvent({ type: "tool", name: block.name, status: "running" });
      const result = await runTool(byName.get(block.name), block);
      onEvent({ type: "tool", name: block.name, status: result.is_error ? "failed" : "done" });
      results.push(result);
    }
    // Saved only as a pair: a tool call without its result would break the next message.
    messages.push({ role: "user", content: results });
    await save(messages, usage);
  }
  return { messages, usage, stopped: "too_many_steps" };
}

async function runTool(
  tool: AgentTool | undefined,
  call: Anthropic.Beta.Messages.BetaToolUseBlock,
): Promise<ToolResult> {
  const base = { type: "tool_result" as const, tool_use_id: call.id };
  if (!tool) return { ...base, is_error: true, content: `There is no tool called ${call.name}` };
  try {
    const result = await tool.handler((call.input ?? {}) as Record<string, unknown>);
    return { ...base, content: JSON.stringify(result) };
  } catch (err) {
    // The reason goes back to Claude so it can fix the call and try again.
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${call.name}]`, message);
    return { ...base, is_error: true, content: message };
  }
}
