// Alarms for today: the morning iOS Shortcut asks for today's remaining
// leave-by times and sets a phone alarm for each (a web app can't set alarms).
//
// GET /functions/v1/alarms
// Authorization: Bearer <CAPTURE_SECRET>   (the same Shortcut token as quick capture)
//
// {"alarms": [{"time": "08:40", "time_12h": "8:40 AM", "label": "Momo OS · Leave for Dentist (9:30 AM)", ...}]}

import { bearer, secretMatches } from "../_shared/auth.ts";
import { check, db, type Row } from "../_shared/db.ts";
import { localNow } from "../_shared/time.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fmt(tz: string, iso: string, hour12: boolean): string {
  return new Intl.DateTimeFormat(hour12 ? "en-US" : "en-GB", {
    timeZone: tz, hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hour12,
  }).format(new Date(iso)).replace(/\u202f/g, " ");
}

Deno.serve(async (req) => {
  if (!secretMatches(bearer(req), Deno.env.get("CAPTURE_SECRET"))) return json({ error: "Not found" }, 404);

  const profile = check(await db.from("profile").select("timezone").eq("id", 1).single()) as Row;
  const tz = profile.timezone as string;
  const today = localNow(tz).date;

  const events = check(
    await db.from("event_schedule").select().not("leave_at", "is", null)
      .gt("leave_at", new Date().toISOString())
      .lte("leave_at", new Date(Date.now() + 26 * 3600_000).toISOString()).order("leave_at"),
  ) as Row[];

  const alarms = events
    .filter((e) => localNow(tz, new Date(e.leave_at as string)).date === today)
    .map((e) => ({
      event_id: e.id,
      time: fmt(tz, e.leave_at as string, false),
      time_12h: fmt(tz, e.leave_at as string, true),
      iso: e.leave_at,
      // display_title is the neutral label for a private event: alarms show on the lock screen.
      label: `Momo OS · Leave for ${e.display_title ?? e.title} (${fmt(tz, e.starts_at as string, true)})`,
    }));

  await db.from("alarm_runs").insert({ local_date: today, alarms });

  return json({
    alarms,
    count: alarms.length,
    message: alarms.length
      ? `${alarms.length} leave-by ${alarms.length === 1 ? "alarm" : "alarms"} for today`
      : "No leave-by alarms today",
  });
});
