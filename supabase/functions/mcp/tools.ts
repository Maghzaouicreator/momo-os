// The Momo OS tool set. Every session type (check-in, Sunday review, networking)
// uses the same tools; every write goes through insertRow/updateRow so it lands
// in events_log for the receipt and undo.

import { check, clean, cleanAll, db, deleteRow, getRow, insertRow, type Row, updateRow } from "../_shared/db.ts";
import { embed } from "../_shared/embed.ts";
import { lookupTravel } from "../_shared/travel.ts";
import { addDays, localDate, localNow, mondayOf } from "../_shared/time.ts";
import { levelOf } from "../_shared/ladder.ts";
// @ts-types="../_shared/skill_map.d.mts"
import { cleanSkillMap, LIMITS } from "../_shared/skill_map.mjs";
import { hhmm, placementPlan } from "../_shared/placement.ts";
import { personText, resolvePerson } from "./people.ts";
import { newsTools } from "./news.ts";
// LinkedIn posts (piece 1): see posts.ts.
import { isPostScope, postContext, postGuard } from "./posts.ts";
// @ts-types="../_shared/inbox_core.d.mts"
import { cleanQuestion, noteLabel, splitInbox } from "../_shared/inbox_core.mjs";
// @ts-types="../_shared/coach_core.d.mts"
import { appUse, cleanLearning, cleanInsight, coachWindow, commitmentPatterns, insightDate, insightHistory } from "../_shared/coach_core.mjs";

type Args = Record<string, unknown>;

export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
  handler: (args: Args) => Promise<unknown>;
}

// ---------------------------------------------------------------------------
// Schema and argument helpers
// ---------------------------------------------------------------------------

const uuid = { type: "string", format: "uuid" };
const isoDate = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "YYYY-MM-DD" };
const isoDateTime = { type: "string", format: "date-time", description: "ISO 8601 with offset" };
const strings = { type: "array", items: { type: "string" } };

function obj(properties: Record<string, unknown>, required: string[] = []) {
  return { type: "object", properties, required, additionalProperties: false };
}

function need<T = string>(args: Args, key: string): T {
  const v = args[key];
  if (v === undefined || v === null || v === "") throw new Error(`Missing required field: ${key}`);
  return v as T;
}

// Copies only the keys that were actually passed, so updates never blank a field by accident.
function pick(args: Args, keys: string[]): Row {
  const out: Row = {};
  for (const k of keys) if (args[k] !== undefined) out[k] = args[k];
  return out;
}

async function timezone(): Promise<string> {
  const p = check(await db.from("profile").select("timezone").eq("id", 1).single());
  return (p as Row).timezone as string;
}

async function today(): Promise<string> {
  return localDate(await timezone());
}

/** "Tue Oct 27, 9:30 AM" in their timezone. */
function localDateTime(tz: string, iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(iso)).replace(/\u202f/g, " ");
}

// Stuck detector: untouched for more than this many days → raised once at the Sunday review.
const STALE_DAYS = 7;
const DAY_MS = 86_400_000;

/** Open to-dos with no progress, and commitments not done, for more than STALE_DAYS (a slower commitment,
 *  like once a month, only after its own usual gap). "Keep" at the review restarts the clock. */
function staleItems(tasks: Row[], statuses: Row[], commitments: Row[]): Row[] {
  const now = Date.now();
  const since = (...isos: unknown[]) => Math.max(...isos.filter(Boolean).map((i) => Date.parse(String(i))));
  const days = (t: number) => Math.floor((now - t) / DAY_MS);
  const out: Row[] = [];

  for (const t of tasks) {
    if (t.snoozed_until && Date.parse(t.snoozed_until as string) > now) continue;
    const last = since(t.last_progress_at ?? t.created_at);
    const clock = since(last, t.stale_reviewed_at);
    if (now - clock > STALE_DAYS * DAY_MS) {
      out.push({
        kind: "task", id: t.id, title: t.title, untouched_days: days(last),
        due_at: t.due_at ?? null, snooze_count: t.snooze_count, notes: t.notes ?? null,
      });
    }
  }

  const extra = new Map(commitments.map((c) => [c.id, c]));
  for (const c of statuses) {
    if (c.kind === "routine" || c.kind === "reminder") continue; // light reminders are never reviewed
    const e = extra.get(c.id);
    const cadence = c.cadence as { per: string; times?: number; every?: number };
    const periodDays = (cadence.per === "day" ? 1 : cadence.per === "week" ? 7 : 30) * (cadence.every ?? 1);
    const gap = Math.max(STALE_DAYS, Math.round(periodDays / (cadence.times ?? 1)));
    const last = since(c.last_done_on ? `${c.last_done_on}T12:00:00Z` : e?.created_at);
    const clock = since(last, e?.stale_reviewed_at);
    if (now - clock > gap * DAY_MS) {
      out.push({
        kind: "commitment", id: c.id, title: c.title, untouched_days: days(last),
        last_done_on: c.last_done_on ?? null, last_skip_reason: c.last_skip_reason ?? null,
      });
    }
  }
  return out.sort((a, b) => Number(b.untouched_days) - Number(a.untouched_days));
}

/** Each commitment with its calendar pattern, when it has one. */
function withSchedules(list: Row[], schedules: Row[]): Row[] {
  const byId = new Map(schedules.map((s) => [s.id, s.schedule]));
  return list.map((c) => (byId.get(c.id) ? { ...c, schedule: byId.get(c.id) } : c));
}

/** Adds the computed leave-by to an event write, so Claude can tell them when to leave. */
async function withLeave(result: { record: Row; event_id: string; summary: string }) {
  const s = check(
    await db.from("event_schedule").select("place_name, travel_minutes, travel_estimated, travel_source, address, leave_at")
      .eq("id", result.record.id).maybeSingle(),
  ) as Row | null;
  if (!s) return result;
  const tz = await timezone();
  return {
    ...result,
    place: s.place_name,
    travel_minutes: s.travel_minutes,
    travel_estimated: s.travel_estimated,
    travel_source: s.travel_source, // manual | place | transit | default
    address: s.address,
    leave_by: s.leave_at ? localDateTime(tz, s.leave_at as string) : null,
  };
}

/** 1 → "1st", 22 → "22nd", 13 → "13th". */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

function describeCadence(c: Row | undefined): string {
  if (!c) return "";
  // A reminder's day: "every Monday and Thursday", "on the 1st of each month".
  const dates = (c.dates as number[] | undefined) ?? [];
  if (dates.length) return `on the ${dates.map(ordinal).join(" and ")} of each month`;
  const times = Number(c.times ?? 1);
  const every = Number(c.every ?? 1);
  const per = String(c.per);
  if (per === "day") return times === 1 ? "daily" : `${times}× a day`;
  if (every > 1) return times === 1 ? `every ${every} ${per}s` : `${times}× every ${every} ${per}s`;
  if (times === 1) return per === "week" ? "weekly" : "monthly";
  return `${times}× a ${per}`;
}

const SKIP_REASONS = ["tired", "busy", "sick", "forgot", "dont_want", "other"];
// Without Premium they reach new people through the note on a connection request, capped at 200 characters.
const LINKEDIN_SCOPES = ["coffee_chat", "follow_up", "linkedin_outreach"];
const NOTE_MAX = 200;

// Learning picks: never more than this many waiting. Short courses (1 to 4 hours) are the
// weekly course deck in Growth and have their own, larger limit.
const MAX_PICKS = 3;
const MAX_DECK = 6;
const isDeckCourse = (hours: unknown) => typeof hours === "number" && hours >= 1 && hours <= 4;
// something to watch or read in one sitting (est_hours under 1) is a card in Growth's Suggested row.
const MAX_WATCH = 8;
const WATCH_FRESH_DAYS = 90;
const isWatchItem = (hours: unknown) => typeof hours === "number" && hours > 0 && hours < 1;

const STAGES = ["found", "drafted", "sent", "replied", "chat_booked", "followed_up"];
const cadenceSchema = obj({
  per: { type: "string", enum: ["day", "week", "month"] },
  times: { type: "integer", minimum: 1, description: "How many times per period. Default 1." },
  every: { type: "integer", minimum: 1, description: "Period length, e.g. 2 for every 2 weeks. Default 1." },
  days: { ...strings, description: "Preferred days, e.g. [\"tue\",\"thu\",\"sat\"]" },
  dates: {
    type: "array", items: { type: "integer", minimum: 1, maximum: 31 },
    description: "Days of the month, for a monthly reminder: [1] = the 1st",
  },
}, ["per"]);


// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

const CIRCLES = ["family", "friend", "work", "network"];
// What a person is found by: a change to any of these re-embeds them.
const TEXT_FIELDS = ["name", "relationship", "role", "company", "country", "met_at", "why_relevant", "summary", "tags"];
// Filled from a duplicate when the person kept has nothing there.
const MERGE_FILL = [
  "role", "company", "relationship", "birthday", "met_on", "met_at", "country", "email", "phone", "profile_url",
  "linkedin_connection_id", "goal_id", "why_relevant", "rhythm_days", "last_contact_at",
];

function unique<T>(list: T[]): T[] {
  return [...new Set(list)];
}

/** Their LinkedIn connection with this profile link, if they have one. */
async function linkedinFor(profileUrl: string): Promise<string | null> {
  const slug = profileUrl.toLowerCase().replace(/\/+$/, "").split("/in/")[1];
  if (!slug) return null;
  const rows = check(
    await db.from("linkedin_connections").select("id, profile_url").ilike("profile_url", `%/in/${slug}%`).limit(5),
  ) as Row[];
  const hit = rows.find((r) => String(r.profile_url).toLowerCase().replace(/\/+$/, "").endsWith(`/in/${slug}`));
  return (hit?.id as string) ?? null;
}

async function namesOf(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = check(await db.from("people").select("id, name").in("id", unique(ids))) as Row[];
  return new Map(rows.map((r) => [r.id as string, r.name as string]));
}

async function logInteraction(args: Args) {
  const ids = unique(need<string[]>(args, "person_ids"));
  const text = String(need(args, "text")).trim();
  const names = await namesOf(ids);
  const missing = ids.filter((i) => !names.has(i));
  if (missing.length) throw new Error(`No person with id ${missing.join(", ")}`);
  const who = ids.map((i) => names.get(i)).join(", ");
  const short = text.length > 60 ? text.slice(0, 57) + "..." : text;
  return insertRow("interactions", {
    person_ids: ids,
    text,
    occurred_on: (args.occurred_on as string) ?? (await today()),
    source: (args.source as string) ?? "claude",
    ...pick(args, ["place", "event_id"]),
    embedding: await embed(`${who}: ${text}`),
  }, `Logged: ${who} · ${short}`);
}

/** Everything about one person, for get_person and after a merge. */
async function dossier(id: string): Promise<Row> {
  const tz = await timezone();
  const now = new Date().toISOString();
  const [person, status, threads, interactions, gifts, upcoming, past, drafts] = await Promise.all([
    db.from("people").select().eq("id", id).maybeSingle(),
    db.from("people_status").select("rhythm_days, last_contact_on, due_on, overdue_days, next_birthday, birthday_in_days")
      .eq("id", id).maybeSingle(),
    db.from("threads").select("id, title, due_on, status, done_at, created_at").eq("person_id", id)
      .order("status").order("due_on", { nullsFirst: false }).limit(20),
    db.from("interactions").select("id, occurred_on, text, place, source, person_ids").contains("person_ids", [id])
      .order("occurred_on", { ascending: false }).limit(10),
    db.from("gifts").select("id, title, notes, status, bought_at, given_at").eq("person_id", id).order("created_at"),
    db.from("events").select("id, title, starts_at, location").contains("person_ids", [id]).eq("status", "confirmed")
      .gte("starts_at", now).order("starts_at").limit(5),
    db.from("events").select("id, title, starts_at").contains("person_ids", [id]).eq("status", "confirmed")
      .lt("starts_at", now).order("starts_at", { ascending: false }).limit(3),
    db.from("drafts").select("id, scope, body, status, created_at, sent_at").eq("person_id", id)
      .order("created_at", { ascending: false }).limit(5),
  ]);
  const p = check(person) as Row | null;
  if (!p) throw new Error(`No person with id ${id}`);
  const rows = check(interactions) as Row[];
  const others = await namesOf(rows.flatMap((r) => r.person_ids as string[]).filter((i) => i !== id));
  const linkedin = p.linkedin_connection_id
    ? check(await db.from("linkedin_connections").select("company, position, profile_url, connected_on")
      .eq("id", p.linkedin_connection_id).maybeSingle())
    : null;
  const when = (e: Row) => ({ ...e, starts_local: localDateTime(tz, e.starts_at as string) });
  const { notes: _notes, aliases, ...rest } = clean(p);
  return {
    ...rest,
    aliases,
    keep_in_touch: check(status),
    open_threads: (check(threads) as Row[]).filter((t) => t.status === "open"),
    closed_threads: (check(threads) as Row[]).filter((t) => t.status === "done").slice(0, 5),
    recent_interactions: rows.map(({ person_ids, ...r }) => ({
      ...r,
      with_others: (person_ids as string[]).filter((i) => i !== id).map((i) => others.get(i)).filter(Boolean),
    })),
    gifts: check(gifts),
    upcoming_events: (check(upcoming) as Row[]).map(when),
    past_events: (check(past) as Row[]).map(when),
    drafts: check(drafts),
    linkedin,
  };
}

/**
 * Rows the app edited have no embedding yet, so search fills some in first. Only a few at a time:
 * each one costs processor time, and a request that runs out of it is cut off. Keyword search
 * finds the rest until their turn comes.
 */
const EMBED_BATCH = 4;
const EMBED_BUDGET_MS = 800;

async function embedMissing() {
  const [people, interactions] = await Promise.all([
    db.from("people").select().is("embedding", null).order("updated_at", { ascending: false }).limit(EMBED_BATCH),
    db.from("interactions").select("id, text, person_ids").is("embedding", null).order("occurred_on", { ascending: false }).limit(EMBED_BATCH),
  ]);
  const started = Date.now();
  const rows = check(interactions) as Row[];
  const names = await namesOf(rows.flatMap((r) => r.person_ids as string[]));
  const waiting = [
    ...rows.map((r) => ({
      table: "interactions", id: r.id,
      text: `${(r.person_ids as string[]).map((i) => names.get(i)).filter(Boolean).join(", ")}: ${r.text}`,
    })),
    ...(check(people) as Row[]).map((p) => ({ table: "people", id: p.id, text: personText(p) })),
  ];
  for (const { table, id, text } of waiting) {
    if (Date.now() - started > EMBED_BUDGET_MS) return;
    check(await db.from(table).update({ embedding: await embed(text) }).eq("id", id));
  }
}

/** What get_context surfaces about people: the same things the Today card shows, a little wider. */
async function peopleDue(today: string): Promise<Row> {
  const soon = addDays(today, 7);
  const [birthdays, threads, overdue, meetings, gifts] = await Promise.all([
    db.from("people_status").select("id, name, circle, relationship, next_birthday, birthday_in_days")
      .lte("birthday_in_days", 14).order("birthday_in_days"),
    db.from("threads").select("id, person_id, title, due_on").eq("status", "open").lte("due_on", soon).order("due_on"),
    db.from("people_status").select("id, name, circle, closeness, last_contact_on, rhythm_days, overdue_days, last_nudged_on")
      // no keep-in-touch reminders for family; they are with them.
      .gt("overdue_days", 0).neq("circle", "family").order("overdue_days", { ascending: false }).limit(8),
    db.from("events").select("id, title, starts_at, person_ids").eq("status", "confirmed").neq("person_ids", "{}")
      .gte("starts_at", new Date(Date.now() - 6 * 3600_000).toISOString())
      .lte("starts_at", new Date(Date.now() + 8 * 86_400_000).toISOString()).order("starts_at"),
    db.from("gifts").select("person_id, status").neq("status", "given"),
  ]);
  const t = check(threads) as Row[];
  const m = check(meetings) as Row[];
  const names = await namesOf([...t.map((r) => r.person_id as string), ...m.flatMap((e) => e.person_ids as string[])]);
  const giftStatus = new Map<string, string>();
  for (const g of check(gifts) as Row[]) {
    if (g.person_id && giftStatus.get(g.person_id as string) !== "bought") giftStatus.set(g.person_id as string, g.status as string);
  }
  const tz = await timezone();
  return {
    birthdays: (check(birthdays) as Row[]).map((b) => ({ ...b, gift: giftStatus.get(b.id as string) ?? "none" })),
    threads_due: t.map((r) => ({ ...r, person: names.get(r.person_id as string), overdue: (r.due_on as string) < today })),
    reach_out: check(overdue),
    meetings: m.map((e) => ({
      id: e.id, title: e.title, starts_local: localDateTime(tz, e.starts_at as string),
      people: (e.person_ids as string[]).map((i) => ({ id: i, name: names.get(i) })),
    })),
  };
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

export const tools: Tool[] = [
  {
    name: "get_context",
    description:
      "Call FIRST in every session. Loads the profile (goals, life rules, preferences), where each active commitment " +
      "stands this period, open tasks, active goals with skill gaps ranked, learning resources in progress, people " +
      "who need a next step, people_due (birthdays, threads due, who to reach out to, meetings), pending drafts, unprocessed_inbox (Shortcut notes to sort now, in ANY session, with the intake rules), open_note_questions (notes parked with a question: ask them at the check-in), the latest brief and weekly summary, and the " +
      "last few journal entries. Returns session_started_at: pass it to get_receipt at the end.",
    inputSchema: obj({}),
    annotations: { readOnlyHint: true },
    handler: async () => {
      const profile = check(await db.from("profile").select().eq("id", 1).single()) as Row;
      const tz = profile.timezone as string;
      const now = localNow(tz);
      const [commitments, tasks, goals, skills, resources, people, drafts, inbox, briefs, summary, journal, events, places,
        schedules] = await Promise.all([
          db.from("commitment_status").select().eq("active", true).order("title"),
          db.from("tasks").select().eq("status", "open").order("due_at", { nullsFirst: false }).order("priority"),
          db.from("goals").select().eq("status", "active"),
          db.from("skills").select("id, goal_id, name, area, roadmap_id, current_level, target_level, last_assessed_at")
            .eq("archived", false),
          db.from("resources").select().in("status", ["suggested", "committed", "active"]),
          db.from("people").select("id, name, role, company, stage, why_relevant, tags, last_contact_at, goal_id")
            .eq("circle", "network").not("stage", "eq", "followed_up").order("updated_at", { ascending: false }).limit(25),
          db.from("drafts").select("id, scope, person_id, body, why, created_at").eq("status", "pending"),
          db.from("inbox").select("id, text, source, question, created_at").is("processed_at", null).order("created_at"),
          db.from("briefs").select().gte("date", addDays(now.date, -1)).order("date", { ascending: false }).limit(2),
          db.from("weekly_summaries").select("week, summary, wins, misses").order("week", { ascending: false })
            .limit(1),
          db.from("journal").select("date, kind, text, mood, energy, tags").order("date", { ascending: false })
            .order("created_at", { ascending: false }).limit(3),
          db.from("event_schedule").select().gte("starts_at", new Date(Date.now() - 6 * 3600_000).toISOString())
            .lte("starts_at", new Date(Date.now() + 8 * 86_400_000).toISOString()).order("starts_at"),
          db.from("places").select("id, name, address, travel_minutes").order("name"),
          db.from("commitments").select("id, schedule, created_at, stale_reviewed_at").eq("active", true),
        ]);
      const networking = check(await db.rpc("networking_week"));
      const [circle, gifts, due] = await Promise.all([
        db.from("people").select("id, name, relationship, closeness, birthday, goal_id").in("circle", ["family", "friend"])
          .order("name"),
        db.from("gifts").select("id, person_id, title, status").neq("status", "given").order("created_at"),
        peopleDue(now.date),
      ]);

      const notes = splitInbox(check(inbox) as Row[]);
      const activeGoalIds = new Set((check(goals) as Row[]).map((g) => g.id));
      const mapped = (check(skills) as Row[]).filter((s) => activeGoalIds.has(s.goal_id));
      // Rated skills, biggest gap first. Unrated roadmap topics are listed by name only.
      const gaps = mapped.filter((s) => s.current_level !== null)
        .map((s) => ({ ...s, gap: Number(s.target_level) - Number(s.current_level) }))
        .sort((a, b) => b.gap - a.gap);
      const unrated = mapped.filter((s) => s.current_level === null).map((s) => `${s.name} (${s.area ?? "no area"})`);

      return {
        session_started_at: new Date().toISOString(),
        now,
        profile: clean(profile),
        // Learned overnight from how they use the app, newest first. Follow each one without announcing it.
        learned: check(await db.from("learnings").select("id, noticed, change").is("dropped_at", null)
          .order("learned_on", { ascending: false }).limit(12)),
        commitments: withSchedules((check(commitments) as Row[]).filter((c) => c.kind !== "routine"), check(schedules) as Row[]),
        // Fixed parts of their week (work): on the calendar, never tracked, nudged or reviewed.
        routines: withSchedules((check(commitments) as Row[]).filter((c) => c.kind === "routine"), check(schedules) as Row[])
          .map((c) => ({ id: c.id, title: c.title, schedule: c.schedule ?? null })),
        open_tasks: check(tasks),
        // Untouched for 7+ days: raise each once at the Sunday review (review_stale_item), not every day.
        stale_items: staleItems(check(tasks) as Row[], check(commitments) as Row[], check(schedules) as Row[]),
        goals: check(goals),
        skill_gaps: gaps,
        unrated_skills: unrated,
        learning_now: (check(resources) as Row[]).filter((r) => r.status !== "suggested"),
        learning_picks_waiting: (check(resources) as Row[])
          .filter((r) => r.status === "suggested" && !isWatchItem(Number(r.est_hours)))
          .map((r) => ({ id: r.id, title: r.title, skill_id: r.skill_id, est_hours: r.est_hours })),
        // Growth's Suggested row (talks, articles, papers). Waiting = still fresh and not cleared.
        // not_for_me = what they passed on lately: suggest nothing like it. seen = what they opened.
        suggested_watching: await (async () => {
          const since = addDays(now.date, -WATCH_FRESH_DAYS);
          const cleared = check(await db.from("resources").select("title, provider, url, why, status, updated_at")
            .in("status", ["done", "rejected"]).gt("est_hours", 0).lt("est_hours", 1)
            .gte("updated_at", since).order("updated_at", { ascending: false }).limit(40)) as Row[];
          const brief = (r: Row) => ({ title: r.title, provider: r.provider, url: r.url, why: String(r.why ?? "").split("\n")[0] });
          return {
            waiting: (check(resources) as Row[])
              .filter((r) => r.status === "suggested" && isWatchItem(Number(r.est_hours)) && (!r.start_date || r.start_date >= since))
              .map((r) => ({ id: r.id, title: r.title, provider: r.provider, url: r.url, published: r.start_date })),
            not_for_me: cleared.filter((r) => r.status === "rejected").map(brief),
            seen: cleared.filter((r) => r.status === "done").map(brief),
          };
        })(),
        people: check(people),
        // The People tab: family and friends, and the gift ideas not given yet (person_id null = Other).
        family_and_friends: check(circle),
        gift_ideas: check(gifts),
        // Birthdays in the next 14 days (with gift status), threads due within a week, inner and close people
        // past their keep-in-touch rhythm, and upcoming events with people. Anyone else: get_person.
        people_due: due,
        // Messages only; LinkedIn posts are in linkedin_posts below.
        pending_drafts: (check(drafts) as Row[]).filter((d) => !isPostScope(d.scope)),
        // where the month's LinkedIn post stands, ideas waiting, "Not this one" to learn from.
        linkedin_posts: await postContext(tz, now.date),
        // Sort these now, whatever the session. Unclear ones: process_inbox with ask, never a guess.
        unprocessed_inbox: notes.to_sort.map(({ question: _q, ...n }: Row) => n),
        // Parked notes: ask each at the check-in (one short line), then sort with the answer.
        open_note_questions: notes.open_questions,
        recent_briefs: check(briefs),
        last_weekly_summary: (check(summary) as Row[])[0] ?? null,
        recent_journal: check(journal),
        // Next 8 days of their Momo OS calendar, with leave-by times (arrive early) where there's a place.
        calendar: (check(events) as Row[]).map((e) => ({
          ...e,
          starts_local: localDateTime(tz, e.starts_at as string),
          leave_local: e.leave_at ? localDateTime(tz, e.leave_at as string) : null,
        })),
        places: check(places),
        // This week's networking: target drafts (default 7, or what they asked for this week), focus, progress.
        networking,
        arrive_early_minutes: profile.arrive_early_minutes,
      };
    },
  },

  {
    name: "search_memory",
    description:
      "Search past check-ins, journal entries, quick-capture notes, weekly summaries, people (who they are) and " +
      "interactions (what happened with them) by meaning and keyword. Use whenever a topic might have history (a " +
      "person, a project, a feeling, a recurring problem) before answering or creating anything, and for questions " +
      "about their people: \"who do I know in fintech?\", \"who mentioned moving to Denver?\". Optional date range.",
    inputSchema: obj({
      query: { type: "string", description: "What to look for, in plain words" },
      start_date: isoDate,
      end_date: isoDate,
      limit: { type: "integer", minimum: 1, maximum: 25, default: 8 },
    }, ["query"]),
    annotations: { readOnlyHint: true },
    handler: async (args) => {
      const query = need(args, "query");
      await embedMissing();
      const results = check(
        await db.rpc("search_memory", {
          query_text: query,
          query_embedding: await embed(query),
          start_date: args.start_date ?? null,
          end_date: args.end_date ?? null,
          match_count: args.limit ?? 8,
        }),
      );
      return { query, results };
    },
  },

  {
    name: "add_journal_entry",
    description:
      "Save the check-in (or a reflection) as a journal entry, cleaned up but in their words, with mood and energy " +
      "(1-5) and short tags. One entry per check-in. It is embedded for later search.",
    inputSchema: obj({
      text: { type: "string" },
      date: { ...isoDate, description: "Day the entry is about. Defaults to today." },
      kind: { type: "string", enum: ["checkin", "reflection", "note"], default: "checkin" },
      mood: { type: "integer", minimum: 1, maximum: 5 },
      energy: { type: "integer", minimum: 1, maximum: 5 },
      tags: strings,
    }, ["text"]),
    handler: async (args) => {
      const text = need(args, "text");
      const date = (args.date as string) ?? (await today());
      const kind = (args.kind as string) ?? "checkin";
      return insertRow("journal", {
        text,
        date,
        kind,
        ...pick(args, ["mood", "energy", "tags"]),
        embedding: await embed(text),
      }, `Saved ${kind === "checkin" ? "check-in" : kind} for ${date}`);
    },
  },

  {
    name: "process_inbox",
    description:
      "Without ids: lists waiting notes (to_sort) and notes parked with an open question (open_questions). " +
      "Sort waiting notes in EVERY session, not only the check-in. mark_processed: notes you routed (task, " +
      "commitment, journal, person or nothing). ask: notes you can't sort with confidence, each with one short " +
      "question for the next check-in; never guess. Both are logged for the receipt and undo.",
    inputSchema: obj({
      mark_processed: { type: "array", items: uuid },
      ask: {
        type: "array",
        items: obj({ id: uuid, question: { type: "string", description: "One short question, in their words" } }, [
          "id",
          "question",
        ]),
      },
    }),
    handler: async (args) => {
      const ids = (args.mark_processed as string[] | undefined) ?? [];
      const asks = (args.ask as { id: string; question: string }[] | undefined) ?? [];
      const marked = [];
      for (const id of ids) {
        const row = await getRow("inbox", id);
        marked.push(
          await updateRow("inbox", id, { processed_at: new Date().toISOString() }, `Sorted note: "${noteLabel(row.text)}"`),
        );
      }
      const asked = [];
      for (const a of asks) {
        const row = await getRow("inbox", a.id);
        if (row.processed_at) throw new Error(`Note ${a.id} is already sorted`);
        const question = cleanQuestion(a.question);
        asked.push(
          await updateRow("inbox", a.id, { question }, `Open question on note "${noteLabel(row.text)}": ${question}`),
        );
      }
      const remaining = splitInbox(check(
        await db.from("inbox").select("id, text, source, question, created_at").is("processed_at", null)
          .order("created_at"),
      ) as Row[]);
      return {
        marked: marked.map((m) => m.event_id),
        asked: asked.map((m) => m.event_id),
        to_sort: remaining.to_sort.map(({ question: _q, ...n }: Row) => n),
        open_questions: remaining.open_questions,
      };
    },
  },

  {
    name: "upsert_commitment",
    description:
      "Create a commitment (\"from now on…\", \"I'm committing to…\") or change one (pass id). Always check " +
      "get_context's commitments first and update a match rather than creating a duplicate. To pause, set " +
      "active=false. schedule puts it on their calendar: weekly patterns of days, start time and length " +
      "(\"gym Mon/Thu/Fri at noon for an hour\"); Momo OS keeps the next 4 weeks of blocks and sends a reminder " +
      "15 min before. A new schedule replaces future blocks they haven't moved; schedule=[] takes it off the calendar. " +
      "kind=routine is for fixed parts of their week they show up to no matter what (work): blocks and leave-by " +
      "alerts only, never a card, nudge, count or review question. kind=reminder is a light reminder for small " +
      "recurring things (\"remind me to do my nails on Fridays\", \"clean my room on the 1st\"): cadence.days or " +
      "cadence.dates sets its day; on that day it shows with Done and Skip only, no counts or stats.",
    inputSchema: obj({
      id: uuid,
      title: { type: "string", description: "Short, in their words: \"Read 20 min before bed\"" },
      cadence: cadenceSchema,
      preferred_time: { type: "string" },
      nudge_rule: { type: "object", description: "e.g. {\"if_none_by\":\"thu\",\"at\":\"18:00\"}" },
      kind: { type: "string", enum: ["habit", "learning", "routine", "reminder"] },
      private: { type: "boolean", description: "Discreet mode: shows as their neutral label on the lock screen and in lists" },
      goal_id: uuid,
      resource_id: uuid,
      active: { type: "boolean" },
      schedule: {
        type: "array",
        items: obj({
          days: { ...strings, description: "mon … sun" },
          time: { type: "string", pattern: "^\\d{2}:\\d{2}$", description: "Start, 24h, their time" },
          minutes: { type: "integer", minimum: 5, maximum: 720 },
          every: { type: "integer", minimum: 1, maximum: 8, description: "Every N weeks (2 = every other week)" },
          anchor: { ...isoDate, description: "First week to count from (for every > 1)" },
          location: { type: "string" },
        }, ["days", "time"]),
      },
    }),
    handler: async (args) => {
      const fields = pick(args, ["title", "cadence", "preferred_time", "nudge_rule", "kind", "goal_id", "resource_id", "private"]);
      if (args.schedule !== undefined) {
        fields.schedule = (args.schedule as Row[]).length ? args.schedule : null;
      }
      if (args.active !== undefined) {
        fields.active = args.active;
        fields.paused_at = args.active ? null : new Date().toISOString();
      }
      // Put its blocks on the calendar now rather than at the next tick, so a block
      // starting soon still gets its leave-by and starting-soon alerts.
      const plan = async <T>(result: T) => {
        if (args.schedule !== undefined || args.active !== undefined) {
          check(await db.rpc("plan_commitment_events", { p_weeks: 4 }));
        }
        return result;
      };
      if (args.id) {
        const current = await getRow("commitments", args.id as string);
        const title = (fields.title ?? current.title) as string;
        const what = args.active === false ? "Paused" : args.active === true && !current.active ? "Resumed" : "Updated";
        return plan(await updateRow("commitments", args.id as string, fields, `${what} commitment: ${title}`));
      }
      const title = need(args, "title");
      need(args, "cadence");
      return plan(await insertRow("commitments", fields,
        `New commitment: ${title}, ${describeCadence(fields.cadence as Row)}`));
    },
  },

  {
    name: "log_occurrence",
    description:
      "Record what happened with a commitment: done (optionally with progress such as minutes or %), skipped with " +
      "a reason, or snoozed until a time. Skips always need a reason: tired, busy, sick, forgot, dont_want, other.",
    inputSchema: obj({
      commitment_id: uuid,
      status: { type: "string", enum: ["done", "skipped", "snoozed"] },
      skip_reason: { type: "string", enum: SKIP_REASONS },
      snoozed_until: isoDateTime,
      progress: { type: "number" },
      note: { type: "string" },
      occurred_on: { ...isoDate, description: "Defaults to today" },
    }, ["commitment_id", "status"]),
    handler: async (args) => {
      const commitmentId = need(args, "commitment_id");
      const status = need(args, "status");
      if (status === "skipped" && !args.skip_reason) throw new Error("A skip needs a skip_reason");
      if (status === "snoozed" && !args.snoozed_until) throw new Error("A snooze needs snoozed_until");
      const commitment = await getRow("commitments", commitmentId);
      const title = commitment.title as string;
      const summary = status === "done"
        ? `Done: ${title}${args.progress !== undefined ? ` (${args.progress})` : ""}`
        : status === "skipped"
        ? `Skipped ${title} · ${String(args.skip_reason).replace("dont_want", "didn't want to")}`
        : `Snoozed ${title}`;
      return insertRow("occurrences", {
        commitment_id: commitmentId,
        status,
        occurred_on: (args.occurred_on as string) ?? (await today()),
        ...pick(args, ["skip_reason", "snoozed_until", "progress", "note"]),
      }, summary);
    },
  },

  {
    name: "upsert_task",
    description:
      "Create a one-off to-do or change one (pass id): mark done, drop, reschedule, snooze, or record that they " +
      "made progress on it. Check open_tasks first to avoid duplicates.",
    inputSchema: obj({
      id: uuid,
      title: { type: "string" },
      notes: { type: "string" },
      due_at: isoDateTime,
      priority: { type: "integer", minimum: 1, maximum: 3, description: "1 high, 2 normal, 3 low" },
      status: { type: "string", enum: ["open", "done", "skipped", "dropped"] },
      goal_id: uuid,
      snoozed_until: isoDateTime,
      made_progress: { type: "boolean", description: "They moved it forward today (resets the stuck clock)" },
      private: { type: "boolean", description: "Discreet mode: shows as their neutral label on the lock screen and in lists" },
      hard_deadline: { type: "boolean", description: "A real date (passport, a bill): the app warns 2 days before it" },
      blocked_on: { type: "string", description: "Who or what it waits on; the stuck ladder pauses until blocked_until" },
      blocked_until: { type: "string", format: "date", description: "When to ask about it again" },
    }),
    handler: async (args) => {
      const fields = pick(args, ["title", "notes", "due_at", "priority", "status", "goal_id", "snoozed_until", "private", "hard_deadline", "blocked_on", "blocked_until"]);
      const now = new Date().toISOString();
      if (args.made_progress) fields.last_progress_at = now;
      if (args.status === "done") fields.completed_at = now;
      if (args.id) {
        const current = await getRow("tasks", args.id as string);
        if (args.snoozed_until) fields.snooze_count = Number(current.snooze_count) + 1;
        const title = (fields.title ?? current.title) as string;
        const summary = args.status === "done"
          ? `Done: ${title}`
          : args.status === "dropped"
          ? `Dropped to-do: ${title}`
          : args.snoozed_until
          ? `Snoozed to-do: ${title}`
          : `Updated to-do: ${title}`;
        return updateRow("tasks", args.id as string, fields, summary);
      }
      const title = need(args, "title");
      return insertRow("tasks", { last_progress_at: now, ...fields }, `New to-do: ${title}`);
    },
  },

  {
    name: "review_stale_item",
    description:
      "Apply their answer about an item from get_context's stale_items (Sunday review): keep (ask again only after " +
      "7 more untouched days), pause (a to-do waits until `until`, default 2 weeks; a commitment is paused), drop " +
      "(a to-do is dropped; a commitment is paused, resumable), or reschedule (a to-do gets due date `until`). " +
      "Add `note` with their reason in their words. Each answer shows on the receipt.",
    inputSchema: obj({
      kind: { type: "string", enum: ["task", "commitment"] },
      id: uuid,
      decision: { type: "string", enum: ["keep", "pause", "drop", "reschedule"] },
      until: { ...isoDateTime, description: "Reschedule: the new due time. Pause (to-do): when it comes back" },
      note: { type: "string", description: "Their reason, short" },
    }, ["kind", "id", "decision"]),
    handler: async (args) => {
      const now = new Date();
      const decision = args.decision as string;
      const why = args.note ? ` · ${args.note}` : "";
      const tz = await timezone();
      const when = (iso: string) => localDateTime(tz, iso);

      if (args.kind === "commitment") {
        const c = await getRow("commitments", args.id as string);
        if (decision === "reschedule") throw new Error("Commitments can't be rescheduled: keep, pause or drop");
        if (decision === "keep") {
          return updateRow("commitments", c.id as string, { stale_reviewed_at: now.toISOString() },
            `Kept commitment: ${c.title}${why}`);
        }
        return updateRow("commitments", c.id as string,
          { active: false, paused_at: now.toISOString(), stale_reviewed_at: now.toISOString() },
          `${decision === "drop" ? "Dropped" : "Paused"} commitment: ${c.title}${why}`);
      }

      const t = await getRow("tasks", args.id as string);
      const fields: Row = { stale_reviewed_at: now.toISOString() };
      let summary: string;
      if (decision === "keep") {
        summary = `Kept to-do: ${t.title}${why}`;
      } else if (decision === "drop") {
        fields.status = "dropped";
        summary = `Dropped to-do: ${t.title}${why}`;
      } else if (decision === "reschedule") {
        fields.due_at = need(args, "until");
        fields.snoozed_until = null;
        summary = `Rescheduled to-do: ${t.title} to ${when(fields.due_at as string)}${why}`;
      } else {
        fields.snoozed_until = (args.until as string) ?? new Date(now.getTime() + 14 * DAY_MS).toISOString();
        summary = `Paused to-do: ${t.title} until ${when(fields.snoozed_until as string)}${why}`;
      }
      return updateRow("tasks", t.id as string, fields, summary);
    },
  },

  {
    name: "upsert_goal",
    description: "Create or change a goal (what they are working toward). Goals are the filter for every suggestion.",
    inputSchema: obj({
      id: uuid,
      title: { type: "string" },
      target: { type: "string", description: "What success looks like" },
      horizon: isoDate,
      status: { type: "string", enum: ["active", "paused", "done", "dropped"] },
      private: { type: "boolean", description: "A private life area: everything in it shows as their neutral label" },
    }),
    handler: async (args) => {
      const fields = pick(args, ["title", "target", "horizon", "status", "private"]);
      if (args.id) {
        const current = await getRow("goals", args.id as string);
        return updateRow("goals", args.id as string, fields, `Updated goal: ${fields.title ?? current.title}`);
      }
      return insertRow("goals", fields, `New goal: ${need(args, "title")}`);
    },
  },

  {
    name: "create_skill_map",
    description:
      "Turn what they want to learn into a goal with a skill map (Growth). Use once they have said what they want " +
      "to learn and why; one map per learning goal. Write " + `${LIMITS.minTopics} to ${LIMITS.maxTopics}` + " topics in learning order, " +
      "grouped in 2 to " + LIMITS.maxAreas + " areas, sized to the goal and to what they already know. requires lists the topics " +
      "to get going on first, by name; the app works out the stages from it. Nothing is rated: progress comes " +
      "from evidence they log later.",
    inputSchema: obj({
      goal: { type: "string", description: "In their words: \"Move into data analysis\"" },
      target: { type: "string", description: "What success looks like" },
      horizon: isoDate,
      topics: {
        type: "array",
        items: obj({
          name: { type: "string" },
          area: { type: "string" },
          summary: { type: "string", description: "One line: what being able to do this gives them" },
          subtopics: strings,
          requires: { ...strings, description: "Names of topics in this map that come first" },
          target: { type: "integer", minimum: 1, maximum: 5, description: "How deep to go, 5 = expert. Default 3" },
        }, ["name", "area", "summary"]),
      },
    }, ["goal", "topics"]),
    handler: async (args) => {
      const topics = cleanSkillMap(args.topics);
      return check(await db.rpc("create_skill_map", {
        p_goal: need(args, "goal"), p_target: args.target ?? null, p_horizon: args.horizon ?? null, p_topics: topics,
        p_source: "agent",
      }));
    },
  },

  {
    name: "get_skill_map",
    description:
      "The full skill map for a goal, grouped by area: each skill's current and target level (null = not rated " +
      "yet), evidence count, and for map topics the subtopics, prerequisites and a one-line summary. " +
      "Use in the skill-map session and when choosing learning picks.",
    inputSchema: obj({ goal_id: uuid }),
    annotations: { readOnlyHint: true },
    handler: async (args) => {
      let goalId = args.goal_id as string | undefined;
      if (!goalId) {
        const withSkills = check(await db.from("skills").select("goal_id").eq("archived", false).limit(1)) as Row[];
        goalId = withSkills[0]?.goal_id as string | undefined;
        if (!goalId) return { areas: [], note: "No skill map yet. Ask what they want to learn, then create_skill_map." };
      }
      const [goal, skills, roadmap] = await Promise.all([
        db.from("goals").select("id, title, target, horizon").eq("id", goalId).single(),
        db.from("skills").select().eq("goal_id", goalId).eq("archived", false).order("sort", { nullsFirst: false }),
        db.from("skill_roadmap").select().order("area_sort").order("sort"),
      ]);
      const topics = new Map((check(roadmap) as Row[]).map((r) => [r.id, r]));
      const logged = check(await db.from("skill_evidence").select("skill_id, kind, hours, outcome, people_helped")) as Row[];
      const counts = new Map<string, number>();
      const totals = new Map<string, { course_hours: number; practice_hours: number; projects: number; with_result: number }>();
      for (const e of logged) {
        const id = e.skill_id as string;
        counts.set(id, (counts.get(id) ?? 0) + 1);
        const t = totals.get(id) ?? { course_hours: 0, practice_hours: 0, projects: 0, with_result: 0 };
        if (e.kind === "course") t.course_hours += Number(e.hours);
        else if (e.kind === "practice") t.practice_hours += Number(e.hours);
        else {
          t.projects += 1;
          if (e.outcome || Number(e.people_helped ?? 0) > 0) t.with_result += 1;
        }
        totals.set(id, t);
      }
      const areas = new Map<string, Row[]>();
      for (const s of check(skills) as Row[]) {
        const r = s.roadmap_id ? topics.get(s.roadmap_id) : undefined;
        const area = (s.area as string) ?? "Other";
        areas.set(area, [...(areas.get(area) ?? []), {
          skill_id: s.id,
          name: s.name,
          current_level: s.current_level,
          target_level: s.target_level,
          evidence_count: (s.evidence as unknown[]).length + (counts.get(s.id as string) ?? 0),
          last_assessed_at: s.last_assessed_at,
          recipe: s.recipe,
          evidence_totals: totals.get(s.id as string) ?? { course_hours: 0, practice_hours: 0, projects: 0, with_result: 0 },
          ...(r ? { roadmap_topic: r.topic, subtopics: r.subtopics, summary: r.summary, stage: r.stage, requires: r.requires } : {}),
        }]);
      }
      return {
        goal: check(goal),
        areas: [...areas.entries()].map(([area, list]) => ({ area, skills: list })),
      };
    },
  },

  {
    name: "update_skill",
    description:
      "Credit evidence to a skill (\"coded 1 h on the RAG project\" → AI Engineering), change its current or " +
      "target level (0-5, 0 = haven't started), place it in an area, or add a skill to a goal's map. Identify it " +
      "by skill_id, or by goal_id + name (creates it if missing). Set reassessed=true during the skill-map " +
      "session. Use archived=true to hide a duplicate after merging its evidence into another skill.",
    inputSchema: obj({
      skill_id: uuid,
      goal_id: uuid,
      name: { type: "string" },
      evidence: { type: "string", description: "One line on what they did" },
      current_level: { type: "integer", minimum: 0, maximum: 5 },
      target_level: { type: "integer", minimum: 1, maximum: 5 },
      reassessed: { type: "boolean" },
      area: { type: "string", description: "e.g. \"AI Engineering\" or \"Business & network\"" },
      archived: { type: "boolean" },
    }),
    handler: async (args) => {
      let skill: Row | null = null;
      if (args.skill_id) skill = await getRow("skills", args.skill_id as string);
      else if (args.goal_id && args.name) {
        skill = check(
          await db.from("skills").select().eq("goal_id", args.goal_id).ilike("name", args.name as string)
            .maybeSingle(),
        ) as Row | null;
      } else throw new Error("Pass skill_id, or goal_id and name");

      const date = await today();
      const evidenceItem = args.evidence
        ? [{ date, note: args.evidence, ...(args.current_level !== undefined ? { level: args.current_level } : {}) }]
        : [];
      const fields = pick(args, ["current_level", "target_level", "area", "archived"]);
      if (args.reassessed) fields.last_assessed_at = new Date().toISOString();

      if (!skill) {
        return insertRow("skills", {
          goal_id: args.goal_id,
          name: args.name,
          evidence: evidenceItem,
          ...fields,
        }, `New skill on the map: ${args.name}`);
      }
      if (evidenceItem.length) fields.evidence = [...(skill.evidence as unknown[]), ...evidenceItem];
      const summary = args.archived
        ? `Archived skill: ${skill.name}`
        : args.current_level !== undefined && args.current_level !== skill.current_level
        ? skill.current_level === null
          ? `${skill.name}: rated ${args.current_level} of ${fields.target_level ?? skill.target_level}`
          : `${skill.name}: level ${skill.current_level} → ${args.current_level}`
        : evidenceItem.length
        ? `${skill.name} · +1 evidence`
        : `Updated skill: ${skill.name}`;
      return updateRow("skills", skill.id as string, fields, summary);
    },
  },

  {
    name: "add_evidence",
    description:
      "Log something they did for a skill: a course (hours, finished or not), practice (hours), or a shipped project " +
      "(personal or client, people helped, the measured result). Skill progress is computed from these, so log each " +
      "real thing once, with its hours or result when they give them. Client work is anonymous: use a generic title " +
      "(\"enterprise client, retrieval agent\"), never a client or person's name. Identify the skill by skill_id.",
    inputSchema: obj({
      skill_id: uuid,
      kind: { type: "string", enum: ["course", "practice", "project"] },
      title: { type: "string", description: "What they did, in a line" },
      hours: { type: "number" },
      finished: { type: "boolean", description: "Courses: completed" },
      scope: { type: "string", enum: ["personal", "client"] },
      people_helped: { type: "integer" },
      outcome: { type: "string", description: "The measured result, e.g. cut review time by 40%" },
      url: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD; defaults to today" },
    }, ["skill_id", "kind", "title"]),
    handler: async (args) => {
      const skill = await getRow("skills", args.skill_id as string);
      if (!skill) throw new Error("No such skill");
      return insertRow("skill_evidence", {
        skill_id: args.skill_id,
        kind: args.kind,
        title: args.title,
        occurred_on: (args.date as string) ?? (await today()),
        ...pick(args, ["hours", "finished", "scope", "people_helped", "outcome", "url"]),
      }, `${skill.name}: ${String(args.title).slice(0, 60)}`);
    },
  },

  {
    name: "propose_quest",
    description:
      "Set this week's quest: ONE concrete step of 30 to 60 minutes tied to a skill (\"Do the 'Open a pull request' " +
      "step of GitHub Skills\", \"Watch lecture 1 up to the break\"). Pick from skills that are open on " +
      "the roadmap (prerequisites at 30%) and the biggest gap across their target roles. Replaces this week's open " +
      "quest if they asked to swap it. Finishing it in the app logs the time as practice.",
    inputSchema: obj({
      skill_id: uuid,
      title: { type: "string", description: "The exact action" },
      why: { type: "string", description: "One line: the gap it closes and the roles it helps" },
      url: { type: "string" },
      minutes: { type: "integer", minimum: 5, maximum: 180 },
    }, ["skill_id", "title"]),
    handler: async (args) => {
      const skill = await getRow("skills", args.skill_id as string);
      if (!skill) throw new Error("No such skill");
      const d = new Date(`${await today()}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const week = d.toISOString().slice(0, 10);
      const open = check(await db.from("quests").select("id").eq("week", week).eq("status", "proposed").maybeSingle()) as Row | null;
      if (open) await updateRow("quests", open.id as string, { status: "skipped" }, "Swapped this week's quest");
      return insertRow("quests", {
        skill_id: args.skill_id, title: args.title, week, minutes: (args.minutes as number) ?? 45,
        ...pick(args, ["why", "url"]),
      }, `Quest: ${String(args.title).slice(0, 60)}`);
    },
  },

  {
    name: "get_stuck_tasks",
    description:
      "To-dos that need a push, for the daily proactive step (check-in, Sunday review, morning). Returns `ladder` " +
      "(dated open to-dos that are 1, 2, 7 or 14+ days past due, or a hard deadline coming up, with their level), " +
      "`pool` (undated open to-dos you can place), and `tomorrow` (how many to place and the free windows, from their " +
      "calendar and plate). For each one, write a small first step, say how Claude can help, and, only if " +
      "`search_memory` over the last 2 months finds something relevant they said, a 1-2 sentence nudge in their own " +
      "words. Save them with plan_task; place pool items with propose_placement.",
    inputSchema: obj({}),
    handler: async () => {
      const tz = await timezone();
      const date = await today();
      const diff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY_MS);
      const open = check(await db.from("tasks").select().eq("status", "open")) as Row[];
      const now = Date.now();
      const ladder: Row[] = [];
      const pool: Row[] = [];
      for (const t of open) {
        const waiting = !!t.blocked_on && (!t.blocked_until || (t.blocked_until as string) > date);
        if (waiting) continue;
        if (t.snoozed_until && Date.parse(t.snoozed_until as string) > now) continue;
        const live = t.proposed_slot && Date.parse(t.proposed_slot as string) > now;
        if (t.due_at) {
          const age = diff(localDate(tz, new Date(t.due_at as string)), date);
          const level = levelOf(age, !!t.hard_deadline);
          if (level) {
            ladder.push({
              id: t.id, title: t.title, notes: t.notes, level, days_past_due: age, snoozed: t.snooze_count,
              priority: t.priority, hard_deadline: t.hard_deadline, has_first_step: !!t.first_step,
              help_level: t.help_level, nudge_written_at: t.nudge_at, private: t.private,
            });
          }
        } else if (!live) {
          pool.push({
            id: t.id, title: t.title, notes: t.notes, priority: t.priority, age_days: diff(String(t.created_at).slice(0, 10), date),
            declined: t.place_declined_count, has_first_step: !!t.first_step, help_level: t.help_level, private: t.private,
          });
        }
      }
      ladder.sort((a, b) => Number(b.days_past_due) - Number(a.days_past_due));

      // Tomorrow: how many to place, and the free windows (their weekday evenings and weekend mornings).
      const tomorrow = addDays(date, 1);
      const minutes = (iso: string) => {
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(iso));
        const g = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0);
        return (g("hour") % 24) * 60 + g("minute");
      };
      const evs = check(await db.from("events").select("starts_at, ends_at, all_day, status")
        .gte("starts_at", new Date(now - 6 * 3600_000).toISOString())
        .lte("starts_at", new Date(now + 60 * 3600_000).toISOString())) as Row[];
      const spans = evs.filter((e) => e.status !== "cancelled" && !e.all_day && localDate(tz, new Date(e.starts_at as string)) === tomorrow)
        .map((e) => ({ start: minutes(e.starts_at as string), end: e.ends_at ? minutes(e.ends_at as string) : minutes(e.starts_at as string) + 60 }));
      const dueTomorrow = open.filter((t) => t.due_at && localDate(tz, new Date(t.due_at as string)) === tomorrow).length;
      const weekday = new Date(`${tomorrow}T12:00:00Z`).getUTCDay();
      const plan = placementPlan({ weekday, events: spans, priorities: dueTomorrow });
      // What the ladder let go in the last week (for the Sunday review's receipt).
      const goneRows = check(await db.from("events_log").select("summary, created_at, undone_at")
        .like("summary", "Let go after two weeks:%").is("undone_at", null)
        .gte("created_at", new Date(now - 7 * DAY_MS).toISOString())) as Row[];
      return {
        today: date,
        let_go_this_week: goneRows.map((g) => String(g.summary).replace("Let go after two weeks: ", "")),
        ladder,
        pool: pool.sort((a, b) => Number(a.priority) - Number(b.priority) || Number(b.age_days) - Number(a.age_days)).slice(0, 12),
        tomorrow: {
          date: tomorrow, day_kind: plan.kind, place_at_most: plan.max, tiny_only: plan.tinyOnly,
          windows: plan.windows.map((w) => ({ from: hhmm(w.start), to: hhmm(w.end) })),
        },
        rules: "Place only into the windows; heavy days take only ~10-minute to-dos; never more than place_at_most. " +
          "A to-do declined 3 times waits for the Sunday review. Private to-dos: keep prompts and nudges generic.",
      };
    },
  },

  {
    name: "plan_task",
    description:
      "Make a to-do easier to start: its small first step (2 to 10 minutes), how Claude can help (help_level: you, " +
      "claude_helps, claude_does) with a prompt to paste into Claude, or a short numbered walkthrough for Claude or " +
      "Cowork, and a nudge. A nudge is 1-2 sentences in their own words from what they said in the last 2 months, kind, " +
      "no diagnosing; skip it when nothing relevant exists, and soften it on days they said they are unwell or low. " +
      "Never write a nudge that mentions health or feelings into a title or a notification.",
    inputSchema: obj({
      id: uuid,
      first_step: { type: "string" },
      help_level: { type: "string", enum: ["you", "claude_helps", "claude_does"] },
      claude_prompt: { type: "string", description: "Ready to paste into Claude, with the to-do's context filled in" },
      claude_steps: { type: "string", description: "A numbered walkthrough for bigger ones" },
      nudge: { type: "string" },
      blocked_on: { type: "string" },
      blocked_until: { type: "string", format: "date" },
      hard_deadline: { type: "boolean" },
    }, ["id"]),
    handler: async (args) => {
      const task = await getRow("tasks", args.id as string);
      const fields = pick(args, ["first_step", "help_level", "claude_prompt", "claude_steps", "nudge", "blocked_on", "blocked_until", "hard_deadline"]);
      if (args.nudge !== undefined) fields.nudge_at = new Date().toISOString();
      return updateRow("tasks", args.id as string, fields, `Planned to-do: ${String(task.title).slice(0, 60)}`);
    },
  },

  {
    name: "propose_placement",
    description:
      "Propose a free slot for an undated to-do from get_stuck_tasks's pool. They see a card on Today and accept, " +
      "moves it or says not now; nothing reaches their calendar until they accept. Respect `tomorrow.place_at_most` and " +
      "its windows. A proposal expires after a day. Not for to-dos they declined 3 times.",
    inputSchema: obj({
      id: uuid,
      slot: isoDateTime,
      first_step: { type: "string" },
      nudge: { type: "string", description: "Optional, from what they said in the last 2 months" },
    }, ["id", "slot"]),
    handler: async (args) => {
      const task = await getRow("tasks", args.id as string);
      if (task.status !== "open") throw new Error("That to-do isn't open");
      if (task.due_at) throw new Error("Only undated to-dos are placed; dated ones follow the ladder");
      if (Number(task.place_declined_count) >= 3) throw new Error("They declined this one 3 times: leave it for the Sunday review");
      const slot = Date.parse(args.slot as string);
      if (!(slot > Date.now())) throw new Error("The slot must be in the future");
      const live = check(await db.from("tasks").select("id").eq("status", "open").gt("proposed_slot", new Date().toISOString())) as Row[];
      if (live.filter((t) => t.id !== args.id).length >= 3) throw new Error("3 proposals are already waiting for them");
      const fields: Row = { proposed_slot: args.slot, proposed_at: new Date().toISOString(), ...pick(args, ["first_step", "nudge"]) };
      if (args.nudge !== undefined) fields.nudge_at = new Date().toISOString();
      return updateRow("tasks", args.id as string, fields, `Proposed a slot: ${String(task.title).slice(0, 60)}`);
    },
  },

  {
    name: "upsert_resource",
    description:
      "Save a learning recommendation (status suggested, with the skill gap it closes, hours and start date) or " +
      "update one: committed, active, progress 0-100, done, rejected. A suggestion of 1 to 4 hours with a skill_id " +
      "is a card in Growth's weekly course deck: top the deck up at every check-in, at most 6 cards waiting. The app " +
      "computes the skill gain and the roles it helps, so don't write them. Longer suggestions: at most 3 waiting. " +
      "Something to watch or read (a talk, article or paper; est_hours under 1 = minutes / 60) is a card in Growth's " +
      "Suggested row: advanced AI only, published in the last 90 days, at most 8 waiting. Give it url, provider " +
      "(who made it), start_date (the day it was published), no skill_id, and why as one line, plus for an article or " +
      "paper a second line 'Image: https://...' with its preview image (a YouTube link needs none). They clear one " +
      "with Seen (done) or Not for me (rejected); never reject one yourself, set done to make room. " +
      "When they commit in conversation, also create a learning commitment with upsert_commitment (kind=learning, " +
      "resource_id); in the app, picking a card does both.",
    inputSchema: obj({
      id: uuid,
      title: { type: "string" },
      source: { type: "string", enum: ["udemy", "certification", "youtube", "blog", "university", "book", "other"] },
      url: { type: "string" },
      skill_id: uuid,
      why: {
        type: "string",
        description: "For a deck card, two lines: line 1 what they'll learn, line 2 why this one now. For something to watch or read, " +
          "one line on why it's worth their time, then optionally 'Image: https://...'. Otherwise one line: the gap it closes and the goal it serves",
      },
      est_hours: { type: "number", description: "Hours. For something to watch or read: minutes / 60, under 1 (25 minutes = 0.42)" },
      provider: { type: "string", description: "The course's site or channel" },
      cost: { type: "string", enum: ["free", "included", "employer", "paid"], description: "employer = paid courses their employer may fund: they ask first" },
      recognition: { type: "string", enum: ["none", "certificate", "credential", "well_known"], description: "What it earns on a resume" },
      resumed: { type: "boolean", description: "True when picking back up something they started. On this week's course: they kept it one more week" },
      start_date: { ...isoDate, description: "The day they started. For something to watch or read: the day it was published" },
      status: { type: "string", enum: ["suggested", "committed", "active", "done", "rejected"] },
      progress: { type: "number", minimum: 0, maximum: 100 },
    }),
    handler: async (args) => {
      const fields = pick(args,
        ["title", "source", "url", "skill_id", "why", "est_hours", "provider", "cost", "recognition", "resumed", "start_date", "status", "progress"]);
      if (args.id) {
        const current = await getRow("resources", args.id as string);
        const title = (fields.title ?? current.title) as string;
        const summary = args.progress !== undefined
          ? `${title}: ${current.progress}% → ${args.progress}%`
          : `${title}: ${fields.status ?? "updated"}`;
        return updateRow("resources", args.id as string, fields, summary);
      }
      if ((fields.status ?? "suggested") === "suggested") {
        const { data: waiting, error } = await db.from("resources").select("est_hours, start_date").eq("status", "suggested");
        if (error) throw new Error(error.message);
        // something to watch or read has its own row and its own limit, and must be recent.
        if (isWatchItem(fields.est_hours)) {
          const since = addDays(localNow(await timezone()).date, -WATCH_FRESH_DAYS);
          if (!fields.url || !fields.start_date) throw new Error("Something to watch or read needs its url and start_date (the day it was published).");
          if ((fields.start_date as string) < since) throw new Error(`Published more than ${WATCH_FRESH_DAYS} days ago: the Suggested row is for recent work only.`);
          const fresh = (waiting ?? []).filter((r) => isWatchItem(Number(r.est_hours)) && (!r.start_date || r.start_date >= since)).length;
          if (fresh >= MAX_WATCH) {
            throw new Error(`The Suggested row is full: ${MAX_WATCH} are already waiting. Set one to done to make room, or stop here.`);
          }
          return insertRow("resources", fields, `Suggested to watch or read: ${need(args, "title")}`);
        }
        const deck = isDeckCourse(fields.est_hours);
        const count = (waiting ?? []).filter((r) => !isWatchItem(Number(r.est_hours)) && isDeckCourse(Number(r.est_hours)) === deck).length;
        if (deck && count >= MAX_DECK) {
          throw new Error(`The course deck is full: ${MAX_DECK} short courses are already waiting. Replace one (status rejected) or stop here.`);
        }
        if (!deck && count >= MAX_PICKS) {
          throw new Error(`${MAX_PICKS} learning picks are already waiting for their decision. Let them commit or pass first.`);
        }
      }
      return insertRow("resources", fields, `Suggested: ${need(args, "title")}`);
    },
  },

  {
    name: "get_person",
    description:
      "Everything Momo OS knows about one person, before they meet them or whenever they ask (\"what should I know " +
      "about Jonah?\"): who they are, how they met, closeness and keep-in-touch status, birthday, open threads, " +
      "recent interactions, gifts, events, drafts, their LinkedIn connection, and schedule (their usual week: work, " +
      "school, gym; soft blocks are preferences they'd move). Before suggesting or booking a time with someone, " +
      "check their schedule and their calendar. Give an id, or a name as they said it " +
      "(nicknames and small misspellings are matched); company or relationship hints help pick between two people. " +
      "When it can't tell who they mean it returns candidates instead: ask them which one.",
    inputSchema: obj({
      id: uuid,
      name: { type: "string" },
      company: { type: "string", description: "Hint: where they work" },
      relationship: { type: "string", description: "Hint: \"cousin\", \"colleague\", \"mom\"" },
    }),
    annotations: { readOnlyHint: true },
    handler: async (args) => {
      let id = args.id as string | undefined;
      if (!id) {
        const r = await resolvePerson(need(args, "name"), pick(args, ["company", "relationship"]) as Row);
        if (!r.match) {
          return {
            status: r.candidates.length === 0 ? "not_found" : r.ambiguous ? "ambiguous" : "unconfirmed",
            candidates: r.candidates,
          };
        }
        id = r.match.id;
      }
      return { status: "found", person: await dossier(id) };
    },
  },

  {
    name: "upsert_person",
    description:
      "Add someone or update them. Circles: family, friend, work (colleagues), network (the networking pipeline: " +
      "found → drafted → sent → replied → chat_booked → followed_up). Closeness sets the keep-in-touch rhythm: " +
      "inner (about every 3 weeks), close (about every 2 months), known (no nudges). summary is the short, stable " +
      "picture of who they are (relationship, work, where they live, family, what they love): rewrite it whole " +
      "when you learn something lasting. Things that happened go to log_interaction; dated or open things they " +
      "mentioned go to upsert_thread. Without an id, the name is matched first: if someone similar exists it " +
      "returns them as candidates and creates nothing; update the right one, or pass force_new when they confirm " +
      "it's a different person.",
    inputSchema: obj({
      id: uuid,
      name: { type: "string" },
      circle: { type: "string", enum: CIRCLES, description: "Default network (the pipeline)" },
      closeness: { type: "string", enum: ["inner", "close", "known"], description: "Default: family inner, friend close, else known" },
      rhythm_days: { type: "integer", minimum: 1, description: "Only when they want a different rhythm than the closeness default" },
      relationship: { type: "string", description: "\"Mom\", \"Cousin\", \"Teammate\"" },
      role: { type: "string" },
      company: { type: "string" },
      summary: { type: "string", description: "Replaces the summary; keep it under about 80 words" },
      met_on: isoDate,
      met_at: { type: "string", description: "Where or how they met: \"DataConf 2026\", \"through a friend\"" },
      country: { type: "string" },
      email: { type: "string" },
      phone: { type: "string" },
      birthday: { type: "string", pattern: "^\\d{2}-\\d{2}$", description: "MM-DD, e.g. \"05-22\"" },
      add_aliases: { ...strings, description: "Other names they use for them (\"Kar\", \"Dr. B\")" },
      profile_url: { type: "string" },
      goal_id: uuid,
      stage: { type: "string", enum: STAGES },
      why_relevant: { type: "string", description: "Network: one line on why to reach out, tied to a goal" },
      tags: { ...strings, description: "Expertise tags; replaces the list" },
      contacted_at: isoDateTime,
      schedule: {
        type: ["object", "null"],
        description:
          "Their usual week, replacing the current one (null clears it). Shown as a toggle on their calendar and used " +
          "to plan with them. Times are their local wall-clock time.",
        properties: {
          timezone: { type: "string", description: "IANA zone; omit when it's their own" },
          note: { type: "string", description: "Context in a sentence: flexibility, exceptions" },
          blocks: {
            type: "array",
            items: {
              type: "object",
              required: ["label", "kind", "days", "start", "end"],
              properties: {
                label: { type: "string", description: "\"Work\", \"School\", \"Gym\"" },
                kind: { type: "string", enum: ["work", "school", "gym", "other"] },
                days: { type: "array", items: { type: "integer", minimum: 1, maximum: 7 }, description: "ISO weekdays, 1 = Monday" },
                start: { type: "string", pattern: "^\\d{2}:\\d{2}$" },
                end: { type: "string", pattern: "^\\d{2}:\\d{2}$" },
                every_weeks: { type: "integer", minimum: 1, description: "2 = every other week (give anchor)" },
                anchor: { ...isoDate, description: "A date in a week the block happens, for every_weeks > 1" },
                soft: { type: "boolean", description: "A preference they'd move, e.g. gym" },
                note: { type: "string" },
              },
            },
          },
        },
      },
      append_note: { type: "string", description: "Kept for older sessions: logged as an interaction today" },
      force_new: { type: "boolean", description: "Create even though a similar name exists (they confirmed)" },
    }),
    handler: async (args) => {
      const fields = pick(args, [
        "name", "circle", "closeness", "rhythm_days", "relationship", "role", "company", "summary", "met_on", "met_at",
        "country", "email", "phone", "birthday", "profile_url", "goal_id", "stage", "why_relevant", "tags",
      ]);
      if ("schedule" in args) {
        fields.schedule = args.schedule ? { ...(args.schedule as Row), updated_on: await today() } : null;
      }
      // Only the network circle is in the pipeline.
      if (fields.circle && fields.circle !== "network") fields.stage = null;
      else if (fields.circle === "network" && !fields.stage && !args.id) fields.stage = "found";
      if (args.contacted_at) fields.last_contact_at = args.contacted_at;
      if (fields.profile_url) {
        const lc = await linkedinFor(fields.profile_url as string);
        if (lc) fields.linkedin_connection_id = lc;
      }

      let result;
      if (args.id) {
        const current = await getRow("people", args.id as string);
        if (args.add_aliases) fields.aliases = unique([...(current.aliases as string[]), ...(args.add_aliases as string[])]);
        if (fields.circle === "network" && !current.stage && !fields.stage) fields.stage = "found";
        if (args.stage === "sent" && !args.contacted_at) fields.last_contact_at = new Date().toISOString();
        const merged = { ...current, ...fields };
        if (TEXT_FIELDS.some((k) => k in fields)) fields.embedding = await embed(personText(merged));
        const name = merged.name as string;
        const summary = args.stage && args.stage !== current.stage
          ? `${name}: ${current.stage ?? "no stage"} → ${args.stage}`
          : `Updated ${name}`;
        result = Object.keys(fields).length ? await updateRow("people", args.id as string, fields, summary) : null;
      } else {
        const name = need(args, "name");
        let similar: Row[] = [];
        if (!args.force_new) {
          const r = await resolvePerson(name, pick(args, ["company", "relationship"]) as Row);
          // Same name, a name it starts, or one typo away: stop. A weaker look-alike only gets mentioned.
          const close = r.candidates.filter((c) => c.score >= 0.45);
          similar = r.candidates.filter((c) => c.score < 0.45).map((c) => ({ id: c.id, name: c.name }));
          if (close.length) {
            return {
              created: false,
              reason: "Someone with a similar name already exists. Update them with their id, or pass force_new if they say it's someone else.",
              candidates: close,
            };
          }
        }
        if (args.add_aliases) fields.aliases = unique(args.add_aliases as string[]);
        fields.closeness ??= fields.circle === "family" ? "inner" : fields.circle === "friend" ? "close" : "known";
        fields.embedding = await embed(personText(fields));
        const label = fields.relationship ? ` (${fields.relationship})` : fields.company ? `, ${fields.company}` : "";
        result = await insertRow("people", fields, `New person: ${name}${label}`);
        if (similar.length) result = { ...result, similar };
      }

      if (args.append_note) {
        const person = result?.record ?? await getRow("people", args.id as string);
        const note = await logInteraction({ person_ids: [person.id], text: args.append_note });
        return { ...(result ?? { record: clean(person) }), interaction: note };
      }
      return result;
    },
  },

  {
    name: "log_interaction",
    description:
      "Record something that happened with one or more people: a coffee, a call, a dinner, a conversation at an " +
      "event, a meaningful message. Text in their words, cleaned up, with what they talked about and anything they " +
      "shared. Updates their last contact. Find each person first (get_person, or upsert_person for someone new). " +
      "One interaction for a group, with all their ids. Then put lasting facts in their summary and dated or open " +
      "things in upsert_thread.",
    inputSchema: obj({
      person_ids: { type: "array", items: uuid, minItems: 1 },
      text: { type: "string" },
      occurred_on: { ...isoDate, description: "Defaults to today" },
      place: { type: "string", description: "Where: \"Corner Cafe\", \"Zoom\", \"DataConf\"" },
      event_id: { ...uuid, description: "The calendar event it happened at, if any" },
      source: { type: "string", enum: ["claude", "event", "message"], description: "Default claude (they told you)" },
    }, ["person_ids", "text"]),
    handler: async (args) => logInteraction(args),
  },

  {
    name: "upsert_thread",
    description:
      "Open, update or close a thread: something a person mentioned that they'd want to come back to. Dated " +
      "(\"interview on Nov 12\", \"moving to Denver in December\": due_on is the day it happens, or the first of " +
      "the month when only the month is known) or open (\"wants an intro to someone at Stripe\", no due_on). Dated " +
      "threads appear on Today when they're close. One thread per thing; done=true when it's resolved or past.",
    inputSchema: obj({
      id: uuid,
      person_id: uuid,
      title: { type: "string", description: "Short, from their point of view: \"Sarah's job interview\"" },
      due_on: { ...isoDate, description: "null clears it" },
      done: { type: "boolean" },
      interaction_id: { ...uuid, description: "The interaction where it came up" },
    }),
    handler: async (args) => {
      const fields = pick(args, ["person_id", "title", "due_on", "interaction_id"]);
      if (args.done !== undefined) fields.status = args.done ? "done" : "open";
      if (args.id) {
        const current = await getRow("threads", args.id as string);
        const title = (fields.title ?? current.title) as string;
        return updateRow("threads", args.id as string, fields, args.done ? `Closed: ${title}` : `Updated thread: ${title}`);
      }
      const person = await getRow("people", need(args, "person_id"));
      const title = need(args, "title");
      const when = args.due_on ? ` (${args.due_on})` : "";
      return insertRow("threads", fields, `${person.name}: ${title}${when}`);
    },
  },

  {
    name: "merge_people",
    description:
      "Merge a duplicate into the person to keep, when they confirm they're the same. The duplicate's name becomes " +
      "an alias; its interactions, threads, gifts, drafts and events move over; empty fields are filled from it; " +
      "then the duplicate is deleted. Each step is in the receipt and can be undone.",
    inputSchema: obj({ keep_id: uuid, duplicate_id: uuid }, ["keep_id", "duplicate_id"]),
    annotations: { destructiveHint: true },
    handler: async (args) => {
      const keepId = need(args, "keep_id");
      const dupId = need(args, "duplicate_id");
      if (keepId === dupId) throw new Error("Those are the same person");
      const keep = await getRow("people", keepId);
      const dup = await getRow("people", dupId);
      const events: string[] = [];

      // Linked rows first, so deleting the duplicate removes nothing.
      const swap = (ids: string[]) => unique(ids.map((i) => (i === dupId ? keepId : i)));
      const [interactions, calendar] = await Promise.all([
        db.from("interactions").select("id, person_ids").contains("person_ids", [dupId]),
        db.from("events").select("id, person_ids").contains("person_ids", [dupId]),
      ]);
      for (const r of check(interactions) as Row[]) {
        events.push((await updateRow("interactions", r.id as string, { person_ids: swap(r.person_ids as string[]) },
          `Moved an interaction to ${keep.name}`)).event_id);
      }
      for (const r of check(calendar) as Row[]) {
        events.push((await updateRow("events", r.id as string, { person_ids: swap(r.person_ids as string[]) },
          `Moved an event to ${keep.name}`)).event_id);
      }
      for (const table of ["threads", "gifts", "drafts"]) {
        const rows = check(await db.from(table).select("id").eq("person_id", dupId)) as Row[];
        for (const r of rows) {
          events.push((await updateRow(table, r.id as string, { person_id: keepId },
            `Moved ${table === "gifts" ? "a gift" : table === "drafts" ? "a draft" : "a thread"} to ${keep.name}`)).event_id);
        }
      }

      const fill: Row = {};
      for (const k of MERGE_FILL) if ((keep[k] === null || keep[k] === undefined) && dup[k] != null) fill[k] = dup[k];
      if (keep.summary && dup.summary && keep.summary !== dup.summary) fill.summary = `${keep.summary}\n${dup.summary}`;
      fill.aliases = unique([...(keep.aliases as string[]), dup.name as string, ...(dup.aliases as string[])]);
      const merged = { ...keep, ...fill };
      fill.embedding = await embed(personText(merged));
      events.push((await updateRow("people", keepId, fill, `Merged ${dup.name} into ${keep.name}`)).event_id);
      events.push((await deleteRow("people", dupId, `Removed duplicate: ${dup.name}`)).event_id);
      return { kept: keep.name, merged: dup.name, event_ids: events, person: await dossier(keepId) };
    },
  },

  {
    name: "upsert_gift",
    description:
      "Save a gift idea for someone in family_and_friends (\"Mom would love a teapot\", \"Youssef wants the Jordan 1 " +
      "in blue\"), or update one: bought, given, or back to an idea. No person_id = Other (for the house, or several " +
      "people). Put their words (size, colour, why) in notes, and a link only if they gave one. Check gift_ideas first so " +
      "the same gift isn't added twice; if the person isn't there yet, add them with upsert_person (circle family/friend).",
    inputSchema: obj({
      id: uuid,
      person_id: { ...uuid, description: "Who it's for; leave out for Other" },
      title: { type: "string", description: "Short, in their words: \"Arc'teryx coat\"" },
      notes: { type: "string" },
      link: { type: "string", description: "Where to buy it, only if they gave one" },
      status: { type: "string", enum: ["idea", "bought", "given"] },
    }),
    handler: async (args) => {
      const fields = pick(args, ["person_id", "title", "notes", "link", "status"]);
      const now = new Date().toISOString();
      if (args.status === "bought") fields.bought_at = now;
      if (args.status === "given") fields.given_at = now;
      const who = async (id: unknown) =>
        id ? ` for ${(await getRow("people", id as string)).name}` : " (Other)";
      if (args.id) {
        const current = await getRow("gifts", args.id as string);
        fields.updated_at = now;
        const title = (fields.title ?? current.title) as string;
        const verb = args.status === "bought" ? "Bought" : args.status === "given" ? "Given" : "Updated gift";
        return updateRow("gifts", args.id as string, fields, `${verb}: ${title}${await who(current.person_id)}`);
      }
      const title = need(args, "title");
      return insertRow("gifts", fields, `Gift idea${await who(args.person_id)}: ${title}`);
    },
  },

  {
    name: "get_voice_examples",
    description:
      "Before drafting any message, load their writing style for that scope: the style guide plus recent examples " +
      "(their real messages, and AI drafts paired with their rewrite). Match length, tone and words.",
    inputSchema: obj({
      scope: { type: "string", description: "coffee_chat, follow_up, text_family, linkedin_post..." },
      limit: { type: "integer", minimum: 1, maximum: 20, default: 8 },
    }, ["scope"]),
    annotations: { readOnlyHint: true },
    handler: async (args) => {
      const scope = need(args, "scope");
      const profile = check(await db.from("profile").select("style_guide").eq("id", 1).single()) as Row;
      const guide = (profile.style_guide ?? {}) as Row;
      const examples = check(
        await db.from("voice_examples").select("ai_draft, their_version, created_at").eq("scope", scope)
          .order("created_at", { ascending: false }).limit((args.limit as number) ?? 8),
      );
      return { scope, style_guide: guide[scope] ?? null, general_style: guide.general ?? null, examples };
    },
  },

  {
    name: "add_voice_example",
    description:
      "Add to the writing-style bank: one of their real messages (their_version only), or an AI draft and the way they " +
      "rewrote it. Use when they paste messages or rewrite a draft in conversation. Their LinkedIn posts: scope " +
      "linkedin_post.",
    inputSchema: obj({
      scope: { type: "string" },
      their_version: { type: "string" },
      ai_draft: { type: "string" },
    }, ["scope", "their_version"]),
    handler: async (args) =>
      insertRow("voice_examples", pick(args, ["scope", "their_version", "ai_draft"]),
        `Writing style example added (${need(args, "scope")})`),
  },

  {
    name: "save_draft",
    description:
      "Save a message draft for their approval (it shows as a decision card). Always load get_voice_examples for " +
      "the scope first. Include a one-line why tied to a goal. They send every message themselves. LinkedIn messages " +
      "(coffee_chat, follow_up, linkedin_outreach) are connection-request notes: 200 characters at most. " +
      // LinkedIn posts.
      "LinkedIn posts (follow the linkedin-posts session prompt; voice scope linkedin_post): scope post_idea " +
      "(body = one-line hook, why = \"Angle: …\\nWhy now: …\\nFrom: …\"), linkedin_post (the month's post, 150-300 words; " +
      "why = \"Photo: …\\nCheck: …\\nNames: …\\nIdea: …\"), post_ask (body = the event or meeting) and event_post " +
      "(60-120 words). To edit a post's text or notes, pass its id with body and/or why; the card updates.",
    inputSchema: obj({
      id: uuid,
      scope: { type: "string" },
      person_id: uuid,
      body: { type: "string", description: "LinkedIn scopes: 200 characters at most" },
      why: { type: "string" },
      // "saved" is a post idea kept for later.
      status: { type: "string", enum: ["pending", "approved", "sent", "rejected", "saved"] },
      release_at: { ...isoDateTime, description: "When it appears on Today; spread a weekly batch about one a day" },
    }),
    handler: async (args) => {
      const fields = pick(args, ["scope", "person_id", "body", "why", "status", "release_at"]);
      const scope = (args.scope as string | undefined) ??
        (args.id ? (await getRow("drafts", args.id as string)).scope as string : undefined);
      const body = args.body as string | undefined;
      // posts never get the 200-character note limit; postGuard pauses ideas and checks length.
      const postNote = scope && isPostScope(scope) ? await postGuard(scope, body, !args.id) : null;
      const withNote = <T extends object>(r: T) => (postNote ? { ...r, note: postNote } : r);
      if (body && scope && LINKEDIN_SCOPES.includes(scope) && body.length > NOTE_MAX) {
        throw new Error(
          `This is a LinkedIn connection note: ${NOTE_MAX} characters at most, this one is ${body.length}. Shorten it and save again.`,
        );
      }
      let to = "";
      const personId = (args.person_id as string | undefined);
      if (args.id) {
        const current = await getRow("drafts", args.id as string);
        const pid = personId ?? (current.person_id as string | null);
        if (pid) to = ` to ${(await getRow("people", pid)).name}`;
        if (isPostScope(scope)) {
          return withNote(await updateRow("drafts", args.id as string, fields, `LinkedIn ${String(scope).replace("_", " ")}: ${fields.status ?? "edited"}`));
        }
        return updateRow("drafts", args.id as string, fields, `Draft${to}: ${fields.status ?? "edited"}`);
      }
      need(args, "scope");
      need(args, "body");
      if (personId) {
        const person = await getRow("people", personId);
        to = ` to ${person.name}`;
        if (person.stage === "found") {
          await updateRow("people", personId, { stage: "drafted" }, `${person.name}: found → drafted`);
        }
      }
      if (isPostScope(scope)) return withNote(await insertRow("drafts", fields, `LinkedIn ${String(scope).replace("_", " ")}: ${String(body).split("\n")[0].slice(0, 60)}`));
      return insertRow("drafts", fields, `Drafted message${to}`);
    },
  },

  {
    name: "get_coach_context",
    description:
      "Momo's view of the last 6 weeks, for the coaching step of the check-in and the Sunday review: their journal " +
      "and notes in their words, each commitment with done / skip / snooze counts and every skip with its reason, " +
      "to-dos with how often they were snoozed, time with people, the calendar two weeks either side, goals and " +
      "life areas, the latest weekly summaries, EVERY past insight (newest first, hidden = they tapped ×, which " +
      "only means seen), app_use (screens they open or leave alone, when they tap, suggestions taken or passed on) and " +
      "what was already learned from it. Read your past insights before writing a new one. Older history: search_memory.",
    inputSchema: obj({}),
    annotations: { readOnlyHint: true },
    handler: async () => {
      const tz = await timezone();
      const now = localNow(tz);
      const w = coachWindow(now.date);
      const [journal, notes, commitments, occ, tasks, goals, interactions, people, events, summaries, insights, visits, taps,
        suggestions, learnings] =
        await Promise.all([
          db.from("journal").select("date, kind, text, mood, energy, tags").gte("date", w.since)
            .order("date").order("created_at"),
          db.from("inbox").select("text, created_at, processed_at").gte("created_at", w.since).order("created_at"),
          db.from("commitments").select("id, title, goal_id, kind, cadence, preferred_time, created_at")
            .eq("active", true),
          db.from("occurrences").select("commitment_id, occurred_on, status, skip_reason, note")
            .gte("occurred_on", w.since),
          db.from("tasks").select("title, notes, goal_id, status, due_at, snooze_count, last_progress_at, created_at, completed_at")
            .or(`status.eq.open,updated_at.gte.${w.since}`),
          db.from("goals").select("id, title, target, horizon, status, private"),
          db.from("interactions").select("occurred_on, text, person_ids").gte("occurred_on", w.since)
            .order("occurred_on"),
          db.from("people").select("id, name, relationship, closeness").in("circle", ["family", "friend"]),
          db.from("event_schedule").select("title, starts_at, ends_at")
            .gte("starts_at", `${w.calendar_from}T00:00:00Z`).lte("starts_at", `${w.calendar_to}T23:59:59Z`)
            .order("starts_at"),
          db.from("weekly_summaries").select("week, summary, wins, misses").gte("week", w.since).order("week"),
          db.from("insights").select("id, date, text, goal_ids, hidden_at"),
          db.from("screen_visits").select("day, screen").gte("day", w.since),
          db.from("events_log").select("created_at").eq("source", "app").gte("created_at", w.since).limit(1000),
          db.from("resources").select("title, provider, est_hours, status").in("status", ["rejected", "active", "done"])
            .gte("updated_at", w.since),
          db.from("learnings").select("id, learned_on, noticed, change, dropped_at").order("learned_on", { ascending: false }),
        ]);
      const names = new Map((check(people) as Row[]).map((p) => [p.id, p.name]));
      return {
        today: now.date,
        window: w,
        goals: check(goals),
        journal: check(journal),
        // Shortcut notes in their words, including ones already sorted: how they said it matters.
        notes: (check(notes) as Row[]).map((n) => ({ date: String(n.created_at).slice(0, 10), text: n.text })),
        commitments: commitmentPatterns(
          (check(commitments) as Row[]).filter((c) => c.kind !== "routine"),
          check(occ) as Row[],
        ),
        todos: check(tasks),
        time_with_people: (check(interactions) as Row[]).map((i) => ({
          date: i.occurred_on,
          with: (i.person_ids as string[]).map((id) => names.get(id) ?? "someone"),
          text: i.text,
        })),
        family_and_friends: check(people),
        calendar: check(events),
        weekly_summaries: check(summaries),
        past_insights: insightHistory(check(insights) as Row[]),
        app_use: appUse({ visits: check(visits) as Row[], taps: check(taps) as Row[], suggestions: check(suggestions) as Row[] }, tz),
        already_learned: check(learnings), // dropped_at set = they said it isn't true
      };
    },
  },

  {
    name: "save_insight",
    description:
      "Save Momo's insight for Today: at most one per day, for tomorrow by default, written at the check-in. " +
      "Only when there's something real to say; skipping a day is fine. Talk to them ('you'), in their style " +
      "(get_voice_examples scope momo), direct and evidence-based: their words and dates, a hard question or one " +
      "experiment, tied to a goal (goal_ids). Never streaks, guilt, labels or diagnoses (refused). Saving again for " +
      "the same date replaces it.",
    inputSchema: obj({
      text: { type: "string", description: "The insight, as it should read on Today" },
      goal_ids: { type: "array", items: uuid, description: "The goals it serves (or questions)" },
      date: isoDate,
    }, ["text"]),
    handler: async (args) => {
      const date = insightDate(await today(), args.date as string | undefined);
      const text = cleanInsight(args.text);
      const goal_ids = (args.goal_ids as string[] | undefined) ?? [];
      const existing = check(await db.from("insights").select("id").eq("date", date).maybeSingle()) as Row | null;
      const summary = `Momo's insight for ${date}: "${noteLabel(text)}"`;
      if (existing) {
        return updateRow("insights", existing.id as string, {
          text, goal_ids, hidden_at: null, updated_at: new Date().toISOString(),
        }, summary);
      }
      return insertRow("insights", { date, text, goal_ids }, summary);
    },
  },

  {
    name: "save_learning",
    description:
      "Save the one thing tonight's look at app_use and their behaviour taught you: what you noticed, with how often, " +
      "and what you'll do differently from now on. At most one a night, only with three or more examples behind it. " +
      "get_context returns these as `learned` in every session, so write `change` as an instruction you can follow. " +
      "They see each one in Settings and can say it's not true. To drop one they correct in conversation, pass drop.",
    inputSchema: obj({
      noticed: { type: "string", maxLength: 200, description: "What you saw, with a count, said to them ('You…')" },
      change: { type: "string", maxLength: 200, description: "What changes now, said to them ('I'll…')" },
      drop: { ...uuid, description: "Instead of saving: the learning they said is wrong" },
    }),
    handler: async (args) => {
      if (args.drop) {
        const row = await getRow("learnings", args.drop as string);
        return updateRow("learnings", row.id as string, { dropped_at: new Date().toISOString() }, `Forgot: ${row.noticed}`);
      }
      const fields = cleanLearning(args.noticed, args.change);
      const day = await today();
      const existing = check(await db.from("learnings").select("id").eq("learned_on", day).maybeSingle()) as Row | null;
      const summary = `Learned: ${fields.noticed}`;
      return existing
        ? updateRow("learnings", existing.id as string, { ...fields, dropped_at: null }, summary)
        : insertRow("learnings", { ...fields, learned_on: day }, summary);
    },
  },

  {
    name: "save_brief",
    description:
      "At the end of the check-in, write tomorrow's morning brief: at most three priorities, one prep note, and " +
      "leave-by times for located events. Replaces any brief already saved for that date. When tomorrow is light " +
      "(few priorities and events), add one someday to-do (no due date) as `suggestion`, with what they said about it: " +
      "Today asks them whether to schedule it.",
    inputSchema: obj({
      date: { ...isoDate, description: "Defaults to tomorrow" },
      priorities: { ...strings, maxItems: 3 },
      notes: { type: "string", description: "Prep needed, in one or two lines" },
      leave_by: {
        type: "array",
        items: obj({
          event: { type: "string" },
          starts_at: isoDateTime,
          leave_at: isoDateTime,
          place: { type: "string" },
        }, ["event", "leave_at"]),
      },
      suggestion: obj({
        task_id: uuid,
        said: { type: "string", description: "What they said about it, short, in their words" },
      }, ["task_id"]),
    }, ["priorities"]),
    handler: async (args) => {
      const date = (args.date as string) ?? addDays(await today(), 1);
      const fields: Row = { date, source: "checkin", ...pick(args, ["priorities", "notes", "leave_by"]) };
      const s = args.suggestion as { task_id: string; said?: string } | undefined;
      if (s) {
        const task = await getRow("tasks", s.task_id);
        fields.suggestion = { task_id: task.id, title: task.title, said: s.said ?? task.notes ?? null };
      }
      const existing = check(await db.from("briefs").select("id").eq("date", date).maybeSingle()) as Row | null;
      return existing
        ? updateRow("briefs", existing.id as string, fields, `Rewrote brief for ${date}`)
        : insertRow("briefs", fields, `Wrote brief for ${date}`);
    },
  },

  {
    name: "write_weekly_summary",
    description:
      "Save the Sunday rollup: a short summary of the week, wins, and misses with reasons. Embedded so old weeks " +
      "stay findable without reloading their detail.",
    inputSchema: obj({
      week: { ...isoDate, description: "Any day in the week; stored as that week's Monday. Defaults to this week." },
      summary: { type: "string" },
      wins: strings,
      misses: strings,
    }, ["summary"]),
    handler: async (args) => {
      const week = mondayOf((args.week as string) ?? (await today()));
      const summary = need(args, "summary");
      const wins = (args.wins as string[]) ?? [];
      const misses = (args.misses as string[]) ?? [];
      const text = [summary, wins.length ? `Wins: ${wins.join("; ")}` : "", misses.length ? `Misses: ${misses.join("; ")}` : ""]
        .filter(Boolean).join("\n");
      const fields = { week, summary, wins, misses, embedding: await embed(text) };
      const existing = check(await db.from("weekly_summaries").select("id").eq("week", week).maybeSingle()) as
        | Row
        | null;
      return existing
        ? updateRow("weekly_summaries", existing.id as string, fields, `Rewrote summary of week ${week}`)
        : insertRow("weekly_summaries", fields, `Summarized week of ${week}`);
    },
  },

  {
    name: "update_profile",
    description:
      "Change the always-loaded profile: name, timezone, goals summary, life rules, preferences, writing style per " +
      "scope, wake-up and check-in times. preferences and style_guide are merged key by key; life_rules replaces " +
      "the list (use add_life_rule to append one).",
    inputSchema: obj({
      name: { type: "string" },
      timezone: { type: "string", description: "IANA name, e.g. America/New_York" },
      goals_summary: { type: "string" },
      life_rules: strings,
      add_life_rule: { type: "string" },
      preferences: { type: "object" },
      style_guide: { type: "object", description: "{scope: guide text}; use \"general\" for all scopes" },
      wake_time: { type: "string", pattern: "^\\d{2}:\\d{2}$" },
      checkin_time: { type: "string", pattern: "^\\d{2}:\\d{2}$" },
      arrive_early_minutes: { type: "integer", minimum: 0, maximum: 60, description: "Leave-by aims this early" },
      private_label: { type: "string", maxLength: 40, description: "What private items show as, e.g. \"Personal\"" },
      default_travel_minutes: { type: "integer", minimum: 0, maximum: 240, description: "For unknown locations" },
    }),
    handler: async (args) => {
      const current = await getRow("profile", "1");
      const fields = pick(args, [
        "name", "timezone", "goals_summary", "life_rules", "wake_time", "checkin_time",
        "arrive_early_minutes", "default_travel_minutes", "private_label",
      ]);
      if (args.add_life_rule) {
        fields.life_rules = [...((fields.life_rules ?? current.life_rules) as string[]), args.add_life_rule];
      }
      if (args.preferences) fields.preferences = { ...(current.preferences as Row), ...(args.preferences as Row) };
      if (args.style_guide) fields.style_guide = { ...(current.style_guide as Row), ...(args.style_guide as Row) };
      const changed = Object.keys(fields).map((k) => k.replace("_", " ")).join(", ");
      return updateRow("profile", 1, fields, `Updated profile: ${changed}`);
    },
  },

  {
    name: "upsert_event",
    description:
      "Add, move or cancel an event in their Momo OS calendar (appointments, coffee chats, dinners: one-off things " +
      "at a time). Check get_context's calendar first and update a match rather than adding a duplicate. Give " +
      "times as ISO 8601 with their timezone offset. Put where it happens in location; if it matches a saved place " +
      "the leave-by time is computed from that place's travel minutes, otherwise a default is used (offer to save " +
      "the place with upsert_place). Recurring habits are commitments, not events. Link who it's with in " +
      "person_ids (get_person to find them).",
    inputSchema: obj({
      id: uuid,
      title: { type: "string" },
      starts_at: isoDateTime,
      ends_at: isoDateTime,
      all_day: { type: "boolean" },
      location: { type: "string", description: "Place name or address, e.g. \"Dentist\" or \"Corner Cafe\"" },
      travel_minutes: { type: "integer", minimum: 0, description: "Only to override the place's usual travel time" },
      notes: { type: "string" },
      goal_id: { ...uuid, description: "The life area (goal) it belongs to, e.g. Family for dinner with their parents; colours it" },
      private: { type: "boolean", description: "Discreet mode: shows as their neutral label on the lock screen and in lists" },
      cancelled: { type: "boolean", description: "true to cancel the event" },
      person_ids: { type: "array", items: uuid, description: "Who it's with (replaces the list): their card shows on Today that day" },
    }),
    handler: async (args) => {
      const tz = await timezone();
      const fields = pick(args, [
        "title", "starts_at", "ends_at", "all_day", "location", "travel_minutes", "notes", "goal_id", "private", "person_ids",
      ]);
      if (fields.person_ids) fields.person_ids = unique(fields.person_ids as string[]);
      if (args.cancelled !== undefined) fields.status = args.cancelled ? "cancelled" : "confirmed";
      if (args.location !== undefined) fields.place_id = null; // re-match on the new location
      if (args.id) {
        const current = await getRow("events", args.id as string);
        const title = (fields.title ?? current.title) as string;
        const when = localDateTime(tz, (fields.starts_at ?? current.starts_at) as string);
        const summary = args.cancelled
          ? `Cancelled ${title}`
          : fields.starts_at && fields.starts_at !== current.starts_at
          ? `Moved ${title} to ${when}`
          : `Updated event: ${title}`;
        const updated = await updateRow("events", args.id as string, fields, summary);
        if (!args.cancelled) await lookupTravel(args.id as string);
        return withLeave(updated);
      }
      const title = need(args, "title");
      const starts = need(args, "starts_at");
      const created = await insertRow("events", fields, `New event: ${title}, ${localDateTime(tz, starts)}`);
      // Real address and transit time right away when a maps key is set.
      await lookupTravel(created.record.id as string);
      return withLeave(created);
    },
  },

  {
    name: "steer_networking",
    description:
      "Change this week's networking when they ask. Volume: the default is 7 drafts for about 1 coffee chat; " +
      "scale with the chats they want (\"3 chats this week\" → about 20 drafts), capped at 25 drafts a week, and " +
      "tell them when the cap applies. Focus: a company, role or field (\"people at Northwind\"). Lasts until " +
      "Sunday, then the default comes back. reset=true goes back to the default now.",
    inputSchema: obj({
      target_drafts: { type: "integer", minimum: 0, maximum: 25 },
      focus: { type: "string" },
      reset: { type: "boolean" },
    }),
    handler: async (args) => {
      const current = await getRow("profile", "1");
      const n = { ...(current.networking as Row) };
      const tz = current.timezone as string;
      const sunday = addDays(mondayOf(localDate(tz)), 6);
      if (args.reset) {
        delete n.target_override;
        delete n.focus;
        delete n.until;
      } else {
        if (args.target_drafts !== undefined) n.target_override = args.target_drafts;
        if (args.focus !== undefined) n.focus = args.focus;
        n.until = sunday;
      }
      const summary = args.reset
        ? "Networking back to the default (7 drafts a week)"
        : `Networking this week: ${[
          args.target_drafts !== undefined ? `${args.target_drafts} drafts` : "",
          args.focus ? `focus on ${args.focus}` : "",
        ].filter(Boolean).join(", ")} (until ${sunday})`;
      return updateRow("profile", 1, { networking: n }, summary);
    },
  },

  {
    name: "search_connections",
    description:
      "Search their LinkedIn connections (imported from LinkedIn's data export) by company, role or name. Use when " +
      "choosing whom to reach: someone they already know, or who works where their connections work, comes first.",
    inputSchema: obj({
      query: { type: "string", description: "Company, role or name, e.g. \"Northwind\" or \"data analyst\"" },
      limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
    }, ["query"]),
    annotations: { readOnlyHint: true },
    handler: async (args) => {
      const q = String(need(args, "query")).replace(/[%,()]/g, " ").trim();
      const rows = check(
        await db.from("linkedin_connections").select("first_name, last_name, company, position, profile_url, connected_on")
          .or(`company.ilike.%${q}%,position.ilike.%${q}%,first_name.ilike.%${q}%,last_name.ilike.%${q}%`)
          .limit((args.limit as number) ?? 20),
      ) as Row[];
      const { count } = await db.from("linkedin_connections").select("id", { count: "exact", head: true });
      return { query: q, matches: rows, connections_imported: count ?? 0 };
    },
  },

  {
    name: "import_connections",
    description:
      "Import their LinkedIn connections from the Connections.csv in LinkedIn's data export (they upload it in the " +
      "chat). Send rows in batches of up to 300; re-importing updates people by profile URL.",
    inputSchema: obj({
      connections: {
        type: "array",
        maxItems: 300,
        items: obj({
          first_name: { type: "string" },
          last_name: { type: "string" },
          profile_url: { type: "string" },
          company: { type: "string" },
          position: { type: "string" },
          connected_on: isoDate,
        }, ["first_name"]),
      },
    }, ["connections"]),
    handler: async (args) => {
      const rows = (args.connections as Row[]).map((r) => ({
        first_name: r.first_name, last_name: r.last_name ?? "", profile_url: r.profile_url || null,
        company: r.company || null, position: r.position || null, connected_on: r.connected_on || null,
      }));
      const withUrl = rows.filter((r) => r.profile_url);
      const without = rows.filter((r) => !r.profile_url);
      if (withUrl.length) check(await db.from("linkedin_connections").upsert(withUrl, { onConflict: "profile_url" }));
      if (without.length) check(await db.from("linkedin_connections").insert(without));
      const { count } = await db.from("linkedin_connections").select("id", { count: "exact", head: true });
      return { imported: rows.length, total_connections: count };
    },
  },

  {
    name: "upsert_place",
    description: "Save a place with its usual travel time from home, used for leave-by times (Home, Office, Gym...).",
    inputSchema: obj({
      id: uuid,
      name: { type: "string" },
      address: { type: "string" },
      travel_minutes: { type: "integer", minimum: 0 },
    }),
    handler: async (args) => {
      const fields = pick(args, ["name", "address", "travel_minutes"]);
      if (args.id) return updateRow("places", args.id as string, fields, `Updated place: ${fields.name ?? "place"}`);
      need(args, "name");
      need(args, "travel_minutes");
      return insertRow("places", fields, `New place: ${args.name}, ${args.travel_minutes} min from home`);
    },
  },

  {
    name: "get_receipt",
    description:
      "List everything the system changed since a time, grouped as Logged, Created, Updated and Drafted, each " +
      "with its event_id for undo. Call at the end of a check-in with session_started_at and show it to them in " +
      "plain words.",
    inputSchema: obj({
      since: { ...isoDateTime, description: "Defaults to 12 hours ago" },
    }),
    annotations: { readOnlyHint: true },
    handler: async (args) => {
      const since = (args.since as string) ?? new Date(Date.now() - 12 * 3600_000).toISOString();
      const events = check(
        await db.from("events_log").select("id, action, table_name, summary, undone_at, created_at")
          .gte("created_at", since).neq("action", "undo").order("created_at"),
      ) as Row[];
      const group = (e: Row) =>
        e.table_name === "occurrences" || e.table_name === "interactions"
          ? "logged"
          : e.table_name === "drafts" && e.action === "insert"
          ? "drafted"
          : e.action === "insert"
          ? "created"
          : "updated";
      const receipt: Record<string, Row[]> = { logged: [], created: [], updated: [], drafted: [] };
      for (const e of events) {
        receipt[group(e)].push({ event_id: e.id, summary: e.summary, undone: e.undone_at !== null });
      }
      return { since, changes: events.filter((e) => !e.undone_at).length, receipt };
    },
  },

  {
    name: "undo_action",
    description:
      "Revert one change by its event_id (from a tool result or get_receipt). Use when they say something was " +
      "wrong. Creations are removed, updates restored to how they were.",
    inputSchema: obj({ event_id: uuid }, ["event_id"]),
    annotations: { destructiveHint: true },
    handler: async (args) => check(await db.rpc("undo_event", { p_event_id: need(args, "event_id") })),
  },

  // Daily AI news: recent_ai_news and save_ai_news, in news.ts.
  ...newsTools,
];

export const toolsByName = new Map(tools.map((t) => [t.name, t]));
