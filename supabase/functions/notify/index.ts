// Push notifications: the morning brief, the evening check-in reminder,
// nudges for what's due (no daily limit) and, for family only, birthdays and
// threads due today. Every push opens the card it is
// about, and nothing is sent twice (notifications log).
//
// POST /functions/v1/notify
//   x-cron-secret: <CRON_SECRET>   {"tick": true}  ← pg_cron, every 5 minutes
//   Authorization: Bearer <user>   {"test": true}  ← "Send a test push" in Settings

import webpush from "npm:web-push@3.6.7";
import { bearer, secretMatches } from "../_shared/auth.ts";
import { check, db, type Row } from "../_shared/db.ts";
import { localNow } from "../_shared/time.ts";
import { LADDER, levelOf } from "../_shared/ladder.ts";
import { sendPendingUpdates } from "../_shared/invite.ts";
import { loadPrivacy, mask, type Privacy } from "../_shared/privacy.ts";
import { lookupPending } from "../_shared/travel.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS } });

// Notifications are optional. Without the two keys the tick still plans the calendar and prepares
// briefs; nothing is pushed.
const VAPID = { publicKey: Deno.env.get("VAPID_PUBLIC_KEY"), privateKey: Deno.env.get("VAPID_PRIVATE_KEY") };
if (VAPID.publicKey && VAPID.privateKey) {
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "https://momo-os.local", VAPID.publicKey, VAPID.privateKey);
}

interface Push {
  kind: "brief" | "checkin" | "nudge" | "test" | "people" | "event_soon" | "leave_soon" | "leave_now";
  ref: string;
  title: string;
  body: string;
  url: string;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------

/** Claims the notification (unique per kind/day/ref), then sends it to every device. */
// Private titles, loaded once per request: no push ever names a private item.
let privacy: Promise<Privacy> | null = null;

async function send(p: Push, localDate: string): Promise<{ sent: boolean; delivered: number; failed: number }> {
  const pv = await (privacy ??= loadPrivacy());
  p = { ...p, title: mask(pv, p.title), body: mask(pv, p.body) };
  const claim = await db.from("notifications").insert({
    kind: p.kind, local_date: localDate, ref_id: p.ref, title: p.title, body: p.body, url: p.url,
  }).select("id").single();
  if (claim.error) return { sent: false, delivered: 0, failed: 0 }; // already sent today

  const subs = VAPID.privateKey ? check(await db.from("push_subscriptions").select()) as Row[] : [];
  let delivered = 0;
  let failed = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        JSON.stringify({ title: p.title, body: p.body, url: p.url, tag: `${p.kind}:${p.ref}` }),
        { TTL: 3600, urgency: p.kind === "nudge" ? "normal" : "high" },
      );
      delivered++;
      await db.from("push_subscriptions").update({ last_success_at: new Date().toISOString(), failure_count: 0 })
        .eq("id", s.id);
    } catch (err) {
      failed++;
      const status = (err as { statusCode?: number }).statusCode;
      console.error("push failed", status, (err as Error).message);
      // Gone for good (app removed, permission revoked): forget the device.
      if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
      else await db.from("push_subscriptions").update({ failure_count: Number(s.failure_count) + 1 }).eq("id", s.id);
    }
  }));
  await db.from("notifications").update({ delivered, failed }).eq("id", claim.data.id);
  return { sent: true, delivered, failed };
}

// ---------------------------------------------------------------------------
// What is due
// ---------------------------------------------------------------------------

async function morningBrief(today: string, nowMin: number, tz: string): Promise<Push> {
  let brief = check(await db.from("briefs").select().eq("date", today).maybeSingle()) as Row | null;
  // Today's leave-by times always come from the calendar, which may have changed since last night.
  const leaveBy = (await todaysLeaves(tz, today)).map((e) => ({
    event: e.title, starts_at: e.starts_at, leave_at: e.leave_at, place: e.place_name ?? e.location,
  }));
  if (!brief) {
    // No check-in last night: a quick brief from what's due, no mention of the miss.
    const due = await dueItems(today, tz, true, 24 * 60 - nowMin);
    const priorities = due.slice(0, 3).map((d) => d.title);
    const suggestion = await somedaySuggestion(tz, today, priorities.length);
    brief = check(
      await db.from("briefs").insert({ date: today, priorities, leave_by: leaveBy, source: "fallback", suggestion })
        .select().single(),
    ) as Row;
  } else {
    await db.from("briefs").update({ leave_by: leaveBy }).eq("id", brief.id);
  }
  await db.from("briefs").update({ sent_at: new Date().toISOString() }).eq("id", brief.id);
  const priorities = (brief.priorities as string[]) ?? [];
  const leave = leaveBy[0];
  const drafts = (check(
    await db.from("drafts").select("id, release_at").eq("status", "pending"),
  ) as Row[]).filter((d) => !d.release_at || Date.parse(d.release_at as string) <= Date.now() + 12 * 3600_000).length;
  const stuck = await topStuckLine(tz, today);
  const parts = [
    priorities.length ? `${priorities.length === 1 ? "1 priority" : `${priorities.length} priorities`} today` : "A light day",
    stuck,
    leave ? `leave ${hhmm(tz, leave.leave_at as string)} for ${leave.event}` : "",
    drafts ? `${drafts} ${drafts === 1 ? "message" : "messages"} to approve` : "",
  ].filter(Boolean);
  return {
    kind: "brief",
    ref: "",
    title: "Good morning",
    body: `${parts.join(" · ")}${priorities.length ? `: ${priorities.join(" · ")}` : ""}`,
    url: "/",
  };
}

/** At most one stuck to-do in the morning push: the furthest along, 7 days or more past due (never the 2-day step).
 *  A private to-do is never named. */
async function topStuckLine(tz: string, today: string): Promise<string> {
  const open = check(await db.from("tasks").select("title, due_at, private, blocked_on, blocked_until, snoozed_until")
    .eq("status", "open").not("due_at", "is", null)) as Row[];
  let best: { title: string; age: number; private: boolean } | null = null;
  for (const t of open) {
    if (t.blocked_on && (!t.blocked_until || (t.blocked_until as string) > today)) continue;
    if (t.snoozed_until && Date.parse(t.snoozed_until as string) > Date.now()) continue;
    const due = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(t.due_at as string));
    const age = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86_400_000);
    if (levelOf(age) && age >= LADDER.decide && (!best || age > best.age)) best = { title: t.title as string, age, private: !!t.private };
  }
  if (!best) return "";
  return best.private ? "One to-do has been waiting a while" : `${best.title} has been waiting ${best.age} days`;
}

/** "8:40 AM" in their timezone. */
function hhmm(tz: string, iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso)).replace(/\u202f/g, " ");
}

/** A light day (under 3 priorities, at most 2 events) has room for one someday to-do:
 *  the one waiting longest, with what they said about it. */
async function somedaySuggestion(tz: string, today: string, priorities: number) {
  if (priorities >= 3) return null;
  const events = (check(
    await db.from("event_schedule").select("starts_at")
      .gte("starts_at", new Date(Date.now() - 86_400_000).toISOString())
      .lte("starts_at", new Date(Date.now() + 2 * 86_400_000).toISOString()),
  ) as Row[]).filter((e) => localNow(tz, new Date(e.starts_at as string)).date === today);
  if (events.length > 2) return null;
  const now = new Date().toISOString();
  const [task] = check(
    await db.from("tasks").select("id, title, notes").eq("status", "open").is("due_at", null)
      .or(`snoozed_until.is.null,snoozed_until.lt.${now}`).order("created_at").limit(1),
  ) as Row[];
  return task ? { task_id: task.id, title: task.title, said: task.notes ?? null } : null;
}

async function todaysLeaves(tz: string, today: string): Promise<Row[]> {
  const rows = check(
    await db.from("event_schedule").select().not("leave_at", "is", null)
      .gte("starts_at", new Date(Date.now() - 86_400_000).toISOString())
      .lte("starts_at", new Date(Date.now() + 2 * 86_400_000).toISOString()).order("leave_at"),
  ) as Row[];
  return rows.filter((e) => localNow(tz, new Date(e.leave_at as string)).date === today);
}

/** "Coffee with Dad in 15 min" for events with no travel (commitment blocks, calls). */
async function startAlerts(tz: string, today: string, already: (k: string, r?: string) => boolean) {
  const now = Date.now();
  const soon = check(
    await db.from("event_schedule").select().is("leave_at", null).eq("all_day", false)
      .gt("starts_at", new Date(now).toISOString())
      .lte("starts_at", new Date(now + 16 * 60_000).toISOString()),
  ) as Row[];
  const sent: Record<string, unknown> = {};
  for (const e of soon) {
    const id = e.id as string;
    if (already("event_soon", id)) continue;
    const mins = Math.max(1, Math.round((Date.parse(e.starts_at as string) - now) / 60_000));
    const ends = e.ends_at ? ` – ${hhmm(tz, e.ends_at as string)}` : "";
    const family = await familyLine(id);
    sent[id] = await send({
      kind: "event_soon", ref: id, title: `${e.title} in ${mins} min`,
      body: `${hhmm(tz, e.starts_at as string)}${ends}${e.location && !e.is_private ? ` · ${e.location}` : ""}${family}`,
      url: "/",
    }, today);
  }
  return sent;
}

/** "Leave in 15 min" before each leave-by time, then "Time to leave" at it (or as soon as it's known). */
async function leaveAlerts(tz: string, today: string, already: (k: string, r?: string) => boolean) {
  const now = Date.now();
  const sent: Record<string, unknown> = {};
  for (const e of await todaysLeaves(tz, today)) {
    const leave = Date.parse(e.leave_at as string);
    if (Date.parse(e.starts_at as string) <= now) continue;
    const where = e.is_private ? null : e.place_name ?? e.location; // a private event's place stays off the lock screen
    const what = `${e.title} at ${hhmm(tz, e.starts_at as string)}${where && !String(e.title).includes(String(where)) ? ` · ${where}` : ""}`;
    const id = e.id as string;
    // Arrival = leave time + travel: the early buffer before the event starts.
    // Past the leave time (event added late, or they're running behind), it's now + travel.
    const arrive = hhmm(tz, new Date(Math.max(leave, now) + Number(e.travel_minutes ?? 0) * 60_000).toISOString());
    const by = e.travel_minutes ? `${e.travel_minutes} min${e.travel_estimated ? " (estimate)" : ""}` : "";
    if (now >= leave - 15 * 60_000 && now < leave && !already("leave_soon", id) && !already("leave_now", id)) {
      const mins = Math.max(1, Math.round((leave - now) / 60_000));
      sent[id] = await send({
        kind: "leave_soon", ref: id, title: `Leave in ${mins} min`,
        body: `${what}. Leave at ${hhmm(tz, e.leave_at as string)} to arrive by ${arrive}.${await familyLine(id)}`,
        url: `/?card=event:${id}`,
      }, today);
    } else if (now >= leave && !already("leave_now", id)) {
      // Any time until the event starts, so an event added after its leave time still gets one.
      sent[id] = await send({
        kind: "leave_now", ref: id, title: "Time to leave",
        body: `Leave now and you'll arrive by ${arrive} for ${what}${by ? ` · ${by} away` : ""}.`,
        url: `/?card=event:${id}`,
      }, today);
    }
  }
  return sent;
}

// ---------------------------------------------------------------------------
// Family: the only people who reach their lock screen
// ---------------------------------------------------------------------------

/** " · her checkup is Tuesday": for an event with family, their soonest open thread, else what
 *  happened last time. Empty for anyone else. */
async function familyLine(eventId: string): Promise<string> {
  const ev = check(await db.from("events").select("person_ids").eq("id", eventId).maybeSingle()) as Row | null;
  const ids = (ev?.person_ids as string[] | undefined) ?? [];
  if (!ids.length) return "";
  const family = check(await db.from("people").select("id, name").in("id", ids).eq("circle", "family")) as Row[];
  for (const p of family) {
    const [thread] = check(
      await db.from("threads").select("title").eq("person_id", p.id).eq("status", "open")
        .order("due_on", { nullsFirst: false }).limit(1),
    ) as Row[];
    if (thread) return ` · ${thread.title}`;
    const [last] = check(
      await db.from("interactions").select("text").contains("person_ids", [p.id])
        .order("occurred_on", { ascending: false }).limit(1),
    ) as Row[];
    if (last) {
      const text = String(last.text);
      return ` · Last time: ${text.length > 70 ? text.slice(0, 67) + "..." : text}`;
    }
  }
  return "";
}

/** Birthdays (the day itself, and 3 days before while no gift is bought) and threads due today,
 *  for family only. Friends, work and network stay on Today. */
async function familyPushes(today: string): Promise<Push[]> {
  const family = check(await db.from("people").select("id, name, relationship").eq("circle", "family")) as Row[];
  if (!family.length) return [];
  const ids = family.map((p) => p.id as string);
  const [status, gifts, threads] = await Promise.all([
    db.from("people_status").select("id, birthday_in_days").in("id", ids).in("birthday_in_days", [0, 3]),
    db.from("gifts").select("person_id, status, given_at").in("person_id", ids),
    db.from("threads").select("id, person_id, title").in("person_id", ids).eq("status", "open").eq("due_on", today),
  ]);
  const byId = new Map(family.map((p) => [p.id as string, p]));
  // "Mom's birthday", but "Youssef's birthday" rather than "Brother's".
  const PARENTS = ["mom", "dad", "mother", "father", "mum", "grandma", "grandpa", "grandmother", "grandfather"];
  const first = (p: Row) =>
    PARENTS.includes(String(p.relationship ?? "").toLowerCase()) ? String(p.relationship) : String(p.name).split(" ")[0];
  const giftOf = (id: string) => {
    const g = (check(gifts) as Row[]).filter((x) => x.person_id === id);
    if (g.some((x) => x.status === "bought")) return "bought";
    if (g.some((x) => x.status === "given" && Date.parse(x.given_at as string) > Date.now() - 60 * 86_400_000)) return "given";
    return g.some((x) => x.status === "idea") ? "idea" : "none";
  };
  const out: Push[] = [];
  for (const s of check(status) as Row[]) {
    const p = byId.get(s.id as string)!;
    const gift = giftOf(p.id as string);
    if (s.birthday_in_days === 0) {
      out.push({
        kind: "people", ref: `birthday:${p.id}`, title: `${first(p)}'s birthday is today`,
        body: gift === "bought" ? "The gift is ready." : gift === "given" ? "Gift already given." : `Time to call ${String(p.name).split(" ")[0]}.`,
        url: `/?card=person:${p.id}`,
      });
    } else if (gift !== "bought" && gift !== "given") {
      out.push({
        kind: "people", ref: `birthday_soon:${p.id}`, title: `${first(p)}'s birthday is in 3 days`,
        body: gift === "idea" ? "You have a gift idea saved, not bought yet." : "No gift yet.",
        url: `/?card=person:${p.id}`,
      });
    }
  }
  for (const t of check(threads) as Row[]) {
    const p = byId.get(t.person_id as string)!;
    out.push({
      kind: "people", ref: `thread:${t.id}`, title: `Today: ${t.title}`, body: `${p.name}`,
      url: `/?card=person:${p.id}`,
    });
  }
  return out;
}

interface DueItem {
  ref: string;
  title: string;
  body: string;
  urgency: number;
}

/** Commitments and to-dos that need them today. With `all`, everything due today; otherwise only what is pressing.
 *  Commitments follow Today's rule: daily ones, ones with a calendar block today, or ones whose set days
 *  include today. Flexible weekly and monthly ones are never pushed. */
async function dueItems(today: string, tz: string, all: boolean, minutesLeftToday = 0): Promise<DueItem[]> {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const endOfDay = Date.now() + minutesLeftToday * 60_000;
  const [statuses, skipped, tasks, scheduled, blocks] = await Promise.all([
    db.from("commitment_status").select().eq("active", true).neq("kind", "routine"), // routines are never nudged
    db.from("occurrences").select("commitment_id").eq("occurred_on", today).eq("status", "skipped"),
    db.from("tasks").select().eq("status", "open").not("due_at", "is", null),
    db.from("commitments").select("id").not("schedule", "is", null),
    db.from("event_schedule").select("commitment_id, starts_at").not("commitment_id", "is", null)
      .gte("starts_at", new Date(Date.now() - 86_400_000).toISOString())
      .lte("starts_at", new Date(Date.now() + 86_400_000).toISOString()),
  ]);
  const skippedIds = new Set((check(skipped) as Row[]).map((o) => o.commitment_id));
  const onCalendar = new Set((check(scheduled) as Row[]).map((c) => c.id));
  const blockToday = new Set((check(blocks) as Row[])
    .filter((e) => localNow(tz, new Date(e.starts_at as string)).date === today).map((e) => e.commitment_id));
  const now = Date.now();
  const items: DueItem[] = [];

  for (const t of check(tasks) as Row[]) {
    if (t.snoozed_until && Date.parse(t.snoozed_until as string) > now) continue;
    const due = Date.parse(t.due_at as string);
    const soon = due - now < 2 * 3600_000 && due > now - 86_400_000;
    // For the brief: anything due before the end of today (or overdue). For nudges: only what's due soon.
    if (all ? due < endOfDay : soon) {
      items.push({ ref: `task:${t.id}`, title: t.title as string, body: "Due soon", urgency: 100 });
    }
  }

  for (const c of check(statuses) as Row[]) {
    if (c.done_today || skippedIds.has(c.id)) continue;
    if (c.snoozed_until && Date.parse(c.snoozed_until as string) > now) continue;
    const cadence = c.cadence as { per: string; days?: string[]; dates?: number[] };
    const target = Number(c.target);
    const done = Number(c.done_this_period);
    const remaining = target - done;
    const reminder = c.kind === "reminder";
    // A light reminder is due on its day whatever its count; the rest only while some are left to do.
    if (remaining <= 0 && !reminder) continue;
    const onItsDay = (cadence.days ?? []).includes(DAY_KEYS[weekday]) ||
      (cadence.dates ?? []).includes(Number(today.slice(8)));
    const forToday = cadence.per === "day" || (onCalendar.has(c.id) ? blockToday.has(c.id) : onItsDay);
    if (!forToday) continue;
    const body = reminder
      ? "Reminder for today"
      : cadence.per === "day"
      ? "Still open today"
      : `${done} of ${target} this ${cadence.per === "week" ? "week" : "month"}`;
    items.push({ ref: `commitment:${c.id}`, title: c.title as string, body, urgency: remaining * 10 - weekday });
  }
  return items.sort((a, b) => b.urgency - a.urgency);
}

// ---------------------------------------------------------------------------
// The tick
// ---------------------------------------------------------------------------

async function tick() {
  privacy = null;
  const profile = check(await db.from("profile").select().eq("id", 1).single()) as Row;
  const tz = profile.timezone as string;
  const now = localNow(tz);
  const nowMin = minutes(now.time);
  const wake = minutes(String(profile.wake_time));
  const checkin = minutes(String(profile.checkin_time));
  const results: Record<string, unknown> = { local: now };

  // Keep the next 4 weeks of commitment blocks on the calendar.
  const planned = check(await db.rpc("plan_commitment_events", { p_weeks: 4 })) as number;
  if (planned) results.planned_blocks = planned;

  // Address and transit time for new or changed events (no-op without a maps key).
  const looked = await lookupPending(5);
  if (looked) results.travel_lookups = looked;

  // Invited people get an update when an event moves or is cancelled (no-op without Gmail set up).
  const updates = await sendPendingUpdates();
  if (updates) results.invite_updates = updates;

  const subs = check(await db.from("push_subscriptions").select("id")) as Row[];
  if (subs.length === 0) return { ...results, skipped: "no devices" };

  const sentToday = check(
    await db.from("notifications").select("kind, ref_id, sent_at").eq("local_date", now.date).neq("kind", "test"),
  ) as Row[];
  const already = (kind: string, ref = "") => sentToday.some((n) => n.kind === kind && n.ref_id === ref);

  // Leave-by alerts come first and don't count toward the nudge cap.
  const leaves = await leaveAlerts(tz, now.date, already);
  if (Object.keys(leaves).length) results.leave = leaves;
  const starts = await startAlerts(tz, now.date, already);
  if (Object.keys(starts).length) results.starting = starts;

  // Morning brief, within an hour of wake-up.
  if (nowMin >= wake && nowMin < wake + 60 && !already("brief")) {
    results.brief = await send(await morningBrief(now.date, nowMin, tz), now.date);
    return results;
  }

  // Family: after the brief has gone out, until the check-in. Each once a day.
  if (nowMin >= wake + 10 && nowMin < checkin && (already("brief") || nowMin >= wake + 60)) {
    const family = (await familyPushes(now.date)).filter((p) => !already("people", p.ref));
    if (family.length) results.family = await Promise.all(family.map((p) => send(p, now.date)));
  }

  // Evening check-in reminder, once, only if they haven't checked in yet. No second push.
  if (nowMin >= checkin && nowMin < checkin + 60 && !already("checkin")) {
    const done = check(
      await db.from("journal").select("id").eq("kind", "checkin").eq("date", now.date).limit(1),
    ) as Row[];
    if (done.length === 0) {
      results.checkin = await send({
        kind: "checkin",
        ref: "",
        title: "2-minute check-in",
        body: "Talk about your day. I'll sort it.",
        // Opens Momo OS, which hands off to the Claude app (a push can't open another app directly).
        url: "/?open=claude",
      }, now.date);
    }
    return results;
  }

  // Nudges: between 90 min after wake-up and an hour before check-in, one per
  // item, no daily limit (nudge_cap 0 turns them off). Half an hour apart so
  // several due things don't arrive as a burst.
  const nudges = sentToday.filter((n) => n.kind === "nudge");
  const on = Number(profile.nudge_cap) > 0;
  const lastNudge = nudges.reduce((t, n) => Math.max(t, Date.parse(n.sent_at as string)), 0);
  if (on && nowMin >= wake + 90 && nowMin < checkin - 60 && Date.now() - lastNudge > 30 * 60_000) {
    const daily = nowMin >= 16 * 60; // daily habits only get nudged late afternoon
    const candidates = (await dueItems(now.date, tz, false)).filter((i) =>
      !already("nudge", i.ref) && (daily || i.body !== "Still open today")
    );
    const pick = candidates[0];
    if (pick) {
      results.nudge = await send({
        kind: "nudge",
        ref: pick.ref,
        title: pick.title,
        body: pick.body,
        url: `/?card=${pick.ref}`,
      }, now.date);
    }
  }
  return results;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  if (secretMatches(req.headers.get("x-cron-secret"), Deno.env.get("CRON_SECRET"))) {
    try {
      return json(await tick());
    } catch (err) {
      console.error(err);
      return json({ error: (err as Error).message }, 500);
    }
  }

  privacy = null;
  const token = bearer(req);
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
  if (!data.user) return json({ error: "Not found" }, 404);

  const profile = check(await db.from("profile").select("timezone, wake_time").eq("id", 1).single()) as Row;
  const now = localNow(profile.timezone as string);
  const result = await send({
    kind: "test",
    ref: crypto.randomUUID(),
    title: "Momo OS",
    body: `Notifications work. Your brief comes at ${String(profile.wake_time).slice(0, 5)}.`,
    url: "/",
  }, now.date);
  return json(result);
});
