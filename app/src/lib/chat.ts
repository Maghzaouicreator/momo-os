// Talking to Momo inside the app, through the chat function and the person's own API key.
// Without a key the app hands over to the Claude app instead (components/Talk.tsx decides).

import { supabase, SUPABASE_URL } from "./supabase";
import type { MapTopic } from "../../../supabase/functions/_shared/skill_map.mjs";

export type ChatEvent =
  | { type: "chat"; id: string }
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; status: "running" | "done" | "failed" }
  | { type: "done"; stopped: "done" | "refused" | "cut_off" | "too_many_steps" }
  | { type: "error"; message: string };

export interface ChatStatus { ready: boolean; reason?: string; model?: string }
export interface MapDraft { goal: string; topics: MapTopic[] }

/** The demo replays recorded conversations instead of calling Claude (demo/chat.ts). */
export const SAMPLE = false;

/** Things worth saying first, shown while a conversation is empty. */
export const OPENERS = ["How was today? Let me tell you.", "What's on tomorrow?", "Who should I reach out to this week?"];

/** First-run examples: tap one, or write your own. */
export const FIRST_NOTES = ["Dentist on Thursday at 10", "Mom would love a silk scarf for her birthday", "Remind me to water the plants on Sundays"];

async function call(body?: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  return fetch(`${SUPABASE_URL}/functions/v1/chat`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${data.session?.access_token ?? ""}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Is an API key set up on their server, and does Claude accept it? */
export async function chatStatus(): Promise<ChatStatus> {
  try {
    const res = await call();
    return res.ok ? await res.json() : { ready: false, reason: "The chat function isn't deployed yet" };
  } catch {
    return { ready: false, reason: "Couldn't reach your server" };
  }
}

/** Send one message. Events arrive as Claude works; the promise ends when it's done. */
export async function sendChat(text: string, chatId: string | null, onEvent: (e: ChatEvent) => void): Promise<void> {
  const res = await call({ text, chat_id: chatId });
  if (!res.ok || !res.body) {
    const { error } = await res.json().catch(() => ({ error: null }));
    throw new Error(error ?? "Couldn't reach Claude. Try again.");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const parts = (rest + value).split("\n\n");
    rest = parts.pop()!;
    for (const p of parts) if (p.startsWith("data: ")) onEvent(JSON.parse(p.slice(6)));
  }
}

/** "I want to learn…" → a skill map to look over. Nothing is saved yet. */
export async function draftMap(learn: string, level: string): Promise<MapDraft> {
  const res = await call({ learn, level });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Couldn't draw the map. Try again.");
  return body;
}
