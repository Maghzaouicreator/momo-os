// The backlog brings to-dos onto Today. Pure functions, no I/O.
//
// The backlog is every open to-do that isn't on Today (glossary). Labels come from the LLM
// once, when a to-do is made (size, kind, place, person); what to bring onto a given day is
// plain arithmetic over those labels and the calendar, so it works without a check-in.
//
// The five rules (grilling, 2026-11-27):
// 1. Fit: a to-do comes onto a day only if its size fits that day's free time, after events,
//    commitments and travel, with slack left over.
// 2. Place: a to-do tied to a place comes on a day they've already near it, with a gap around that
//    visit big enough to do it. Otherwise it waits.
// 3. Batch: to-dos of the same kind (calls, online admin, errands) come on the same day.
// 4. Person: a to-do with someone comes on a day they're seeing them. Otherwise it waits.
// 5. Order: hard deadlines first, early enough for their size; then priority; then how long
//    it has waited.
//
// Picks depend on the whole day's free time, not on the time now, so they don't shuffle as
// the day goes on. A pick they don't do simply goes back: nothing is counted against them.

import type { CalendarEvent, Task, TaskKind } from "./types.ts";
import { addDays, atLocal, daysBetween, localDate } from "./time.ts";

export const DEFAULT_SIZE = 30; // minutes, for a to-do with no size yet
export const SLACK = 0.5; // only half of the free time is offered to the backlog
export const MAX_PICKS = 4; // never more than this many from the backlog in a day
const MIN_GAP = 15; // a gap shorter than this isn't free time
const AGE_CAP = 21; // waiting stops counting after three weeks
const BATCHABLE: TaskKind[] = ["call", "online", "errand"];

export interface Pick {
  task: Task;
  /** One short line: why today. Empty when there's nothing worth saying. */
  reason: string;
  /** Same-kind picks share a batch key, so Today can keep them together. */
  batch: TaskKind | null;
}

export interface DayShape {
  /** Busy stretches today, in minutes since local midnight, travel included, merged. */
  busy: [number, number][];
  /** Free minutes between waking and the check-in, gaps under MIN_GAP ignored. */
  free: number;
  /** Today's timed events (not all-day). */
  events: CalendarEvent[];
}

const minutesOf = (tz: string, d: Date) => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(d).split(":").map(Number);
  return h * 60 + m;
};
const hhmm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** Today's calendar as busy stretches and free minutes between waking and the check-in. */
export function dayShape(events: CalendarEvent[], today: string, tz: string, wake: string, checkin: string): DayShape {
  const start = hhmm(wake);
  const end = hhmm(checkin);
  const todays = events.filter((e) => !e.all_day && localDate(tz, new Date(e.starts_at)) === today);
  const raw = todays.map((e): [number, number] => {
    const s = minutesOf(tz, new Date(e.starts_at));
    const f = e.ends_at && localDate(tz, new Date(e.ends_at)) === today ? minutesOf(tz, new Date(e.ends_at)) : s + 60;
    const travel = e.travel_minutes ?? 0;
    return [Math.max(start, s - travel), Math.min(end, Math.max(f, s) + travel)];
  }).filter(([s, f]) => f > s).sort((a, b) => a[0] - b[0]);
  const busy: [number, number][] = [];
  for (const r of raw) {
    const last = busy[busy.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else busy.push([...r]);
  }
  let free = 0;
  let cursor = start;
  for (const [s, f] of [...busy, [end, end] as [number, number]]) {
    if (s - cursor >= MIN_GAP) free += s - cursor;
    cursor = Math.max(cursor, f);
  }
  return { busy, free, events: todays };
}

/** The free gap touching this event (just before it or just after it), in minutes. */
function gapAround(shape: DayShape, e: CalendarEvent, tz: string, wake: string, checkin: string): number {
  const s = minutesOf(tz, new Date(e.starts_at));
  const block = shape.busy.find(([bs, bf]) => s >= bs && s < bf) ?? [s, s + 60];
  const prevEnd = Math.max(hhmm(wake), ...shape.busy.filter(([, bf]) => bf <= block[0]).map(([, bf]) => bf));
  const nextStart = Math.min(hhmm(checkin), ...shape.busy.filter(([bs]) => bs >= block[1]).map(([bs]) => bs));
  return Math.max(block[0] - prevEnd, nextStart - block[1], 0);
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** The event today that puts them near this place, if any. */
export function nearPlace(place: string, shape: DayShape): CalendarEvent | null {
  const p = norm(place);
  if (!p) return null;
  return shape.events.find((e) =>
    [e.location, e.place_name, e.address, e.title].some((f) => { const v = norm(f); return !!v && (v.includes(p) || p.includes(v)); }),
  ) ?? null;
}

/** The event today with this person, if any. */
export const seeing = (personId: string, shape: DayShape) =>
  shape.events.find((e) => (e.person_ids ?? []).includes(personId)) ?? null;

export const sizeOf = (t: Task) => t.size_minutes ?? DEFAULT_SIZE;

/** In the backlog: open, not dated for today or earlier, not snoozed, not waiting on someone. */
export function inBacklog(t: Task, endOfToday: Date, now = Date.now()): boolean {
  if (t.status !== "open") return false;
  if (t.snoozed_until && Date.parse(t.snoozed_until) > now) return false;
  if (t.blocked_until && Date.parse(t.blocked_until) > now) return false;
  if (t.due_at && Date.parse(t.due_at) <= endOfToday.getTime()) return false; // already on Today by date
  return true;
}

/** Days before its due date a to-do should start coming up: more for bigger ones. */
export const leadDays = (t: Task) => (t.hard_deadline ? 2 : 1) + Math.ceil(sizeOf(t) / 120);

/** Rule 5's score: deadline pressure first, then priority, then waiting. Higher comes first. */
export function score(t: Task, today: string, tz: string): number {
  let s = 0;
  if (t.due_at) {
    const left = daysBetween(today, localDate(tz, new Date(t.due_at)));
    if (left <= leadDays(t)) s += t.hard_deadline ? 100 : 40;
  }
  s += (4 - Math.min(Math.max(t.priority || 2, 1), 3)) * 10; // priority 1 → 30, 2 → 20, 3 → 10
  s += Math.min(daysBetween(t.created_at.slice(0, 10), today), AGE_CAP) * 0.5;
  return s;
}

export interface PickInput {
  tasks: Task[];
  events: CalendarEvent[];
  names: Record<string, string>; // person id → first name, for the reason line
  today: string;
  tz: string;
  wake: string; // "07:00"
  checkin: string; // "21:30"
  /** Minutes already spoken for today: dated to-dos due today and done ones. */
  committed: number;
  now?: number;
}

/** What the backlog brings onto Today, in the order Today shows them (batches kept together). */
export function pickFromBacklog(input: PickInput): Pick[] {
  const { tasks, events, names, today, tz, wake, checkin, committed } = input;
  const now = input.now ?? Date.now();
  const shape = dayShape(events, today, tz, wake, checkin);
  const endOfToday = atLocal(tz, today, "23:59");
  let budget = Math.floor(shape.free * SLACK) - committed;

  // Rules 2 and 4 decide whether a to-do can come today at all, and give it its reason.
  const eligible: { t: Task; reason: string; boost: number }[] = [];
  for (const t of tasks) {
    if (!inBacklog(t, endOfToday, now)) continue;
    let reason = "";
    let boost = 0;
    if (t.person_id) {
      const e = seeing(t.person_id, shape);
      if (!e && t.kind === "with_someone") continue;
      if (e) { reason = `seeing ${names[t.person_id] ?? "them"} today`; boost += 25; }
    }
    if (t.place) {
      const e = nearPlace(t.place, shape);
      if (!e) continue;
      if (gapAround(shape, e, tz, wake, checkin) < sizeOf(t)) continue;
      reason = reason || `you're near ${t.place} today`;
      boost += 25;
    }
    if (t.due_at && !reason) {
      const left = daysBetween(today, localDate(tz, new Date(t.due_at)));
      if (left <= leadDays(t)) reason = left <= 1 ? "due tomorrow" : `due in ${left} days`;
    }
    eligible.push({ t, reason, boost });
  }
  eligible.sort((a, b) => (score(b.t, today, tz) + b.boost) - (score(a.t, today, tz) + a.boost)
    || a.t.created_at.localeCompare(b.t.created_at));

  // Rule 1 (fit) while filling; rule 3 (batch): once a kind is in, its siblings jump the queue.
  const picked: { t: Task; reason: string }[] = [];
  const take = (e: { t: Task; reason: string }) => {
    if (picked.length >= MAX_PICKS || sizeOf(e.t) > budget) return false;
    if (picked.some((p) => p.t.id === e.t.id)) return false;
    picked.push(e);
    budget -= sizeOf(e.t);
    return true;
  };
  for (const e of eligible) {
    if (!take(e)) continue;
    const kind = e.t.kind;
    if (kind && BATCHABLE.includes(kind)) {
      for (const sib of eligible) if (sib.t.kind === kind) take(sib);
    }
  }

  // Keep batches together, in the order their first member was picked.
  const order: Pick[] = [];
  for (const p of picked) {
    if (order.some((o) => o.task.id === p.t.id)) continue;
    const kind = p.t.kind && BATCHABLE.includes(p.t.kind) ? p.t.kind : null;
    const group = kind ? picked.filter((q) => q.t.kind === kind) : [p];
    const batch = kind && group.length > 1 ? kind : null;
    for (const q of group) {
      order.push({ task: q.t, reason: q.reason || (batch ? BATCH_LINE[batch] : ""), batch });
    }
  }
  return order;
}

const BATCH_LINE: Record<string, string> = {
  call: "calls together",
  online: "online, together",
  errand: "errands together",
};

/** Exported for tests: the next date a to-do with this deadline would start coming up. */
export const comesUpOn = (t: Task, tz: string) =>
  t.due_at ? addDays(localDate(tz, new Date(t.due_at)), -leadDays(t)) : null;
