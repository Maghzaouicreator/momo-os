// Where undated to-dos can go: which days have room, and the free windows to propose.
// Pure functions in minutes since local midnight, so Claude's tool and the tests share them.

export interface Span { start: number; end: number }
export interface DayInput {
  weekday: number;      // 0 Sunday ... 6 Saturday
  events: Span[];       // calendar events that day
  priorities: number;   // priorities already on their plate
}
export type DayKind = "heavy" | "normal" | "free";

/** Weekday evenings after 6 pm; weekend mornings. */
export const WINDOWS = { weekday: { start: 18 * 60, end: 22 * 60 }, weekend: { start: 8 * 60, end: 12 * 60 } };

/** Heavy: three or more priorities or more than two events. Free: at most one of each. */
export function dayKind(d: DayInput): DayKind {
  if (d.priorities >= 3 || d.events.length > 2) return "heavy";
  if (d.priorities <= 1 && d.events.length <= 1) return "free";
  return "normal";
}

export interface Plan {
  kind: DayKind;
  /** How many to-dos to place. */
  max: number;
  /** Heavy days take only tiny ones (about 10 minutes). */
  tinyOnly: boolean;
  /** Free windows, long enough for one to-do. */
  windows: Span[];
}

export function placementPlan(d: DayInput): Plan {
  const kind = dayKind(d);
  const tiny = kind === "heavy";
  // At least 30 minutes, an hour clear of any event; tiny ones need only 10 minutes and a short buffer.
  const minLen = tiny ? 10 : 30;
  const buffer = tiny ? 15 : 60;
  const w = d.weekday === 0 || d.weekday === 6 ? WINDOWS.weekend : WINDOWS.weekday;
  let free: Span[] = [{ ...w }];
  for (const e of [...d.events].sort((a, b) => a.start - b.start)) {
    const blocked = { start: e.start - buffer, end: e.end + buffer };
    free = free.flatMap((s) => {
      if (blocked.end <= s.start || blocked.start >= s.end) return [s];
      const out: Span[] = [];
      if (blocked.start > s.start) out.push({ start: s.start, end: blocked.start });
      if (blocked.end < s.end) out.push({ start: blocked.end, end: s.end });
      return out;
    });
  }
  return { kind, max: kind === "free" ? 3 : kind === "heavy" ? 2 : 1, tinyOnly: tiny, windows: free.filter((s) => s.end - s.start >= minLen) };
}

/** Lay the to-dos (durations in minutes) one after another in the windows. Fewer if they don't fit. */
export function pickSlots(plan: Plan, durations: number[]): { start: number; minutes: number }[] {
  const out: { start: number; minutes: number }[] = [];
  const windows = plan.windows.map((w) => ({ ...w }));
  for (const raw of durations.slice(0, plan.max)) {
    const minutes = plan.tinyOnly ? Math.min(raw, 10) : raw;
    const w = windows.find((x) => x.end - x.start >= minutes);
    if (!w) break;
    out.push({ start: w.start, minutes });
    w.start += minutes + 10; // a short gap before the next
  }
  return out;
}

export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
