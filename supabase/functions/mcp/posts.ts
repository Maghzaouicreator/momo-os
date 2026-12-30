// LinkedIn posts. Kept in this file so it stands apart from the rest and can be
// ported on its own. Posts live in the drafts table, told apart by scope (the app's rules are in
// app/src/lib/posts.ts; this is the same reading, for Claude):
// - post_idea: body = one-line hook; why = "Angle: …", "Why now: …", "From: …".
//   pending → approved / saved / rejected ("Not this one").
// - linkedin_post: the month's draft (150 to 300 words). why = "Photo: …", "Check: …", "Names: …", "Idea: …".
//   pending → sent when they tap Posted. They always post it themselves.
// - post_ask: "Post about …?" the day after an AI event or catch-up. body = the event or meeting.
// - event_post: the short draft after a yes (60 to 120 words).
//
// tools.ts uses: isPostScope and postGuard in save_draft, and postContext in get_context.

import { check, db, type Row } from "../_shared/db.ts";
import { addDays, localDate, mondayOf } from "../_shared/time.ts";

export const POST_SCOPES = ["post_idea", "linkedin_post", "post_ask", "event_post"];
export const isPostScope = (scope: unknown) => typeof scope === "string" && POST_SCOPES.includes(scope);

const WORDS: Record<string, [number, number]> = { linkedin_post: [150, 300], event_post: [60, 120] };
const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** The month's second Tuesday and the Wednesday after it. */
function publishWindow(year: number, month: number) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const dow = new Date(`${first}T12:00:00Z`).getUTCDay(); // Sunday = 0
  const tue = addDays(first, ((2 - dow + 7) % 7) + 7);
  return { tue, wed: addDays(tue, 1) };
}

function nextWindow(today: string, lastPostedOn: string | null) {
  const [y, m] = today.split("-").map(Number);
  const w = publishWindow(y, m);
  const postedThisMonth = !!lastPostedOn && lastPostedOn.slice(0, 7) === today.slice(0, 7);
  if (today <= w.wed && !postedThisMonth) return w;
  return m === 12 ? publishWindow(y + 1, 1) : publishWindow(y, m + 1);
}

/** The month's idea is approved (or a draft waits) and not posted yet: no new weekly ideas. */
async function ideasPaused(): Promise<boolean> {
  const rows = check(await db.from("drafts").select("scope, status, approved_at, sent_at, created_at")
    .in("scope", ["post_idea", "linkedin_post"]).in("status", ["approved", "pending", "sent"])
    .order("created_at", { ascending: false }).limit(40)) as Row[];
  const lastAt = rows.filter((r) => r.scope === "linkedin_post" && r.status === "sent")
    .map((r) => String(r.sent_at ?? r.created_at)).sort().pop() ?? "";
  return rows.some((r) => r.scope === "linkedin_post" && r.status === "pending") ||
    rows.some((r) => r.scope === "post_idea" && r.status === "approved" && String(r.approved_at ?? r.created_at) > lastAt);
}

/**
 * save_draft, for post scopes only. Never the 200-character note limit (that is for connection
 * notes). Refuses a new idea while ideas are paused. Returns a soft note when a draft's length is
 * outside its range, so Claude can tell them; it never blocks a draft.
 */
export async function postGuard(scope: string, body: string | undefined, isNew: boolean): Promise<string | null> {
  if (isNew && scope === "post_idea" && await ideasPaused()) {
    throw new Error(
      "Weekly post ideas are paused: this month's idea is approved and not posted yet. Write or edit the draft instead.",
    );
  }
  const range = WORDS[scope];
  if (!range || !body) return null;
  const n = words(body);
  return n < range[0] || n > range[1] ? `This draft is ${n} words; ${scope === "event_post" ? "a short post" : "the month's post"} aims for ${range[0]} to ${range[1]}.` : null;
}

const day = (tz: string, iso: unknown) => (iso ? localDate(tz, new Date(String(iso))) : null);
const idea = (r: Row) => ({ id: r.id, hook: r.body, notes: r.why, status: r.status, created_at: r.created_at });

/**
 * get_context's linkedin_posts: where the month's post stands, so Claude knows whether to
 * propose ideas, write the draft, or leave it. Same rules as the app.
 */
export async function postContext(tz: string, today: string) {
  const rows = check(await db.from("drafts").select("id, scope, body, why, status, approved_at, sent_at, created_at, updated_at")
    .in("scope", POST_SCOPES).gte("created_at", addDays(today, -120)).order("created_at", { ascending: false })
    .limit(80)) as Row[];
  const of = (scope: string, status?: string) => rows.filter((r) => r.scope === scope && (!status || r.status === status));

  const posted = of("linkedin_post", "sent").sort((a, b) => String(b.sent_at ?? "").localeCompare(String(a.sent_at ?? "")));
  const lastAt = posted[0] ? String(posted[0].sent_at ?? posted[0].created_at) : "";
  const draft = of("linkedin_post", "pending")[0] ?? null;
  const approved = of("post_idea", "approved").find((r) => String(r.approved_at ?? r.created_at) > lastAt) ?? null;
  const paused = !!draft || !!approved;
  // The app stops showing an idea they never answered after 10 days, and a "Post about …?" after 3.
  // The same here, so old ones they no longer sees can't hold back new ones.
  const fresh = (scope: string, days: number) =>
    of(scope, "pending").filter((r) => (day(tz, r.created_at) ?? "") >= addDays(today, -days));
  const ideasWaiting = fresh("post_idea", 10);
  const asksWaiting = fresh("post_ask", 3);
  const window = nextWindow(today, day(tz, lastAt || null));
  const monday = mondayOf(today);
  const asksThisWeek = rows.filter((r) => (r.scope === "post_ask" && r.status === "approved" && (day(tz, r.approved_at) ?? "") >= monday) ||
    (r.scope === "event_post" && (day(tz, r.created_at) ?? "") >= monday)).length;

  return {
    stage: draft ? "draft" : approved ? "approved" : ideasWaiting.length ? "ideas" : "quiet",
    // What to do at this check-in (see the linkedin-posts session prompt).
    next_step: draft
      ? "Draft is with them: edit it only when they ask (save_draft with its id)."
      : approved
        ? "Write the month's draft from the approved idea (save_draft scope linkedin_post), after the self-check."
        : "On Sundays, propose 3 new ideas (save_draft scope post_idea), unless 3 are still waiting.",
    ideas_paused: paused,
    next_post_days: window,
    ideas_waiting: paused ? [] : ideasWaiting.slice(0, 6).map(idea),
    approved_idea: approved && idea(approved),
    draft: draft && { id: draft.id, body: draft.body, notes: draft.why, updated_at: draft.updated_at },
    saved_for_later: of("post_idea", "saved").slice(0, 10).map(idea),
    // "Not this one": propose nothing like these.
    not_this_one: of("post_idea", "rejected").slice(0, 12).map(idea),
    last_posted: posted.slice(0, 3).map((r) => ({ id: r.id, first_line: String(r.body).split("\n")[0], posted_on: day(tz, r.sent_at) })),
    // one event or meeting post a week at most.
    event_posts: {
      asked_or_written_this_week: asksThisWeek,
      can_ask_this_week: asksThisWeek === 0 && !asksWaiting.length,
      said_yes: of("post_ask", "approved").filter((r) => !rows.some((d) => d.scope === "event_post" &&
        String(d.created_at) > String(r.approved_at ?? ""))).slice(0, 1).map((r) => ({ id: r.id, about: r.body, notes: r.why })),
      draft: of("event_post", "pending").slice(0, 1).map((r) => ({ id: r.id, body: r.body, notes: r.why })),
    },
  };
}
