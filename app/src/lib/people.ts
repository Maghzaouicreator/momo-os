// People: labels and lookups shared by the hub, the person page and Today.
// Neutral words only: "last talked 5 weeks ago", never "overdue".

import type { TodayData } from "./data";
import type { CalendarEvent, Person } from "./types";
import { CIRCLES, CLOSENESS } from "./types";
import { daysBetween } from "./time";

/** "05-22" → "May 22" */
export function birthdayLabel(mmdd: string): string {
  const [m, d] = mmdd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(2000, m - 1, d)));
}

/** "today", "tomorrow", "in 3 days", "Sat", "Nov 12" */
export function dayLabel(iso: string, today: string): string {
  const n = daysBetween(today, iso);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n < 7) return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
}

/** "today", "3 days ago", "5 weeks ago", "4 months ago" */
export function agoLabel(iso: string, today: string): string {
  const n = daysBetween(iso, today);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 14) return `${n} days ago`;
  if (n < 63) return `${Math.round(n / 7)} weeks ago`;
  if (n < 365) return `${Math.round(n / 30)} months ago`;
  const y = Math.round(n / 365);
  return `${y} ${y === 1 ? "year" : "years"} ago`;
}

export const circleLabel = (p: Person) => CIRCLES.find((c) => c.value === p.circle)?.label ?? p.circle;

/** "Mom", "Payments engineer · Ledgerly", "Friend" */
export function personLine(p: Person): string {
  const work = [p.role, p.company].filter(Boolean).join(" · ");
  return [p.relationship, work].filter(Boolean).join(" · ") || circleLabel(p);
}

/** "Every 3 weeks · last talked 5 weeks ago", or "No reminders · last talked …" */
export function keepInTouchLine(p: Person, data: TodayData): string {
  const s = data.status[p.id];
  const rhythm = s?.rhythm_days
    ? p.rhythm_days ? `Every ${rhythmWords(p.rhythm_days)}` : `Every ${CLOSENESS.find((c) => c.value === p.closeness)!.rhythm.replace("about every ", "")}`
    : "No reminders";
  const last = s?.last_contact_on ? `last talked ${agoLabel(s.last_contact_on, data.today)}` : "no contact logged yet";
  return `${rhythm} · ${last}`;
}

function rhythmWords(days: number): string {
  if (days % 7 === 0) return days === 7 ? "week" : `${days / 7} weeks`;
  return days === 1 ? "day" : `${days} days`;
}

/** Search over name, nicknames, relationship, work, where they met, country and summary. Accents and case don't matter. */
export function matchesSearch(p: Person, query: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
  const q = norm(query.trim());
  if (!q) return true;
  const hay = norm([p.name, ...p.aliases, p.relationship, p.role, p.company, p.met_at, p.country, p.summary]
    .filter(Boolean).join(" "));
  return q.split(/\s+/).every((w) => hay.includes(w));
}

/** Today's events with this person that haven't ended yet. */
export function meetingsToday(p: Person, data: TodayData): CalendarEvent[] {
  const now = Date.now();
  return data.events.filter((e) =>
    e.person_ids?.includes(p.id) && localDay(e, data) === data.today &&
    Date.parse(e.ends_at ?? e.starts_at) + 3600_000 > now
  );
}

function localDay(e: CalendarEvent, data: TodayData): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: data.profile.timezone }).format(new Date(e.starts_at));
}

/** A birthday close enough to mention: within 14 days. */
export function birthdaySoon(p: Person, data: TodayData): number | null {
  const n = data.status[p.id]?.birthday_in_days;
  return n !== null && n !== undefined && n <= 14 ? n : null;
}

export const firstName = (p: Person) => p.name.split(" ")[0];
