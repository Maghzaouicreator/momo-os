// Run with: node scripts/test-posts.mjs. Checks the LinkedIn post rules on made-up data.
import assert from "node:assert/strict";
import {
  askPrompt, draftInDecisions, draftNotes, eventState, firstLine, ideaText, isPostScope, labelled, lengthOf, nameList,
  nextWindow, postDecisions, postState, publishWindow, shareUrl, windowLabel, wordCount,
  IDEAS_SHOWN, LINKEDIN_FEED, SHARE_URL_MAX,
} from "../app/src/lib/posts.ts";

const TZ = "America/New_York";
const ctx = (today, time = "20:00") => ({ today, tz: TZ, now: Date.parse(`${today}T${time}:00-05:00`) });
const at = (day, time = "09:00") => `${day}T${time}:00-05:00`;
let n = 0;
const row = (scope, o = {}) => ({ id: `r${++n}`, scope, body: "x", why: null, status: "pending", approved_at: null,
  sent_at: null, release_at: null, created_at: at("2026-11-15"), updated_at: null, ...o });
const idea = (o = {}) => row("post_idea", o);
const post = (o = {}) => row("linkedin_post", o);
const ask = (o = {}) => row("post_ask", o);
const eventPost = (o = {}) => row("event_post", o);
const ids = (list) => list.map((r) => r.id);

// --- Scopes: posts are told apart from messages by scope. --------------------------
assert.equal(isPostScope("post_idea"), true);
assert.equal(isPostScope("linkedin_post"), true);
assert.equal(isPostScope("event_post"), true);
assert.equal(isPostScope("post_ask"), true);
assert.equal(isPostScope("coffee_chat"), false);
assert.equal(isPostScope("follow_up"), false);

// --- Card text: labelled lines in `why`. --------------------------------------------
assert.deepEqual(
  ideaText("Angle: what the first month of an agent pilot really looks like\nWhy now: you just finished one\nFrom: your Nov 12 check-in"),
  { angle: "what the first month of an agent pilot really looks like", whyNow: "you just finished one", from: "your Nov 12 check-in" });
assert.deepEqual(ideaText("A plain line is the angle."), { angle: "A plain line is the angle.", whyNow: null, from: null });
assert.deepEqual(ideaText(null), { angle: null, whyNow: null, from: null });
assert.deepEqual(ideaText("why now: lower case works\nSource: a voice note"), { angle: null, whyNow: "lower case works", from: "a voice note" });

let notes = draftNotes("Photo: you at the whiteboard, from the workshop\nCheck: \"a large bank\" could point to a client\nCheck: the 40% figure\nNames: Julien Roy, Sara Lee and Lea\nIdea: the pilot post");
assert.equal(notes.photo, "you at the whiteboard, from the workshop");
assert.deepEqual(notes.checks, ["\"a large bank\" could point to a client", "the 40% figure"]);
assert.deepEqual(notes.names, ["Julien Roy", "Sara Lee", "Lea"]);
assert.equal(notes.idea, "the pilot post");
assert.deepEqual(draftNotes(null), { photo: null, checks: [], names: [], idea: null, from: null });
assert.deepEqual(labelled("No label here\nPhoto: one").rest, ["No label here"]);
assert.equal(nameList([]), "");
assert.equal(nameList(["Julien"]), "Julien");
assert.equal(nameList(["Julien", "Sara"]), "Julien and Sara");
assert.equal(nameList(["Julien", "Sara", "Lea"]), "Julien, Sara and Lea");

// --- Length: 150 to 300 words a month, 60 to 120 for an event post. -----------------
const words = (k) => Array.from({ length: k }, () => "word").join(" ");
assert.equal(wordCount("  one two\n\nthree  "), 3);
assert.equal(wordCount(""), 0);
assert.deepEqual(lengthOf("linkedin_post", words(200)), { words: 200, min: 150, max: 300, fits: true });
assert.equal(lengthOf("linkedin_post", words(149)).fits, false);
assert.equal(lengthOf("linkedin_post", words(150)).fits, true);
assert.equal(lengthOf("linkedin_post", words(300)).fits, true);
assert.equal(lengthOf("linkedin_post", words(301)).fits, false);
assert.deepEqual(lengthOf("event_post", words(90)), { words: 90, min: 60, max: 120, fits: true });
assert.equal(lengthOf("event_post", words(121)).fits, false);
assert.equal(firstLine("\nThe hook.\n\nThe rest."), "The hook.");

// --- The post days: the second Tuesday and the Wednesday after it. ------------------
assert.deepEqual(publishWindow(2026, 11), { tue: "2026-11-10", wed: "2026-11-11" }); // Nov 1 is a Sunday
assert.deepEqual(publishWindow(2026, 12), { tue: "2026-12-08", wed: "2026-12-09" }); // Dec 1 is a Tuesday
assert.deepEqual(publishWindow(2026, 7), { tue: "2026-07-14", wed: "2026-07-15" });  // Jul 1 is a Wednesday
assert.deepEqual(publishWindow(2027, 1), { tue: "2027-01-12", wed: "2027-01-13" });
// Before or on this month's days, with nothing out yet: this month.
assert.deepEqual(nextWindow("2026-11-03", null), publishWindow(2026, 11));
assert.deepEqual(nextWindow("2026-11-11", null), publishWindow(2026, 11));
assert.deepEqual(nextWindow("2026-11-03", "2026-10-14"), publishWindow(2026, 11));
// Past them, or this month's post is already out: next month. No "late" state.
assert.deepEqual(nextWindow("2026-11-12", null), publishWindow(2026, 12));
assert.deepEqual(nextWindow("2026-11-10", "2026-11-10"), publishWindow(2026, 12));
assert.deepEqual(nextWindow("2026-12-20", "2026-12-08"), publishWindow(2027, 1));    // December rolls into January
assert.equal(windowLabel(publishWindow(2026, 12), "2026-11-20"), "Tue, Dec 8 or Wed, Dec 9");
assert.equal(windowLabel(publishWindow(2026, 12), "2026-12-08"), "Today or tomorrow");
assert.equal(windowLabel(publishWindow(2026, 12), "2026-12-09"), "Today");

// --- Ideas: three at a time, newest, oldest of them first. --------------------------
let rows = [
  idea({ id: "old", created_at: at("2026-11-01") }),            // more than 10 days: it left quietly
  idea({ id: "a", created_at: at("2026-11-08") }),
  idea({ id: "b", created_at: at("2026-11-15", "09:00") }),
  idea({ id: "c", created_at: at("2026-11-15", "09:01") }),
  idea({ id: "d", created_at: at("2026-11-15", "09:02") }),
  idea({ id: "held", release_at: at("2026-11-20") }),           // released later
  idea({ id: "no", status: "rejected" }),
  idea({ id: "later", status: "saved" }),
  row("coffee_chat", { id: "msg" }),                             // a message, not a post
];
let s = postState(rows, ctx("2026-11-15"));
assert.equal(s.stage, "ideas");
assert.equal(s.paused, false);
assert.deepEqual(ids(s.ideas), ["b", "c", "d"]);
assert.equal(s.ideas.length, IDEAS_SHOWN);
assert.deepEqual(ids(s.saved), ["later"]);
assert.deepEqual(postDecisions(rows, ctx("2026-11-15")).map((d) => `${d.kind}:${d.id}`), ["post-idea:b", "post-idea:c", "post-idea:d"]);

// --- Approving one pauses the weekly ideas. -----------------------------------------
rows = [
  idea({ id: "yes", status: "approved", approved_at: at("2026-11-15", "21:00") }),
  idea({ id: "b" }), idea({ id: "c" }),
];
s = postState(rows, ctx("2026-11-16"));
assert.equal(s.stage, "approved");
assert.equal(s.paused, true);
assert.equal(s.approvedIdea.id, "yes");
assert.deepEqual(s.ideas, []);
assert.deepEqual(postDecisions(rows, ctx("2026-11-16")), []);   // nothing to decide until the draft is there

// --- The draft: in Decisions when new, then it waits until the post days. -----------
rows = [...rows, post({ id: "draft", created_at: at("2026-11-22", "21:00"), updated_at: at("2026-11-22", "21:00") })];
s = postState(rows, ctx("2026-11-22", "22:00"));
assert.equal(s.stage, "draft");
assert.equal(s.draft.id, "draft");
assert.equal(s.paused, true);
assert.deepEqual(s.window, publishWindow(2026, 12));              // November's days have passed
assert.deepEqual(postDecisions(rows, ctx("2026-11-22", "22:00")).map((d) => d.kind), ["post-draft"]);
assert.equal(draftInDecisions(s.draft, s.window, ctx("2026-11-23")), true);   // still new
assert.equal(draftInDecisions(s.draft, s.window, ctx("2026-11-24")), false);  // waits in People
assert.equal(draftInDecisions(s.draft, s.window, ctx("2026-12-06")), false);
assert.equal(draftInDecisions(s.draft, s.window, ctx("2026-12-07")), true);   // the day before
assert.equal(draftInDecisions(s.draft, s.window, ctx("2026-12-08")), true);
assert.equal(draftInDecisions(s.draft, s.window, ctx("2026-12-09")), true);
// Claude changed it after they asked for a sharper opening: it comes back for a look.
const edited = { ...s.draft, updated_at: at("2026-11-30", "21:00") };
assert.equal(draftInDecisions(edited, s.window, ctx("2026-12-01")), true);
assert.equal(draftInDecisions(edited, s.window, ctx("2026-12-02")), false);
// A draft with no approved idea behind it (they asked for a post directly) pauses ideas too.
s = postState([post({ id: "direct" }), idea({ id: "b" })], ctx("2026-11-15"));
assert.equal(s.paused, true);
assert.deepEqual(s.ideas, []);

// --- Posted: ideas start again, for next month's post. ------------------------------
rows = [
  idea({ id: "yes", status: "approved", approved_at: at("2026-11-15", "21:00") }),
  post({ id: "draft", status: "sent", created_at: at("2026-11-22"), sent_at: at("2026-12-08", "08:30") }),
  idea({ id: "new1", created_at: at("2026-12-13") }),
];
s = postState(rows, ctx("2026-12-13"));
assert.equal(s.paused, false);
assert.equal(s.approvedIdea, null);                               // the approved idea is behind the post now
assert.equal(s.lastPostedOn, "2026-12-08");
assert.deepEqual(ids(s.ideas), ["new1"]);
assert.deepEqual(s.window, publishWindow(2027, 1));               // December's post is out
// A new approval after the post pauses again.
s = postState([...rows, idea({ id: "next", status: "approved", approved_at: at("2026-12-13", "21:00") })], ctx("2026-12-14"));
assert.equal(s.paused, true);
assert.equal(s.approvedIdea.id, "next");
// Nothing at all: quiet, with this month's days ahead.
s = postState([], ctx("2026-11-03"));
assert.equal(s.stage, "quiet");
assert.deepEqual(s.window, publishWindow(2026, 11));
// The day counts in their timezone: 11:30 pm in New York is still the 8th.
s = postState([post({ status: "sent", sent_at: "2026-12-09T04:30:00Z" })], ctx("2026-12-09"));
assert.equal(s.lastPostedOn, "2026-12-08");

// --- Event and meeting posts: asked the day after, one a week at most. --------------
// 2026-11-16 is a Monday.
rows = [ask({ id: "q", body: "the analytics meetup", created_at: at("2026-11-18", "07:00") })];
let e = eventState(rows, ctx("2026-11-18"));
assert.equal(e.ask.id, "q");
assert.equal(eventState(rows, ctx("2026-11-21")).ask.id, "q");
assert.equal(eventState(rows, ctx("2026-11-22")).ask, null);      // four days on, it stops asking
// Two waiting: the newer one.
e = eventState([...rows, ask({ id: "q2", created_at: at("2026-11-19", "07:00") })], ctx("2026-11-19"));
assert.equal(e.ask.id, "q2");
// Yes: it waits on what they tell Claude; no other question this week.
rows = [
  ask({ id: "q", body: "the analytics meetup", status: "approved", created_at: at("2026-11-18", "07:00"), approved_at: at("2026-11-18", "08:00") }),
  ask({ id: "q2", created_at: at("2026-11-20", "07:00") }),
];
e = eventState(rows, ctx("2026-11-20"));
assert.equal(e.accepted.id, "q");
assert.equal(e.ask, null);
assert.deepEqual(postDecisions(rows, ctx("2026-11-20")).map((d) => `${d.kind}:${d.id}`), ["post-ask:q"]);
// The short draft arrives: the yes is settled, the draft shows.
rows = [...rows, eventPost({ id: "short", created_at: at("2026-11-20", "21:00") })];
e = eventState(rows, ctx("2026-11-21"));
assert.equal(e.accepted, null);
assert.equal(e.draft.id, "short");
assert.equal(e.ask, null);
assert.deepEqual(postDecisions(rows, ctx("2026-11-21")).map((d) => `${d.kind}:${d.id}`), ["post-draft:short"]);
// Next week a new question can come, even though last week's short post went out.
rows = [eventPost({ id: "short", status: "sent", created_at: at("2026-11-20"), sent_at: at("2026-11-21") }),
  ask({ id: "q3", created_at: at("2026-11-24", "07:00") })];
assert.equal(eventState(rows, ctx("2026-11-24")).ask.id, "q3");
// "Not this one" is not a yes: another event the same week can still be asked.
rows = [ask({ id: "no", status: "rejected", created_at: at("2026-11-17") }), ask({ id: "q4", created_at: at("2026-11-19", "07:00") })];
assert.equal(eventState(rows, ctx("2026-11-19")).ask.id, "q4");
// An event post is on top of the month's post: it changes nothing there.
s = postState([eventPost({ status: "sent", sent_at: at("2026-11-21") }), idea({ id: "i", created_at: at("2026-11-22") })], ctx("2026-11-22"));
assert.equal(s.paused, false);
assert.equal(s.lastPostedOn, null);
assert.deepEqual(ids(s.ideas), ["i"]);

// --- Order in Decisions: the question, the short draft, the month's draft, ideas. ---
rows = [
  idea({ id: "i1", created_at: at("2026-11-22") }),
  eventPost({ id: "short", created_at: at("2026-11-22") }),
];
assert.deepEqual(postDecisions(rows, ctx("2026-11-22")).map((d) => d.id), ["short", "i1"]);

// --- Open in LinkedIn: the text rides in the link when it fits. ---------------------
let u = shareUrl("First line.\n\nSecond: 100% real & a #tag?");
assert.equal(u.prefilled, true);
assert.equal(u.url, `${LINKEDIN_FEED}?shareActive=true&text=First%20line.%0A%0ASecond%3A%20100%25%20real%20%26%20a%20%23tag%3F`);
assert.equal(new URL(u.url).searchParams.get("text"), "First line.\n\nSecond: 100% real & a #tag?");
assert.equal(new URL(u.url).hostname, "www.linkedin.com");
// A 300-word post fits.
u = shareUrl(words(300));
assert.equal(u.prefilled, true);
assert.ok(u.url.length <= SHARE_URL_MAX);
// Too long for a link: open the post box only; the text is on the clipboard.
u = shareUrl(words(2000));
assert.deepEqual(u, { url: `${LINKEDIN_FEED}?shareActive=true`, prefilled: false });
assert.deepEqual(shareUrl("   "), { url: `${LINKEDIN_FEED}?shareActive=true`, prefilled: false });
// Accents and curly quotes cost more in a link; the limit is on the link, not the text.
const accented = "é’".repeat(300);
assert.equal(shareUrl(accented).prefilled, false);
assert.equal(shareUrl("é’".repeat(100)).prefilled, true);

assert.ok(askPrompt("the analytics meetup").startsWith("LinkedIn post about the analytics meetup."));

// --- Saved for later and "Not this one": neither pauses ideas or shows in Decisions. --
{
  const t = ctx("2026-11-18");
  const saved = idea({ status: "saved", created_at: at("2026-11-15") });
  const passed = idea({ status: "rejected", created_at: at("2026-11-15") });
  const waiting = idea({ created_at: at("2026-11-15") });
  const s = postState([saved, passed, waiting], t);
  assert.equal(s.paused, false);
  assert.equal(s.stage, "ideas");
  assert.deepEqual(ids(s.ideas), [waiting.id]);
  assert.deepEqual(ids(s.saved), [saved.id]);
  assert.deepEqual(postDecisions([saved, passed], t), []);
  // A draft in Decisions is the same card kind whether it is the month's or a short one.
  const short = eventPost({ created_at: at("2026-11-18") });
  assert.deepEqual(postDecisions([short], t).map((d) => d.kind), ["post-draft"]);
}

// --- "Post about …?" written at the evening check-in waits for the next morning. ------
{
  const q = ask({ created_at: at("2026-11-18", "21:00"), release_at: at("2026-11-19", "08:00") });
  assert.equal(eventState([q], ctx("2026-11-18", "22:00")).ask, null);
  assert.equal(eventState([q], ctx("2026-11-19", "09:00")).ask?.id, q.id);
}

console.log("posts: all checks passed");
