// LinkedIn posts. Pure functions, no I/O.
//
// Everything lives in the drafts table, told apart by scope:
// - "post_idea": one idea for the month's post. body = the one-line hook; why = labelled
//   lines Claude writes ("Angle: …", "Why now: …", "From: …"). pending → approved,
//   saved (for later) or rejected ("Not this one", which Claude learns from).
// - "linkedin_post": the month's draft, 150 to 300 words. body = the full text; why =
//   labelled lines ("Photo: …", "Check: …", "Names: …", "Idea: …"). pending → sent
//   when they tap Posted. They post it themselves; nothing is ever posted for them.
// - "post_ask": the day after an AI event or a catch-up, "Post about …?".
//   body = the event or meeting; why = "From: …", "Names: …". pending → approved or rejected.
// - "event_post": the short draft that follows a yes, 60 to 120 words. Same card as the month's draft.
//
// Weekly ideas pause from the moment they approve one until that post is published.

import { addDays, daysBetween, localDate, weekdayIndex } from "./time.ts";

export const IDEA = "post_idea";
export const ASK = "post_ask";
export const POST = "linkedin_post";
export const EVENT_POST = "event_post";
export const POST_SCOPES = [IDEA, ASK, POST, EVENT_POST];
export const isPostScope = (scope: string) => POST_SCOPES.includes(scope);

export const IDEAS_SHOWN = 3;
/** An idea they haven't answered leaves Decisions quietly after this many days. */
export const IDEA_FRESH_DAYS = 10;
/** "Post about …?" is asked the day after; it stops asking after this many days. */
export const ASK_FRESH_DAYS = 3;
/** A new or changed draft shows in Decisions for this many days, then waits in People until the post days. */
export const DRAFT_NEW_DAYS = 2;

export interface PostRow {
  id: string;
  scope: string;
  body: string;
  why: string | null;
  status: "pending" | "approved" | "sent" | "rejected" | "saved";
  approved_at: string | null;
  sent_at?: string | null;
  release_at: string | null;
  created_at: string;
  updated_at?: string | null;
}

/** When it is: today's date in their timezone, the timezone, and the clock (ms). */
export interface Ctx { today: string; tz: string; now: number }

const dayOf = (iso: string | null | undefined, tz: string) => (iso ? localDate(tz, new Date(iso)) : null);

// ---------------------------------------------------------------------------
// Card text: Claude writes labelled lines in `why`.
// ---------------------------------------------------------------------------

/** "Label: value" lines by lower-case label; lines without a label are kept in `rest`. */
export function labelled(why: string | null): { fields: Record<string, string[]>; rest: string[] } {
  const fields: Record<string, string[]> = {};
  const rest: string[] = [];
  for (const line of (why ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^([A-Za-z][A-Za-z ]{1,14}):\s*(.+)$/);
    if (m) (fields[m[1].trim().toLowerCase()] ??= []).push(m[2].trim());
    else rest.push(line);
  }
  return { fields, rest };
}

/** An idea card: the angle, why now, and where it came from. A plain line is the angle. */
export function ideaText(why: string | null): { angle: string | null; whyNow: string | null; from: string | null } {
  const { fields, rest } = labelled(why);
  return {
    angle: fields.angle?.[0] ?? rest[0] ?? null,
    whyNow: fields["why now"]?.[0] ?? null,
    from: fields.from?.[0] ?? fields.source?.[0] ?? null,
  };
}

/** A draft's notes: the kind of real photo that fits, anything the self-check flagged, people it names. */
export function draftNotes(why: string | null): { photo: string | null; checks: string[]; names: string[]; idea: string | null; from: string | null } {
  const { fields } = labelled(why);
  return {
    photo: fields.photo?.[0] ?? null,
    checks: fields.check ?? [],
    names: (fields.names ?? []).flatMap((n) => n.split(/,| and /)).map((n) => n.trim()).filter(Boolean),
    idea: fields.idea?.[0] ?? null,
    from: fields.from?.[0] ?? null,
  };
}

/** "Julien", "Julien and Sara", "Julien, Sara and Lea". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Length: 150 to 300 words for the month's post, 60 to 120 for an event post.
// ---------------------------------------------------------------------------

export const WORDS: Record<string, { min: number; max: number }> = {
  [POST]: { min: 150, max: 300 },
  [EVENT_POST]: { min: 60, max: 120 },
};

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export function lengthOf(scope: string, body: string): { words: number; min: number; max: number; fits: boolean } {
  const { min, max } = WORDS[scope] ?? WORDS[POST];
  const words = wordCount(body);
  return { words, min, max, fits: words >= min && words <= max };
}

/** The first line of a post: what people see before "see more". */
export const firstLine = (body: string) => body.trim().split(/\r?\n/)[0]?.trim() ?? "";

// ---------------------------------------------------------------------------
// The post days: Tuesday or Wednesday of the month's second week.
// ---------------------------------------------------------------------------

/** The month's second Tuesday and the Wednesday after it. month is 1 to 12. */
export function publishWindow(year: number, month: number): { tue: string; wed: string } {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const firstTue = addDays(first, (1 - weekdayIndex(first) + 7) % 7);
  const tue = addDays(firstTue, 7);
  return { tue, wed: addDays(tue, 1) };
}

/**
 * The next post days. This month's, unless they have passed or this month's post is
 * already out; then next month's. Never a "late" state: the days simply move on.
 */
export function nextWindow(today: string, lastPostedOn: string | null): { tue: string; wed: string } {
  const [y, m] = today.split("-").map(Number);
  const w = publishWindow(y, m);
  const postedThisMonth = !!lastPostedOn && lastPostedOn.slice(0, 7) === today.slice(0, 7);
  if (today <= w.wed && !postedThisMonth) return w;
  return m === 12 ? publishWindow(y + 1, 1) : publishWindow(y, m + 1);
}

const short = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`));

/** "Today or tomorrow", "Today", or "Tue, Dec 8 or Wed, Dec 9". */
export function windowLabel(w: { tue: string; wed: string }, today: string): string {
  if (today === w.tue) return "Today or tomorrow";
  if (today === w.wed) return "Today";
  return `${short(w.tue)} or ${short(w.wed)}`;
}

// ---------------------------------------------------------------------------
// Where the month's post stands.
// ---------------------------------------------------------------------------

export type Stage =
  | "quiet"     // nothing waiting: ideas come at the next check-in
  | "ideas"     // ideas are waiting in Decisions
  | "approved"  // they approved an idea; Claude writes the draft at the next check-in
  | "draft";    // the draft is ready; they post it on the post days

export interface PostState<R extends PostRow = PostRow> {
  stage: Stage;
  /** Weekly ideas are paused: an idea is approved (or a draft is waiting) and not published yet. */
  paused: boolean;
  ideas: R[];
  approvedIdea: R | null;
  draft: R | null;
  saved: R[];
  lastPosted: R | null;
  lastPostedOn: string | null;
  window: { tue: string; wed: string };
}

const newest = <R extends PostRow>(rows: R[], key: (r: R) => string | null | undefined) =>
  [...rows].sort((a, b) => (key(b) ?? "").localeCompare(key(a) ?? ""));

export function postState<R extends PostRow>(rows: R[], ctx: Ctx): PostState<R> {
  const posted = newest(rows.filter((r) => r.scope === POST && r.status === "sent"), (r) => r.sent_at ?? r.created_at);
  const lastPosted = posted[0] ?? null;
  const lastAt = lastPosted ? lastPosted.sent_at ?? lastPosted.created_at : null;
  const lastPostedOn = dayOf(lastAt, ctx.tz);

  const draft = newest(rows.filter((r) => r.scope === POST && r.status === "pending"), (r) => r.created_at)[0] ?? null;
  // An approved idea counts until a post goes out after it.
  const approvedIdea = newest(
    rows.filter((r) => r.scope === IDEA && r.status === "approved" && (!lastAt || (r.approved_at ?? r.created_at) > lastAt)),
    (r) => r.approved_at ?? r.created_at,
  )[0] ?? null;
  const paused = !!draft || !!approvedIdea;

  const fresh = rows.filter((r) =>
    r.scope === IDEA && r.status === "pending" &&
    (!r.release_at || Date.parse(r.release_at) <= ctx.now) &&
    daysBetween(dayOf(r.created_at, ctx.tz)!, ctx.today) <= IDEA_FRESH_DAYS);
  const ideas = paused ? [] : newest(fresh, (r) => r.created_at).slice(0, IDEAS_SHOWN).reverse();

  return {
    stage: draft ? "draft" : approvedIdea ? "approved" : ideas.length ? "ideas" : "quiet",
    paused, ideas, approvedIdea, draft,
    saved: newest(rows.filter((r) => r.scope === IDEA && r.status === "saved"), (r) => r.created_at),
    lastPosted, lastPostedOn,
    window: nextWindow(ctx.today, lastPostedOn),
  };
}

/**
 * Whether the month's draft is a card in Decisions today: when it is new or Claude just
 * changed it, and from the day before the post days. In between it waits in People.
 */
export function draftInDecisions(draft: PostRow, window: { tue: string; wed: string }, ctx: Ctx): boolean {
  const touched = dayOf(draft.updated_at ?? draft.created_at, ctx.tz)!;
  if (daysBetween(touched, ctx.today) < DRAFT_NEW_DAYS) return true;
  return ctx.today >= addDays(window.tue, -1) && ctx.today <= window.wed;
}

// ---------------------------------------------------------------------------
// Event and meeting posts: one a week at most, on top of the month's post.
// ---------------------------------------------------------------------------

export interface EventState<R extends PostRow = PostRow> {
  /** "Post about …?" to show now. */
  ask: R | null;
  /** They said yes; Claude needs to hear what they saw before it can write. */
  accepted: R | null;
  /** The short draft, ready. */
  draft: R | null;
}

const mondayOf = (day: string) => addDays(day, -weekdayIndex(day));

export function eventState<R extends PostRow>(rows: R[], ctx: Ctx): EventState<R> {
  const monday = mondayOf(ctx.today);
  const thisWeek = (iso: string | null | undefined) => { const d = dayOf(iso, ctx.tz); return !!d && d >= monday; };
  const freshFor = (iso: string | null | undefined) => {
    const d = dayOf(iso, ctx.tz);
    return !!d && daysBetween(d, ctx.today) <= ASK_FRESH_DAYS;
  };

  const drafts = newest(rows.filter((r) => r.scope === EVENT_POST), (r) => r.created_at);
  const draft = drafts.find((r) => r.status === "pending") ?? null;
  const said = newest(rows.filter((r) => r.scope === ASK && r.status === "approved"), (r) => r.approved_at);
  // Yes still waits on Claude when no short draft was written since.
  const accepted = said.find((r) => freshFor(r.approved_at) && !drafts.some((d) => d.created_at > (r.approved_at ?? ""))) ?? null;

  // One a week: a yes or a short draft this week means no new question until Monday.
  const usedThisWeek = said.some((r) => thisWeek(r.approved_at)) || drafts.some((r) => thisWeek(r.created_at));
  const ask = usedThisWeek ? null
    // Claude writes it at the evening check-in with release_at the next morning: asked "the day after".
    : newest(rows.filter((r) => r.scope === ASK && r.status === "pending" && freshFor(r.created_at) &&
      (!r.release_at || Date.parse(r.release_at) <= ctx.now)), (r) => r.created_at)[0] ?? null;

  return { ask, accepted, draft };
}

// ---------------------------------------------------------------------------
// Which cards show in Decisions, in order.
// ---------------------------------------------------------------------------

export type PostDecision<R extends PostRow = PostRow> =
  | { kind: "post-ask"; id: string; draft: R }
  | { kind: "post-draft"; id: string; draft: R }
  | { kind: "post-idea"; id: string; draft: R };

export function postDecisions<R extends PostRow>(rows: R[], ctx: Ctx): PostDecision<R>[] {
  const month = postState(rows, ctx);
  const event = eventState(rows, ctx);
  const out: PostDecision<R>[] = [];
  const asked = event.ask ?? event.accepted;
  if (asked) out.push({ kind: "post-ask", id: asked.id, draft: asked });
  if (event.draft) out.push({ kind: "post-draft", id: event.draft.id, draft: event.draft });
  if (month.draft && draftInDecisions(month.draft, month.window, ctx)) {
    out.push({ kind: "post-draft", id: month.draft.id, draft: month.draft });
  }
  for (const idea of month.ideas) out.push({ kind: "post-idea", id: idea.id, draft: idea });
  return out;
}

// ---------------------------------------------------------------------------
// Open in LinkedIn: the post box, with the text already in it when it fits in a link.
// ---------------------------------------------------------------------------

export const LINKEDIN_FEED = "https://www.linkedin.com/feed/";
/** Past this, a link is no longer safe to hand to a browser and a server: copy and paste instead. */
export const SHARE_URL_MAX = 4000;

/**
 * LinkedIn's post box opens from the feed with ?shareActive=true, and takes the text in
 * &text=. The parameter is not documented by LinkedIn, so the text is always copied too:
 * `prefilled` false means the link only opens the box and they paste.
 */
export function shareUrl(text: string): { url: string; prefilled: boolean } {
  const open = `${LINKEDIN_FEED}?shareActive=true`;
  const body = text.trim();
  if (!body) return { url: open, prefilled: false };
  const url = `${open}&text=${encodeURIComponent(body)}`;
  return url.length <= SHARE_URL_MAX ? { url, prefilled: true } : { url: open, prefilled: false };
}

/** What they tell Claude after "yes" to an event or meeting post. */
export function askPrompt(what: string): string {
  return `LinkedIn post about ${what}. Here's what I saw or talked about, who I met, and my one takeaway: `;
}
