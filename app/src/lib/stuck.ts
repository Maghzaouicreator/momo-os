// Stuck to-dos: a ladder that changes what they are asked to do as a dated to-do ages.
// Pure functions, no I/O; the thresholds live here and nowhere else (the 15-day auto-skip is
// mirrored in app_auto_skip_stuck).

import type { Task } from "./types";

// Self-contained (no imports) so the same file runs under the plain-Node tests.
const localDate = (tz: string, d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Days after the due date. */
export const LADDER = { missed: 1, smaller: 2, decide: 7, final: 14, skipAfter: 15 } as const;
/** Warn a hard deadline this many days ahead. */
export const HEADS_UP_DAYS = 2;
/** Up to this many of Today's cards are reserved for stuck to-dos. */
export const STUCK_SLOTS = 2;

export type Level = "heads_up" | "missed" | "smaller" | "decide" | "final";
const RANK: Record<Level, number> = { heads_up: 0, missed: 1, smaller: 2, decide: 3, final: 4 };

export interface Stuck { task: Task; level: Level; age: number }

/** Days past the due date (negative before it). Undated to-dos are placed, not laddered. */
export function ageOf(t: Task, tz: string, today: string): number | null {
  if (!t.due_at) return null;
  return daysBetween(localDate(tz, new Date(t.due_at)), today);
}

export function levelOf(age: number, hardDeadline = false): Level | null {
  if (age >= LADDER.final) return "final";
  if (age >= LADDER.decide) return "decide";
  if (age >= LADDER.smaller) return "smaller";
  if (age >= LADDER.missed) return "missed";
  if (hardDeadline && age >= -HEADS_UP_DAYS && age < 0) return "heads_up";
  return null;
}

/** A to-do waits on someone until the date to ask again; the ladder pauses meanwhile. */
export const isWaiting = (t: Task, today: string) =>
  !!t.blocked_on && (!t.blocked_until || t.blocked_until > today);

/** Open dated to-dos on the ladder, the furthest along first. */
export function stuckTasks(tasks: Task[], tz: string, today: string): Stuck[] {
  const out: Stuck[] = [];
  for (const t of tasks) {
    if (t.status !== "open" || isWaiting(t, today)) continue;
    if (t.snoozed_until && Date.parse(t.snoozed_until) > Date.now()) continue;
    const age = ageOf(t, tz, today);
    if (age === null) continue;
    const level = levelOf(age, t.hard_deadline);
    if (level) out.push({ task: t, level, age });
  }
  return out.sort((a, b) => RANK[b.level] - RANK[a.level] || b.age - a.age);
}

/** The ones that take a reserved slot at the top of Today: day 2 and beyond, and heads-ups. */
export const topStuck = (stuck: Stuck[]) => stuck.filter((s) => s.level !== "missed").slice(0, STUCK_SLOTS);

/** Plain words for how long, never "overdue". */
export function ageLabel(s: Stuck): string {
  if (s.level === "heads_up") return s.age === -1 ? "Due tomorrow" : `Due in ${-s.age} days`;
  return s.age === 1 ? "Yesterday" : `${s.age} days ago`;
}

const GENERIC_STEP = "Open it and spend two minutes on the first small bit.";

/** The small first step: Claude's if it wrote one, else a generic one so the ladder never needs AI. */
export const firstStepOf = (t: Task) => t.first_step?.trim() || GENERIC_STEP;

/** Does Claude have something to offer on this one? */
export const hasHelp = (t: Task) => (t.help_level ?? "you") !== "you" && !!(t.claude_prompt || t.claude_steps);

/** A placement proposal that is still live: not expired, and its slot hasn't passed. */
export function liveProposal(t: Task, now = Date.now()): boolean {
  if (!t.proposed_slot || !t.proposed_at || t.status !== "open") return false;
  return Date.parse(t.proposed_slot) > now && now - Date.parse(t.proposed_at) < 36 * 3600_000;
}

/** The nudge is shown only while it is fresh enough to still be true (written this ladder step or recently). */
export const nudgeOf = (t: Task, now = Date.now()) =>
  t.nudge && t.nudge_at && now - Date.parse(t.nudge_at) < 3 * 86_400_000 ? t.nudge : null;

/** The level for each age from 0 to `max`, for checking the ladder against the database function. */
export const ladderLevels = (max: number) => Array.from({ length: max + 1 }, (_, i) => levelOf(i));
