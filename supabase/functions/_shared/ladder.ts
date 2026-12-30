// The stuck ladder for Claude's tools. Mirrors app/src/lib/stuck.ts; scripts/test-proactive.mjs
// checks the two agree for every age, so a change must be made in both.

export const LADDER = { missed: 1, smaller: 2, decide: 7, final: 14, skipAfter: 15 } as const;
export const HEADS_UP_DAYS = 2;

export type Level = "heads_up" | "missed" | "smaller" | "decide" | "final";

export function levelOf(age: number, hardDeadline = false): Level | null {
  if (age >= LADDER.final) return "final";
  if (age >= LADDER.decide) return "decide";
  if (age >= LADDER.smaller) return "smaller";
  if (age >= LADDER.missed) return "missed";
  if (hardDeadline && age >= -HEADS_UP_DAYS && age < 0) return "heads_up";
  return null;
}
