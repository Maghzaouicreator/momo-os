// Dates in their timezone (profile.timezone), never the device's guess.

export function localDate(tz: string, d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}

export function localHour(tz: string, d = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hour12: false }).format(d)) % 24;
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday = 0 … Sunday = 6 */
export function weekdayIndex(iso: string): number {
  return (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;
}

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const dayKey = (iso: string) => DAY_KEYS[weekdayIndex(iso)];
export const dayName = (key: string) =>
  ({ mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" })[key.slice(0, 3).toLowerCase()] ??
    key;

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

export function headerDate(tz: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" })
    .format(new Date());
}

export function clock(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" })
    .format(new Date(iso)).toLowerCase();
}

/** "5:30 pm" today, "Fri" within a week, else "Oct 12". Neutral either way. */
export function dueLabel(dueAt: string, tz: string): string {
  const today = localDate(tz);
  const day = localDate(tz, new Date(dueAt));
  if (day === today) return clock(dueAt, tz);
  if (Math.abs(daysBetween(day, today)) < 7) {
    return `${dayName(dayKeyOf(day))}${day > today ? ` ${clock(dueAt, tz)}` : ""}`;
  }
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: tz }).format(new Date(dueAt));
}

/** "Tue", "yesterday", "today" relative to today. */
export function lastDoneLabel(iso: string | null, today: string): string {
  if (!iso) return "not done yet";
  const d = daysBetween(iso, today);
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return dayName(dayKeyOf(iso));
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`));
}
const dayKeyOf = (iso: string) => DAY_KEYS[weekdayIndex(iso)];

/** The wall-clock moment "HH:MM on local date" in tz, as a Date. */
export function atLocal(tz: string, isoDate: string, hhmm: string): Date {
  const guess = new Date(`${isoDate}T${hhmm}:00Z`);
  // Correct the guess by the zone's offset at that moment.
  const asLocal = new Date(guess.toLocaleString("en-US", { timeZone: tz }));
  const asUtc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (asLocal.getTime() - asUtc.getTime()));
}

export function tomorrowMorningFor(tz: string): Date {
  return atLocal(tz, addDays(localDate(tz), 1), "08:00");
}

export function snoozeOptions(tz: string, eveningHour = 19): { label: string; until: Date }[] {
  const now = new Date();
  const today = localDate(tz);
  const tomorrow = addDays(today, 1);
  const options = [{ label: "In 1 hour", until: new Date(now.getTime() + 3600_000) }];
  if (localHour(tz) < eveningHour - 1) {
    options.push({ label: "This evening", until: atLocal(tz, today, `${eveningHour}:00`) });
  }
  options.push({ label: "Tomorrow morning", until: atLocal(tz, tomorrow, "08:00") });
  return options;
}
