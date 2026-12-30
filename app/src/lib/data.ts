// Every read and write the app makes, except the conversation itself (lib/chat.ts).
// It reads what Claude wrote and records taps through the app_* database functions,
// which log each change so it can be undone.

import { check, supabase } from "./supabase";
import { EVENT_POST, isPostScope, POST, POST_SCOPES } from "./posts";
import type {
  Area, Brief, CalendarEvent, CommitmentStatus, Draft, Gift, Goal, Insight, Interaction, LogEvent, MoneySnapshot, Occurrence, Person,
  PersonStatus, PeopleTodayRow, Place, Profile, Quest, Resource, RoadmapTopic, Skill, SkipReason, Task, Thread, WeeklySummary,
} from "./types";
import { addDays, atLocal, localDate } from "./time";
import type { Privacy } from "./privacy";
import type { Evidence } from "./progress";
import type { Requirement, Role } from "./roles";
import type { MapTopic } from "../../../supabase/functions/_shared/skill_map.mjs";
import { newsFor, type NewsRow, type NewsToday } from "./news";

export interface TodayData {
  profile: Profile;
  today: string;
  commitments: CommitmentStatus[];
  tasks: Task[];
  occurrencesToday: Occurrence[];
  briefToday: Brief | null;
  briefTomorrow: Brief | null;
  checkinAt: string | null; // when today's check-in was saved, if any
  receipt: LogEvent[]; // the agent's changes from the latest check-in
  notesWaiting: number;
  insight: Insight | null; // Momo's insight for today, unless they hid it
  news: NewsToday; // the day's AI news, if the morning routine ran
  goals: Goal[];
  resources: Resource[];
  skills: Skill[];
  roadmap: RoadmapTopic[];
  people: Person[]; // the networking pipeline
  circle: Person[]; // everyone outside the pipeline
  everyone: Person[]; // all circles, by name
  status: Record<string, PersonStatus>; // keep-in-touch and birthday by person id
  threads: Thread[]; // open threads, soonest first
  peopleToday: PeopleTodayRow[]; // the People card on Today: empty when nothing applies
  gifts: Gift[];
  drafts: Draft[]; // messages: pending and approved-but-not-sent
  posts: Draft[]; // LinkedIn posts: ideas, questions and drafts, by scope (lib/posts.ts)
  weekSummaries: WeeklySummary[]; // newest first
  occurrencesWeek: Occurrence[]; // since Monday
  contacts12w: { occurred_on: string; person_ids: string[] }[]; // catch-ups, Monday 11 weeks ago onwards
  done12w: { commitment_id: string; occurred_on: string }[]; // habit check-ins over the same 12 weeks
  events: CalendarEvent[]; // from 7 days ago to 21 days ahead
  places: Place[];
  alarmsToday: { event_id: string; time: string }[] | null; // null: the alarm Shortcut hasn't run today
  privacy: Privacy; // discreet mode: the label and the private titles to hide in free text
  money: MoneySnapshot[]; // payday summaries, newest first (up to a year)
  evidence: Evidence[]; // what they did for each skill, newest first
  letGo: { event_id: string; title: string; private: boolean }[]; // let go by the ladder just now, with Undo
  quest: Quest | null; // this week's quest while it's open
  roles: Role[]; // target roles they benchmark against
  requirements: Requirement[];
}

export async function finishQuest(id: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_finish_quest", { p_id: id })) as ActionResult;
}

export async function skipQuest(id: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_skip_quest", { p_id: id })) as ActionResult;
}

export interface NewEvidence {
  skillId: string;
  kind: Evidence["kind"];
  title: string;
  hours?: number;
  finished?: boolean;
  scope?: Evidence["scope"];
  people?: number | null;
  outcome?: string | null;
  url?: string | null;
  date?: string | null;
}

/** Log something they did for a skill; its progress updates from this. */
export async function addEvidence(e: NewEvidence): Promise<ActionResult> {
  return check(await supabase.rpc("app_add_evidence", {
    p_skill_id: e.skillId, p_kind: e.kind, p_title: e.title, p_hours: e.hours ?? 0, p_finished: e.finished ?? false,
    p_scope: e.scope ?? "personal", p_people: e.people ?? null, p_outcome: e.outcome ?? null, p_url: e.url ?? null,
    p_date: e.date ?? null,
  })) as ActionResult;
}

export async function loadCommitmentHistory(commitmentId: string, since: string): Promise<Occurrence[]> {
  return check(
    await supabase.from("occurrences").select().eq("commitment_id", commitmentId).gte("occurred_on", since)
      .order("occurred_on", { ascending: false }).order("created_at", { ascending: false }),
  ) as Occurrence[];
}

export async function loadProfile(): Promise<Profile> {
  return check(
    await supabase.from("profile")
      .select("name, timezone, wake_time, checkin_time, nudge_cap, checkin_url, arrive_early_minutes, default_travel_minutes, " +
        "private_label, areas, onboarded_at, tips_seen")
      .eq("id", 1).single(),
  ) as Profile;
}

/** The last setup step: from here on the app opens on Today. */
export async function finishOnboarding(p: Pick<Profile, "name" | "timezone" | "wake_time" | "checkin_time" | "areas">): Promise<void> {
  check(await supabase.rpc("app_finish_onboarding", {
    p_name: p.name, p_timezone: p.timezone, p_wake: p.wake_time, p_checkin: p.checkin_time, p_areas: p.areas,
  }));
}

export async function tipSeen(tip: Area | "today"): Promise<void> {
  check(await supabase.rpc("app_tip_seen", { p_tip: tip }));
}

/** Save a skill map they looked over, with its goal. */
export async function saveSkillMap(goal: string, topics: MapTopic[]): Promise<void> {
  check(await supabase.rpc("app_create_skill_map", { p_goal: goal, p_topics: topics }));
}

export async function loadToday(): Promise<TodayData> {
  const profile = await loadProfile();
  // The ladder's last step: dated to-dos untouched for two weeks are let go (undoable), before Today reads them.
  const letGo = await autoSkipStuck();
  const today = localDate(profile.timezone);
  const monday = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  const [
    commitments, tasks, occ, briefs, checkins, inbox, goals, resources, events, places, alarms,
    skills, roadmap, people, gifts, drafts, summaries, occWeek, commitmentFlags, money, status, threads, withPeople,
    peopleToday, evidence, quests, roles, requirements, contacts12w, occ12w, insight, news, posts,
  ] = await Promise.all([
    // Routines (work) only live on the calendar: never a card, a count or a Commitments row.
    supabase.from("commitment_status").select().neq("kind", "routine").order("title"),
    supabase.from("tasks").select().or(`status.eq.open,completed_at.gte.${addDays(today, -7)}`)
      .order("due_at", { nullsFirst: false }),
    supabase.from("occurrences").select().eq("occurred_on", today),
    supabase.from("briefs").select("date, priorities, notes, source, leave_by, suggestion")
      .in("date", [today, addDays(today, 1)]),
    supabase.from("journal").select("created_at").eq("kind", "checkin").eq("date", today)
      .order("created_at", { ascending: false }).limit(1),
    supabase.from("inbox").select("id").is("processed_at", null),
    supabase.from("goals").select("id, title, target, horizon, private").eq("status", "active"),
    supabase.from("resources").select().neq("status", "rejected").order("created_at", { ascending: false }),
    supabase.from("event_schedule").select()
      .gte("starts_at", atLocal(profile.timezone, addDays(today, -7), "00:00").toISOString())
      .lt("starts_at", atLocal(profile.timezone, addDays(today, 22), "00:00").toISOString()).order("starts_at"),
    supabase.from("places").select("id, name, address, travel_minutes").order("name"),
    supabase.from("alarm_runs").select("alarms").eq("local_date", today).order("ran_at", { ascending: false }).limit(1),
    supabase.from("skills").select().eq("archived", false).order("sort", { nullsFirst: false }).order("name"),
    supabase.from("skill_roadmap").select().order("area_sort").order("sort"),
    supabase.from("people").select().order("updated_at", { ascending: false }),
    supabase.from("gifts").select().order("created_at"),
    supabase.from("drafts").select().in("status", ["pending", "approved"]).order("created_at"),
    supabase.from("weekly_summaries").select("week, summary, wins, misses").order("week", { ascending: false }).limit(12),
    supabase.from("occurrences").select().gte("occurred_on", monday),
    supabase.from("commitments").select("id, private"),
    supabase.from("finance_snapshots").select("id, as_of, published_at, opened_at, summary")
      .order("published_at", { ascending: false }).limit(26),
    supabase.from("people_status").select("id, rhythm_days, last_contact_on, due_on, overdue_days, next_birthday, birthday_in_days"),
    supabase.from("threads").select().eq("status", "open").order("due_on", { nullsFirst: false }).order("created_at"),
    // Who each event is with (the schedule view predates it).
    supabase.from("events").select("id, person_ids").neq("person_ids", "{}")
      .gte("starts_at", atLocal(profile.timezone, addDays(today, -7), "00:00").toISOString())
      .lt("starts_at", atLocal(profile.timezone, addDays(today, 22), "00:00").toISOString()),
    supabase.rpc("app_people_today"),
    supabase.from("skill_evidence").select().order("occurred_on", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("quests").select().eq("status", "proposed").order("week", { ascending: false }).limit(1),
    supabase.from("roles").select().order("company"),
    supabase.from("role_requirements").select(),
    // Twelve weeks back: catch-ups per person (People trend lines) and habit check-ins (the heatmap).
    supabase.from("interactions").select("occurred_on, person_ids").gte("occurred_on", addDays(monday, -77)),
    supabase.from("occurrences").select("commitment_id, occurred_on, status").eq("status", "done")
      .gte("occurred_on", addDays(monday, -77)),
    supabase.from("insights").select("id, date, text, goal_ids, hidden_at").eq("date", today).is("hidden_at", null)
      .maybeSingle(),
    supabase.from("ai_news").select("day, items").eq("day", today).maybeSingle(),
    // LinkedIn posts: what's waiting, what they saved for later, and the last ones posted.
    // An idea or question they never answered stops showing after days (lib/posts.ts), so month-old ones are left out.
    supabase.from("drafts").select().in("scope", POST_SCOPES).in("status", ["pending", "approved", "saved", "sent"])
      .or(`status.neq.pending,scope.in.(${POST},${EVENT_POST}),created_at.gte.${addDays(today, -30)}`)
      .order("created_at", { ascending: false }).limit(60),
  ]);

  const briefRows = check(briefs) as Brief[];

  // Discreet mode: a commitment or to-do is private by its own flag or its life area's.
  const goalRows = check(goals) as Goal[];
  const privateGoals = new Set(goalRows.filter((g) => g.private).map((g) => g.id));
  const ownPrivate = new Set((check(commitmentFlags) as { id: string; private: boolean }[])
    .filter((c) => c.private).map((c) => c.id));
  const label = profile.private_label || "Personal";
  const shown = <T extends { title: string; goal_id: string | null }>(r: T, own: boolean) => {
    const is_private = own || (!!r.goal_id && privateGoals.has(r.goal_id));
    return { ...r, is_private, display_title: is_private ? label : r.title };
  };
  const commitmentRows = (check(commitments) as CommitmentStatus[]).map((c) => shown(c, ownPrivate.has(c.id)));
  const taskRows = (check(tasks) as Task[]).map((t) => shown(t, t.private));
  const eventPeople = new Map((check(withPeople) as { id: string; person_ids: string[] }[]).map((e) => [e.id, e.person_ids]));
  const eventRows = (check(events) as CalendarEvent[]).map((e) => ({ ...e, person_ids: eventPeople.get(e.id) ?? [] }));
  const privacy: Privacy = {
    label,
    titles: [...new Set([...commitmentRows, ...taskRows, ...eventRows].filter((r) => r.is_private).map((r) => r.title))]
      .sort((a, b) => b.length - a.length),
  };
  const checkinAt = (check(checkins) as { created_at: string }[])[0]?.created_at ?? null;

  // Receipt: what the agent changed around the most recent check-in.
  const lastCheckin = check(
    await supabase.from("journal").select("created_at").eq("kind", "checkin")
      .order("created_at", { ascending: false }).limit(1),
  ) as { created_at: string }[];
  let receipt: LogEvent[] = [];
  if (lastCheckin[0]) {
    const from = new Date(Date.parse(lastCheckin[0].created_at) - 3 * 3600_000).toISOString();
    receipt = check(
      await supabase.from("events_log").select("id, action, table_name, summary, source, undone_at, created_at")
        .eq("source", "agent").neq("action", "undo").gte("created_at", from)
        // Bookkeeping (the journal entry, the brief, sorted notes, the morning's AI news) isn't a change they'd undo.
        .not("table_name", "in", "(journal,briefs,inbox,ai_news)")
        .order("created_at"),
    ) as LogEvent[];
  }

  return {
    profile,
    today,
    commitments: commitmentRows,
    tasks: taskRows,
    occurrencesToday: check(occ) as Occurrence[],
    briefToday: briefRows.find((b) => b.date === today) ?? null,
    briefTomorrow: briefRows.find((b) => b.date === addDays(today, 1)) ?? null,
    checkinAt,
    receipt,
    notesWaiting: (check(inbox) as unknown[]).length,
    // Never let Momo break Today: no insight (or no insights table yet) just means no block.
    insight: insight.error ? null : (insight.data as Insight | null) ?? null,
    // The same for the AI news: no row, or no ai_news table yet, and Today shows nothing.
    news: news.error ? null : newsFor([news.data as NewsRow | null], today),
    goals: goalRows,
    resources: check(resources) as Resource[],
    skills: check(skills) as Skill[],
    roadmap: check(roadmap) as RoadmapTopic[],
    // The pipeline is the networking circle; everyone lives in the People tab.
    people: (check(people) as Person[]).filter((p) => p.circle === "network"),
    circle: (check(people) as Person[]).filter((p) => p.circle !== "network"),
    everyone: [...(check(people) as Person[])].sort((a, b) => a.name.localeCompare(b.name)),
    // no keep-in-touch rhythm for family; they're with them. Birthdays stay.
    status: Object.fromEntries((check(status) as PersonStatus[]).map((s) => {
      const family = (check(people) as Person[]).some((p) => p.id === s.id && p.circle === "family");
      return [s.id, family ? { ...s, rhythm_days: null, due_on: null, overdue_days: 0 } : s];
    })),
    threads: check(threads) as Thread[],
    peopleToday: check(peopleToday) as PeopleTodayRow[],
    gifts: check(gifts) as Gift[],
    // Posts have their own cards; they are never a message to someone.
    drafts: (check(drafts) as Draft[]).filter((d) => !isPostScope(d.scope)),
    posts: posts.error ? [] : (posts.data as Draft[]),
    weekSummaries: check(summaries) as WeeklySummary[],
    occurrencesWeek: check(occWeek) as Occurrence[],
    contacts12w: check(contacts12w) as { occurred_on: string; person_ids: string[] }[],
    done12w: check(occ12w) as { commitment_id: string; occurred_on: string }[],
    events: eventRows,
    privacy,
    places: check(places) as Place[],
    alarmsToday: (check(alarms) as { alarms: { event_id: string; time: string }[] }[])[0]?.alarms ?? null,
    money: check(money) as MoneySnapshot[],
    evidence: check(evidence) as Evidence[],
    letGo,
    quest: (check(quests) as Quest[])[0] ?? null,
    roles: check(roles) as Role[],
    requirements: check(requirements) as Requirement[],
  };
}

export interface ActionResult {
  event_id: string;
  summary: string;
  snoozes_today?: number;
  snooze_count?: number;
}

export async function logOccurrence(
  commitmentId: string,
  status: "done" | "skipped" | "snoozed",
  opts: { reason?: SkipReason; until?: Date; note?: string } = {},
): Promise<ActionResult> {
  return check(
    await supabase.rpc("app_log_occurrence", {
      p_commitment_id: commitmentId,
      p_status: status,
      p_skip_reason: opts.reason ?? null,
      p_snoozed_until: opts.until?.toISOString() ?? null,
      p_note: opts.note ?? null,
    }),
  ) as ActionResult;
}

export async function updateTask(
  taskId: string,
  action: "done" | "snooze" | "skip" | "reopen",
  opts: { until?: Date; reason?: SkipReason } = {},
): Promise<ActionResult> {
  return check(
    await supabase.rpc("app_update_task", {
      p_task_id: taskId,
      p_action: action,
      p_until: opts.until?.toISOString() ?? null,
      p_reason: opts.reason ?? null,
    }),
  ) as ActionResult;
}

/** Give a someday to-do a due time, so it shows on Today. */
export async function scheduleTask(taskId: string, dueAt: Date): Promise<ActionResult> {
  return check(await supabase.rpc("app_schedule_task", { p_task_id: taskId, p_due_at: dueAt.toISOString() })) as
    ActionResult;
}

export async function setCommitmentActive(id: string, active: boolean): Promise<ActionResult> {
  return check(await supabase.rpc("app_set_commitment_active", { p_commitment_id: id, p_active: active })) as
    ActionResult;
}

export async function undo(eventId: string): Promise<void> {
  check(await supabase.rpc("undo_event", { p_event_id: eventId }));
}

/** A gift idea they type themselves (person null = Other). Undo deletes it. */
export async function addGift(personId: string | null, title: string, link: string | null, notes: string | null): Promise<string> {
  const { data, error } = await supabase.from("gifts")
    .insert({ person_id: personId, title, link, notes, status: "idea" }).select("id").single();
  if (error) throw new Error(error.message);
  return (data as { id: string }).id;
}

export async function deleteGift(id: string): Promise<void> {
  check(await supabase.from("gifts").delete().eq("id", id));
}

/** Undo a logged occurrence (a commitment marked done) through the event that logged it. */
export async function undoOccurrence(occurrenceId: string): Promise<void> {
  const rows = check(
    await supabase.from("events_log").select("id")
      .eq("table_name", "occurrences").eq("record_id", occurrenceId).eq("action", "insert").is("undone_at", null)
      .order("created_at", { ascending: false }).limit(1),
  ) as { id: string }[];
  if (!rows.length) throw new Error("Couldn't find that to undo");
  await undo(rows[0].id);
}

/** Drop a note in the inbox through the capture function (it embeds it for search). */
export async function saveNote(text: string): Promise<{ message: string; footer: string }> {
  const { data, error } = await supabase.functions.invoke("capture", { body: { text, source: "app" } });
  if (error) throw new Error("Couldn't save, try again");
  return data;
}

export interface Invite {
  email: string;
  sent_at: string | null;
  last_error: string | null;
}

export async function loadInvites(eventId: string): Promise<Invite[]> {
  return check(
    await supabase.from("event_invites").select("email, sent_at, last_error").eq("event_id", eventId).order("created_at"),
  ) as Invite[];
}

/** Sends a calendar invite from their Gmail; moves and cancellations follow automatically. */
export async function sendInvites(eventId: string, emails: string[]): Promise<{ sent: string[]; failed: string[] }> {
  const { data, error } = await supabase.functions.invoke("invite", { body: { event_id: eventId, emails } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? "Couldn't send the invite");
  }
  return data;
}

export interface EventInput {
  title: string;
  starts_at: Date;
  ends_at: Date | null;
  all_day: boolean;
  location: string;
  notes: string;
  goal_id: string | null;
  private?: boolean; // its own flag; a private life area makes it private anyway
}

export async function saveEvent(id: string | null, e: EventInput): Promise<ActionResult> {
  return check(
    await supabase.rpc("app_save_event", {
      p_id: id,
      p_title: e.title,
      p_starts_at: e.starts_at.toISOString(),
      p_ends_at: e.ends_at?.toISOString() ?? null,
      p_all_day: e.all_day,
      p_location: e.location,
      p_notes: e.notes,
      p_goal_id: e.goal_id,
      p_private: e.private ?? false,
    }),
  ) as ActionResult;
}

export async function cancelEvent(id: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_cancel_event", { p_id: id })) as ActionResult;
}

// --- Growth decisions -------------------------------------------------------

export async function approveDraft(id: string, body: string): Promise<ActionResult & { edited: boolean }> {
  return check(await supabase.rpc("app_approve_draft", { p_draft_id: id, p_body: body })) as ActionResult & {
    edited: boolean;
  };
}

export async function rejectDraft(id: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_reject_draft", { p_draft_id: id })) as ActionResult;
}

export async function confirmSent(id: string, sent: boolean): Promise<ActionResult> {
  return check(await supabase.rpc("app_confirm_sent", { p_draft_id: id, p_sent: sent })) as ActionResult;
}

/**
 * LinkedIn posts: record their tap on an idea, a question or a draft. "approved" for an
 * idea or a yes, "saved" for later, "rejected" for "Not this one" (Claude learns from it),
 * "sent" for Posted. Logged, so the receipt shows it and Undo works.
 */
export async function setPostStatus(d: Draft, status: Draft["status"], summary: string): Promise<{ event_id: string | null }> {
  const now = new Date().toISOString();
  const res = await supabase.from("drafts").update({
    status, ...(status === "approved" ? { approved_at: now } : {}), ...(status === "sent" ? { sent_at: now } : {}),
  }).eq("id", d.id).select().single();
  // "saved" needs migration 20261123000000; before it, the status check says no.
  if (res.error?.code === "23514") throw new Error("Save for later isn't ready yet. The idea is still here.");
  const after = check(res);
  // Not worth failing over: without the log line there is simply no Undo.
  const log = await supabase.from("events_log").insert({
    action: "update", table_name: "drafts", record_id: d.id, before: d, after, summary, source: "app",
  }).select("id").single();
  return { event_id: (log.data as { id: string } | null)?.id ?? null };
}

/** Sent, but changed in LinkedIn: the final text becomes a writing-style example. */
export async function confirmSentText(id: string, text: string): Promise<ActionResult & { learned: boolean }> {
  return check(await supabase.rpc("app_confirm_sent_text", { p_draft_id: id, p_text: text })) as
    ActionResult & { learned: boolean };
}

export async function setPersonStage(id: string, stage: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_set_person_stage", { p_person_id: id, p_stage: stage })) as ActionResult;
}

export async function setGiftStatus(id: string, status: Gift["status"]): Promise<ActionResult> {
  return check(await supabase.rpc("app_set_gift_status", { p_gift_id: id, p_status: status })) as ActionResult;
}

export async function decideResource(id: string, commit: boolean, timesPerWeek = 2): Promise<ActionResult> {
  return check(
    await supabase.rpc("app_decide_resource", { p_resource_id: id, p_commit: commit, p_times_per_week: timesPerWeek }),
  ) as ActionResult;
}

/**
 * Finish this week's course: the resource is done, which logs its remaining hours as
 * course time on the skill (the resources trigger), and its learning commitment steps off Today.
 */
export async function finishCourse(r: Resource, commitmentId: string | null): Promise<void> {
  const after = check(
    await supabase.from("resources").update({ status: "done", progress: 100 }).eq("id", r.id).select().single(),
  );
  // For the receipt, so Claude sees the finish at the next check-in. Not worth failing over.
  await supabase.from("events_log").insert({
    action: "update", table_name: "resources", record_id: r.id, before: r, after,
    summary: `Finished the course ${r.title}`, source: "app",
  });
  if (commitmentId) await setCommitmentActive(commitmentId, false);
}

/** Suggested: they have seen it. Done, so it leaves the row and Claude knows it landed. */
export async function markSeen(r: Resource): Promise<void> {
  const after = check(await supabase.from("resources").update({ status: "done" }).eq("id", r.id).select().single());
  // For the receipt, so Claude sees it at the next check-in. Not worth failing over.
  await supabase.from("events_log").insert({
    action: "update", table_name: "resources", record_id: r.id, before: r, after, summary: `Seen: ${r.title}`, source: "app",
  });
}

/** Suggested: not for them. Rejected, which Claude reads back to suggest fewer like it. */
export const notForMe = (id: string): Promise<ActionResult> => decideResource(id, false);

/** Undo for "Seen": the suggestion is back in the row. */
export async function putSuggestionBack(id: string): Promise<void> {
  check(await supabase.from("resources").update({ status: "suggested" }).eq("id", id));
}

/** "Still the right one?" answered yes: the course stays one more week. */
export async function keepCourse(id: string): Promise<void> {
  check(await supabase.from("resources").update({ resumed: true }).eq("id", id));
}

/** Let a picked course go: it leaves the deck for good and its commitment steps off Today. */
export async function letCourseGo(id: string, commitmentId: string | null): Promise<string[]> {
  const events = [(await decideResource(id, false)).event_id];
  if (commitmentId) events.push((await setCommitmentActive(commitmentId, false)).event_id);
  return events;
}

/** Changed their mind in the first week: the course goes back in the deck and its commitment steps off Today. */
export async function putCourseBack(id: string, commitmentId: string | null): Promise<void> {
  check(await supabase.from("resources").update({ status: "suggested", start_date: null, resumed: false }).eq("id", id));
  if (commitmentId) await setCommitmentActive(commitmentId, false);
}

/** Calendar events starting in [from, to) local dates, with leave-by times. */
export async function loadEvents(tz: string, from: string, to: string): Promise<CalendarEvent[]> {
  return check(
    await supabase.from("event_schedule").select()
      .gte("starts_at", atLocal(tz, from, "00:00").toISOString())
      .lt("starts_at", atLocal(tz, to, "00:00").toISOString())
      .order("starts_at"),
  ) as CalendarEvent[];
}

/** Opening the Money screen folds the payday card back to its compact form. */
export async function openMoneySnapshot(id: string): Promise<void> {
  check(await supabase.rpc("app_open_finance_snapshot", { p_id: id }));
}

// --- People ------------------------------------------------------------------

export interface PersonHistory {
  interactions: Interaction[];
  closedThreads: Thread[];
}

/** A person's timeline, loaded when their page opens. */
export async function loadPersonHistory(id: string): Promise<PersonHistory> {
  const [interactions, closed] = await Promise.all([
    supabase.from("interactions").select("id, occurred_on, text, place, source, person_ids").contains("person_ids", [id])
      .order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(60),
    supabase.from("threads").select().eq("person_id", id).eq("status", "done").order("done_at", { ascending: false })
      .limit(10),
  ]);
  return { interactions: check(interactions) as Interaction[], closedThreads: check(closed) as Thread[] };
}

export type PersonFields = Partial<Pick<Person,
  | "name" | "circle" | "closeness" | "relationship" | "role" | "company" | "summary" | "met_on" | "met_at" | "country"
  | "email" | "phone" | "birthday" | "rhythm_days">>;

/** Add someone (id null) or save their card. Empty text clears a field. */
export async function savePerson(id: string | null, fields: PersonFields): Promise<ActionResult & { id: string }> {
  return check(await supabase.rpc("app_save_person", { p_id: id, p_fields: fields })) as ActionResult & { id: string };
}

/** A note they add becomes an interaction; "talked today" is a short one. */
export async function addNote(personId: string, text: string, date?: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_add_note", { p_person_id: personId, p_text: text, p_date: date ?? null })) as
    ActionResult;
}

export async function saveThread(id: string | null, personId: string, title: string, dueOn: string | null): Promise<ActionResult> {
  return check(
    await supabase.rpc("app_save_thread", { p_id: id, p_person_id: personId, p_title: title, p_due_on: dueOn }),
  ) as ActionResult;
}

export async function setThreadDone(id: string, done: boolean): Promise<ActionResult> {
  return check(await supabase.rpc("app_set_thread_done", { p_id: id, p_done: done })) as ActionResult;
}

/** Dated to-dos untouched for 15 days after their due day are marked skipped. Never fails the page. */
async function autoSkipStuck(): Promise<TodayData["letGo"]> {
  try {
    return (check(await supabase.rpc("app_auto_skip_stuck")) as TodayData["letGo"]) ?? [];
  } catch {
    return [];
  }
}

/** Accept a proposed slot, or give any to-do a new due time (a dated reschedule resets the ladder). */
export async function acceptPlacement(taskId: string, at?: Date): Promise<ActionResult> {
  return check(await supabase.rpc("app_accept_placement", { p_task_id: taskId, p_at: at?.toISOString() ?? null })) as ActionResult;
}

export async function declinePlacement(taskId: string): Promise<ActionResult> {
  return check(await supabase.rpc("app_decline_placement", { p_task_id: taskId })) as ActionResult;
}

/** Let a to-do go: marked skipped (or dropped), never deleted. */
export async function closeTask(taskId: string, status: "skipped" | "dropped" = "skipped"): Promise<ActionResult> {
  return check(await supabase.rpc("app_close_task", { p_task_id: taskId, p_status: status })) as ActionResult;
}

/** One more visit to a screen. Best effort: missing one changes nothing. */
export function saw(screen: string): void {
  supabase.rpc("app_saw", { p_screen: screen }).then(() => {}, () => {});
}

export interface Learning { id: string; learned_on: string; noticed: string; change: string }

/** What the overnight routine learned from how they use the app, newest first. */
export async function learnings(): Promise<Learning[]> {
  return check(await supabase.from("learnings").select("id, learned_on, noticed, change").is("dropped_at", null)
    .order("learned_on", { ascending: false })) as Learning[];
}

/** "Not true": never followed again (logged, so Undo brings it back). */
export async function dropLearning(id: string): Promise<void> {
  check(await supabase.rpc("app_drop_learning", { p_id: id }));
}

/** Hide Momo's insight from Today (logged, so Undo brings it back). */
export async function hideInsight(id: string): Promise<void> {
  check(await supabase.rpc("app_hide_insight", { p_id: id }));
}

/** Today's picks from the backlog: each counts once a day, so the check-in can ask about one they
 *  keeps passing (get_context → backlog_ask). Best effort: a failed call just waits for the next open. */
export async function markPicked(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await supabase.rpc("app_mark_picked", { p_ids: ids });
}
