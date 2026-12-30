// Life areas: each goal is an area ("Health: strong, well fed…" → Health), and
// each area has one colour across the calendar.

import type { Goal } from "./types";

// Muted, warm-leaning hues that sit on the sandstone and dusk grounds.
const COLORS: Record<string, string> = {
  health: "#6f8a5a",
  family: "#b8822e",
  marriage: "#b36a78",
  friends: "#5f86ad",
  career: "#6466d8",
  learning: "#4f8f8c",
  money: "#8a7a3c",
  faith: "#8f73a8",
};
const SPARE = ["#5f8a83", "#a8694f", "#7f80bb", "#9c8546"];

/** "Health: strong, well fed" → "Health" */
export const areaName = (goal: Goal) => goal.title.split(":")[0].trim();

export function areaColor(goal: Goal): string {
  const name = areaName(goal).toLowerCase();
  if (COLORS[name]) return COLORS[name];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SPARE[h % SPARE.length];
}

/** Colour for an event's area, or undefined when it has none. */
export function eventColor(goals: Goal[], goalId: string | null): string | undefined {
  const g = goalId ? goals.find((x) => x.id === goalId) : undefined;
  return g ? areaColor(g) : undefined;
}
