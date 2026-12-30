// What belongs on Today, and in what order. Pure functions, no I/O.
//
// Rules (Experience Architecture §8):
// - time-bound first (due within 2 hours), then everything else by how long
//   it has been neglected; neglect stops counting after 7 days so nothing
//   turns into a guilt pile;
// - at most five cards; the rest go under "Later today".

import type { CommitmentStatus, Item, Task } from "./types";
import { daysBetween, dayKey } from "./time";

export const CARD_CAP = 5;
const NEGLECT_CAP_DAYS = 7; // same as the stuck detector: past this, the Sunday review raises it

/** Which commitments have calendar blocks, and which have one today. */
export interface Blocks {
  scheduled: Set<string>;
  today: Set<string>;
}

/** Is this commitment for today? Only the day's own: daily ones, ones with a
 *  calendar block today, or ones whose set days include today. Flexible weekly
 *  and monthly ones (no block, no set day) live in Commitments, not on Today. */
export function isDueToday(c: CommitmentStatus, today: string, skippedToday: Set<string>, blocks?: Blocks): boolean {
  if (!c.active || c.done_today || skippedToday.has(c.id)) return false;
  if (c.snoozed_until && Date.parse(c.snoozed_until) > Date.now()) return false;
  // A light reminder is simply due on its weekday or its date of the month.
  if (c.kind === "reminder") {
    return (c.cadence.days ?? []).includes(dayKey(today)) || (c.cadence.dates ?? []).includes(Number(today.slice(8)));
  }
  if (c.target - c.done_this_period <= 0) return false;

  if (c.cadence.per === "day") return true;
  if (blocks?.scheduled.has(c.id)) return blocks.today.has(c.id);
  return (c.cadence.days ?? []).includes(dayKey(today));
}

/** The commitments that show as circles on Today: habits and learning, not light
 *  reminders (those stay in the list as tasks). A circle shows when the commitment is for
 *  today (daily, a block today, or today is one of its days, which act as a window: Fri–Sun
 *  until done that week), when a flexible weekly one (no days, no block) still has some left
 *  this week, or when it was done today (shown filled, so a second tap can undo). */
export function circlesToday(
  commitments: CommitmentStatus[], today: string, skippedToday: Set<string>, blocks: Blocks,
): CommitmentStatus[] {
  return commitments.filter((c) => {
    if (c.kind === "reminder" || !c.active) return false;
    if (c.done_today) return true;
    if (isDueToday(c, today, skippedToday, blocks)) return true;
    if (skippedToday.has(c.id) || (c.snoozed_until && Date.parse(c.snoozed_until) > Date.now())) return false;
    if (c.target - c.done_this_period <= 0) return false;
    // A calendar block beats the window (2026-11-27): Coffee with Dad has a Saturday block, so it
    // shows on Saturday, not all of Fri–Sun. Without a block, its days are the window.
    if (blocks.scheduled.has(c.id)) return blocks.today.has(c.id);
    if ((c.cadence.days ?? []).includes(dayKey(today))) return true;
    return c.cadence.per === "week" && !(c.cadence.days ?? []).length && !blocks.scheduled.has(c.id);
  });
}

export function isTaskDueToday(t: Task, endOfToday: Date): boolean {
  if (t.status !== "open") return false;
  if (t.snoozed_until && Date.parse(t.snoozed_until) > Date.now()) return false;
  return t.due_at !== null && Date.parse(t.due_at) <= endOfToday.getTime();
}

function neglectDays(item: Item, today: string): number {
  const since = item.kind === "commitment"
    ? (item.c.last_done_on ?? item.c.period_start)
    : (item.t.last_progress_at ?? item.t.created_at).slice(0, 10);
  return Math.min(Math.max(daysBetween(since, today), 0), NEGLECT_CAP_DAYS);
}

function isTimeBound(item: Item): boolean {
  return item.kind === "task" && item.t.due_at !== null && Date.parse(item.t.due_at) - Date.now() < 2 * 3600_000;
}

export function orderItems(items: Item[], today: string): Item[] {
  return [...items].sort((a, b) => {
    const tb = Number(isTimeBound(b)) - Number(isTimeBound(a));
    if (tb) return tb;
    if (a.kind === "task" && b.kind === "task" && isTimeBound(a) && isTimeBound(b)) {
      return Date.parse(a.t.due_at!) - Date.parse(b.t.due_at!);
    }
    return neglectDays(b, today) - neglectDays(a, today);
  });
}

/** When a light reminder comes up: "Mon and Thu", "1st of the month". */
export function reminderWhen(c: CommitmentStatus): string {
  const dates = c.cadence.dates ?? [];
  if (dates.length) return `${dates.map(ordinal).join(" and ")} of the month`;
  const days = (c.cadence.days ?? []).map((d) => d.slice(0, 1).toUpperCase() + d.slice(1, 3));
  return days.length ? days.join(" and ") : rhythmLabel(c);
}

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** "1 of 3 this week", "Daily", "Done 2 of 4 this month" */
export function progressLabel(c: CommitmentStatus): string {
  if (c.cadence.per === "day" && c.target === 1) return "Daily";
  const unit = c.cadence.per === "day" ? "today" : c.cadence.per === "week" ? "this week" : "this month";
  return `${c.done_this_period} of ${c.target} ${unit}`;
}

/** "3× a week", "daily", "every 2 weeks" */
export function rhythmLabel(c: CommitmentStatus): string {
  const { per, times = 1, every = 1 } = c.cadence;
  if (per === "day") return times === 1 ? "daily" : `${times}×/day`;
  if (every > 1) return times === 1 ? `every ${every} ${per}s` : `${times}× / ${every} ${per}s`;
  if (times === 1) return per === "week" ? "weekly" : "monthly";
  return `${times}×/${per === "week" ? "wk" : "mo"}`;
}

/** Fresh start: last period was missed entirely and nothing done yet this period. */
export function isFreshStart(c: CommitmentStatus): boolean {
  if (c.cadence.per === "day" || c.done_this_period > 0 || !c.last_done_on) return false;
  const periodDays = c.cadence.per === "week" ? 7 * (c.cadence.every ?? 1) : 31;
  return daysBetween(c.last_done_on, c.period_start) > periodDays;
}
