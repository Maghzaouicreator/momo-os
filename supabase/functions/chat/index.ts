// Talk to Momo inside the app, with their own Claude API key.
//
// GET  /functions/v1/chat                 is a key set up, and does it work?
// POST /functions/v1/chat                 {"text": "...", "chat_id": "..."} → a stream of events
// POST /functions/v1/chat                 {"learn": "...", "level": "..."}  → a skill map to look over
//
// The key is a server secret (ANTHROPIC_API_KEY). It never reaches the browser.

import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { DEFAULT_MODEL, runAgent, type Usage } from "../_shared/agent.ts";
import { check, db } from "../_shared/db.ts";
import { buildId, MOMO_SYSTEM, momoTools } from "../_shared/momo.ts";
import { CORS, json, signedIn } from "../_shared/web.ts";
import { draftSkillMap } from "./skill_map.ts";

const MODEL = Deno.env.get("CLAUDE_MODEL") || DEFAULT_MODEL;
const MAX_TEXT = 8_000;

function claude(): Anthropic | null {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  return apiKey ? new Anthropic({ apiKey }) : null;
}

/** What went wrong, in words they can act on. */
function explain(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "Claude didn't accept the API key. Check ANTHROPIC_API_KEY.";
  if (err instanceof Anthropic.PermissionDeniedError) return "This API key isn't allowed to use this model.";
  if (err instanceof Anthropic.NotFoundError) return `This API key has no access to ${MODEL}.`;
  if (err instanceof Anthropic.RateLimitError) return "Claude is busy or your limit is reached. Try again in a minute.";
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Try again.";
  if (err instanceof Anthropic.APIError) return "Claude couldn't answer this time. Try again.";
  return "Something went wrong. What was already saved is on Today.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!(await signedIn(req))) return json({ error: "Not found" }, 404);

  const client = claude();
  if (req.method === "GET") {
    if (!client) return json({ ready: false, reason: "No API key yet" });
    try {
      await client.models.retrieve(MODEL); // free, and proves both the key and the model
      return json({ ready: true, model: MODEL });
    } catch (err) {
      return json({ ready: false, reason: explain(err) });
    }
  }
  if (req.method !== "POST") return json({ error: "Use GET or POST" }, 405);
  if (!client) return json({ error: "No API key yet. Add ANTHROPIC_API_KEY to your project's secrets." }, 409);

  const body = await req.json().catch(() => ({}));
  if (typeof body.learn === "string") {
    try {
      return json(await draftSkillMap(client, MODEL, body.learn, String(body.level ?? "")));
    } catch (err) {
      console.error(err);
      return json({ error: explain(err) }, 502);
    }
  }

  const text = String(body.text ?? "").trim();
  if (!text) return json({ error: "Nothing to send" }, 400);
  if (text.length > MAX_TEXT) return json({ error: "That's too long for one message" }, 400);
  return talk(client, text, body.chat_id ? String(body.chat_id) : null);
});

async function openChat(id: string | null) {
  const build = await buildId();
  if (id) {
    const found = check(await db.from("chats").select().eq("id", id).eq("build", build).maybeSingle());
    if (found) return found;
  }
  return check(await db.from("chats").insert({ build }).select().single());
}

async function talk(client: Anthropic, text: string, chatId: string | null): Promise<Response> {
  const chat = await openChat(chatId);
  const encoder = new TextEncoder();
  let send: (event: unknown) => void = () => {};
  let open = true;

  const work = async () => {
    send({ type: "chat", id: chat.id });
    const before = chat.usage as Usage;
    const save = async (messages: unknown, used: Usage) => {
      const usage = Object.fromEntries(Object.entries(used).map(([k, n]) => [k, n + (before[k as keyof Usage] ?? 0)]));
      check(await db.from("chats").update({ messages, usage }).eq("id", chat.id).select("id").single());
    };
    try {
      const result = await runAgent({
        client, model: MODEL, system: MOMO_SYSTEM, tools: momoTools, onEvent: send, save,
        messages: [...chat.messages, { role: "user", content: text }],
      });
      send({ type: "done", stopped: result.stopped });
    } catch (err) {
      console.error(err);
      send({ type: "error", message: explain(err) });
    }
  };

  // The phone can lock or lose signal mid-answer: the work carries on and is saved.
  const stream = new ReadableStream({
    start(controller) {
      send = (event) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          open = false;
        }
      };
      const done = work().finally(() => {
        if (open) controller.close();
        open = false;
      });
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil(done);
    },
    cancel() {
      open = false;
    },
  });
  return new Response(stream, { headers: { ...CORS, "content-type": "text/event-stream", "cache-control": "no-cache" } });
}
