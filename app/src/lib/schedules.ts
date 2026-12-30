// People schedules: someone's usual week (work, school, gym) expanded into
// blocks for the calendar overlay. Read-only: they're context, not events.

import type { Person, ScheduleBlock } from "./types";
import { addDays, atLocal, daysBetween, localDate } from "./time";

export interface ScheduleSpan {
  person: Person;
  block: ScheduleBlock;
  color: string;
  date: string; // local date in their timezone
  startMin: number; // minutes since their local midnight
  endMin: number;
}

// Calm, distinct overlay colours; each person keeps theirs by position in the list.
const PALETTE = ["#d9577a", "#3f8fd2", "#2fa37a", "#c98a1d", "#8a63d2", "#d26a3f"];

export const scheduledPeople = (everyone: Person[]) =>
  everyone.filter((p) => p.schedule?.blocks?.length);

export function personColor(everyone: Person[], id: string): string {
  const i = scheduledPeople(everyone).findIndex((p) => p.id === id);
  return PALETTE[Math.max(0, i) % PALETTE.length];
}

const isoWeekday = (iso: string) => ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const mondayOf = (iso: string) => addDays(iso, 1 - isoWeekday(iso));

function happensOn(b: ScheduleBlock, date: string): boolean {
  if (!b.days.includes(isoWeekday(date))) return false;
  const every = b.every_weeks ?? 1;
  if (every <= 1 || !b.anchor) return true;
  // The anchor is the first time it happens ("my next weekend shift is Nov 21"): nothing before it.
  const weeks = Math.round(daysBetween(mondayOf(b.anchor), mondayOf(date)) / 7);
  return weeks >= 0 && weeks % every === 0;
}

function minutesIn(tz: string, d: Date): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false })
    .format(d).split(":").map(Number);
  return (h % 24) * 60 + m;
}

/** Every block for these people between from (inclusive) and to (exclusive), in their timezone. */
export function expandSchedules(people: Person[], everyone: Person[], from: string, to: string, tz: string): ScheduleSpan[] {
  const out: ScheduleSpan[] = [];
  for (const person of people) {
    const s = person.schedule;
    if (!s?.blocks?.length) continue;
    const theirTz = s.timezone || tz;
    const color = personColor(everyone, person.id);
    // One day of margin each side, in case their timezone shifts a block across midnight.
    for (let d = addDays(from, -1); d < addDays(to, 1); d = addDays(d, 1)) {
      for (const block of s.blocks) {
        if (!happensOn(block, d)) continue;
        const starts = atLocal(theirTz, d, block.start);
        const ends = atLocal(theirTz, d, block.end);
        const date = localDate(tz, starts);
        if (date < from || date >= to) continue;
        const startMin = minutesIn(tz, starts);
        const endMin = localDate(tz, ends) === date ? minutesIn(tz, ends) : 24 * 60;
        out.push({ person, block, color, date, startMin, endMin: Math.max(endMin, startMin + 15) });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
}

/** "12–8", "8:45–11:30", "9–5" */
export function spanLabel(startMin: number, endMin: number): string {
  const f = (m: number) => {
    const h = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""}`;
  };
  return `${f(startMin)}–${f(endMin)}`;
}

export const firstNameOf = (p: Person) => p.name.split(" ")[0];
