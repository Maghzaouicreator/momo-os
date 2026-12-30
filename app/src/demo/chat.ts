// The demo's lib/chat.ts: conversations recorded from a real run, replayed at reading speed.
// What Claude changed in the recording is applied to the visitor's own database as it goes, so
// closing the conversation shows it on Today, in People and in the calendar, with Undo.

import type { ChatEvent, ChatStatus, MapDraft } from "../lib/chat";
import { STARTERS } from "../lib/starters";
import { apply, RECORDINGS, type Recording } from "./recordings";
import { ready } from "./supabase";
import { SETUP } from "./view";

export type { ChatEvent, ChatStatus, MapDraft };

export const SAMPLE = true;
export const OPENERS = RECORDINGS.filter((r) => !r.setup).map((r) => r.you);
export const FIRST_NOTES = RECORDINGS.filter((r) => r.setup).map((r) => r.you);

export const chatStatus = async (): Promise<ChatStatus> => ({ ready: true });

const played = new Set<Recording>();
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function sendChat(text: string, _chat: string | null, onEvent: (e: ChatEvent) => void): Promise<void> {
  const recording = RECORDINGS.find((r) => r.you === text && !!r.setup === SETUP);
  if (!recording) throw new Error("This demo only replays its sample conversations");
  const db = await ready;
  await wait(700);
  const again = played.has(recording); // said twice, done once
  played.add(recording);
  for (const step of recording.steps) {
    onEvent({ type: "tool", name: step.tool, status: "running" });
    await wait(step.changes ? 750 : 550);
    for (const change of again ? [] : step.changes ?? []) await apply(db, change, withDates);
    onEvent({ type: "tool", name: step.tool, status: "done" });
    await wait(120);
  }
  await wait(350);
  for (const word of withDates(recording.reply).match(/\S+\s*/g) ?? []) {
    onEvent({ type: "text", delta: word });
    await wait(28);
  }
  onEvent({ type: "done", stopped: "done" });
}

/** Recordings are replayed on other days: "{+2 weekday}" is the day after tomorrow, "{-15 date}" fifteen days ago. */
export function withDates(text: string, now = new Date()): string {
  const timeZone = SETUP ? undefined : "America/Chicago"; // where Maya lives
  const format = (days: number, how: Intl.DateTimeFormatOptions) =>
    new Date(now.getTime() + days * 86_400_000).toLocaleDateString("en-US", { timeZone, ...how });
  const toSunday = 7 - ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(format(0, { weekday: "short" }));
  return text.replace(/\{([+-]\d+|sunday) (weekday|date)\}/g, (_, days: string, kind: string) =>
    format(days === "sunday" ? toSunday : Number(days), kind === "weekday" ? { weekday: "long" } : { month: "long", day: "numeric" }));
}

/** The demo can't draw a map from anyone's words, and says so: it shows the closest ready-made one. */
export async function draftMap(learn: string, _level: string): Promise<MapDraft> {
  await wait(1600);
  const pick = /language|spanish|french|japanese|italian|german|arabic|speak/i.test(learn) ? "language"
    : /guitar|piano|music|violin|drum|sing/i.test(learn) ? "instrument" : "data";
  const { goal, topics } = STARTERS.find((s) => s.id === pick)!;
  return { goal, topics };
}
