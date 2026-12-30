// Discreet mode: anything they marked private (a life area, commitment,
// event or to-do) never shows its real title where others might see it: push
// text on the lock screen and alarm labels. The neutral label stands in.

import { check, db, type Row } from "./db.ts";

export interface Privacy {
  label: string;
  titles: string[]; // real titles of private things, longest first
}

/** Private titles: private commitments, open to-dos and nearby events, their own flag or their life area's. */
export async function loadPrivacy(): Promise<Privacy> {
  const [profile, goals, commitments, tasks, events] = await Promise.all([
    db.from("profile").select("private_label").eq("id", 1).single(),
    db.from("goals").select("id").eq("private", true),
    db.from("commitments").select("title, goal_id, private").eq("active", true),
    db.from("tasks").select("title, goal_id, private").eq("status", "open"),
    db.from("event_schedule").select("title").eq("is_private", true)
      .gte("starts_at", new Date(Date.now() - 2 * 86_400_000).toISOString())
      .lte("starts_at", new Date(Date.now() + 3 * 86_400_000).toISOString()),
  ]);
  const privateGoals = new Set((check(goals) as Row[]).map((g) => g.id));
  const own = (r: Row) => r.private === true || (r.goal_id && privateGoals.has(r.goal_id));
  const titles = [
    ...(check(commitments) as Row[]).filter(own),
    ...(check(tasks) as Row[]).filter(own),
    ...(check(events) as Row[]),
  ].map((r) => String(r.title).trim()).filter(Boolean);
  return {
    label: String((check(profile) as Row).private_label || "Personal"),
    titles: [...new Set(titles)].sort((a, b) => b.length - a.length),
  };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces every private title in `text` with the label. */
export function mask(p: Privacy, text: string): string {
  return p.titles.reduce((t, title) => t.replace(new RegExp(escape(title), "gi"), p.label), text);
}
