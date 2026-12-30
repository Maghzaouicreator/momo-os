// Run with: node scripts/test-watch.mjs. Checks the Suggested row rules on made-up data.
import assert from "node:assert/strict";
import { agoLabel, isFresh, isWatchItem, kindOf, minutesOf, sourceOf, watchRow, watchText, youtubeId, ROW_SIZE } from "../app/src/lib/watch.ts";
import { deckCards, isShortCourse } from "../app/src/lib/deck.ts";

const today = "2026-11-15";
const item = (id, o = {}) => ({ id, title: id, source: "youtube", url: `https://www.youtube.com/watch?v=abcdefghijk`, why: "Worth it.",
  est_hours: 0.4, start_date: "2026-11-01", status: "suggested", provider: "Anthropic", skill_id: null, resumed: false, ...o });

// --- What counts: under an hour. A deck course (1 to 4 h) and a long pick never do. ---
assert.equal(isWatchItem({ est_hours: 0.4 }), true);
assert.equal(isWatchItem({ est_hours: 0.98 }), true);
assert.equal(isWatchItem({ est_hours: 1 }), false);
assert.equal(isWatchItem({ est_hours: 12 }), false);
assert.equal(isWatchItem({ est_hours: 0 }), false);
assert.equal(isWatchItem({ est_hours: null }), false);
// And the other way round: a watch item is never a deck card, even tied to a skill.
assert.equal(isShortCourse({ skill_id: "git", est_hours: 0.4 }), false);
assert.deepEqual(deckCards({ resources: [item("a", { skill_id: "git" })], evidence: [], roles: [], requirements: [],
  skills: [{ id: "git", name: "git", roadmap_id: null, recipe: "learning", weights: null, targets: null }] }), []);

// --- Minutes from the hours Claude saved. -------------------------------------------
assert.equal(minutesOf(0.4), 24);
assert.equal(minutesOf(0.42), 25);
assert.equal(minutesOf(0.75), 45);
assert.equal(minutesOf(0.005), 1);

// --- Fresh: published in the last 90 days. ------------------------------------------
assert.equal(isFresh({ start_date: "2026-11-15" }, today), true);
assert.equal(isFresh({ start_date: "2026-08-17" }, today), true); // day 90
assert.equal(isFresh({ start_date: "2026-08-16" }, today), false); // day 91
// No publish date: the day it was added stands in. Nothing at all: it stays.
assert.equal(isFresh({ start_date: null, created_at: "2026-11-10T03:00:00Z" }, today), true);
assert.equal(isFresh({ start_date: null, created_at: "2026-05-01T03:00:00Z" }, today), false);
assert.equal(isFresh({ start_date: null }, today), true);

// --- YouTube ids, for the thumbnail. ------------------------------------------------
assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=120s"), "dQw4w9WgXcQ");
assert.equal(youtubeId("https://youtu.be/dQw4w9WgXcQ?si=x"), "dQw4w9WgXcQ");
assert.equal(youtubeId("https://m.youtube.com/live/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
assert.equal(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
assert.equal(youtubeId("https://www.youtube.com/@AnthropicAI"), null);
assert.equal(youtubeId("https://www.anthropic.com/research/x"), null);
assert.equal(youtubeId("https://notyoutube.com/watch?v=dQw4w9WgXcQ"), null);
assert.equal(youtubeId("not a link"), null);
assert.equal(youtubeId(null), null);

// --- Card text: one why line, and an optional preview image line. -------------------
assert.deepEqual(watchText("Shows how features are found.\nImage: https://cdn.example.com/a.png"),
  { why: "Shows how features are found.", image: "https://cdn.example.com/a.png" });
assert.deepEqual(watchText("Why: one line only"), { why: "one line only", image: null });
assert.deepEqual(watchText("image: http://insecure.example.com/a.png\nStill worth it"), { why: "Still worth it", image: null });
assert.deepEqual(watchText("Image: javascript:alert(1)\nFine"), { why: "Fine", image: null });
assert.deepEqual(watchText(null), { why: null, image: null });

// --- Kind and source. ---------------------------------------------------------------
assert.equal(kindOf(item("a")), "Talk");
assert.equal(kindOf(item("a", { source: "other", url: "https://arxiv.org/abs/2610.01234" })), "Paper");
assert.equal(kindOf(item("a", { source: "blog", url: "https://www.anthropic.com/engineering/x" })), "Article");
assert.equal(sourceOf({ provider: " AI Engineer ", url: null }), "AI Engineer");
assert.equal(sourceOf({ provider: null, url: "https://www.anthropic.com/research/x" }), "anthropic.com");
assert.equal(sourceOf({ provider: null, url: null }), "The web");

// --- The row. -----------------------------------------------------------------------
const rows = [
  item("old", { start_date: "2026-06-01" }),                       // older than 90 days
  item("seen", { status: "done" }),                                 // they tapped Seen
  item("nope", { status: "rejected" }),                             // Not for me
  item("course", { est_hours: 2, skill_id: "git" }),               // a deck course
  item("long", { est_hours: 20 }),                                  // a long suggestion
  item("nolink", { url: null }),                                    // nothing to open
  item("a", { start_date: "2026-11-10" }),
  item("b", { start_date: "2026-11-12", provider: "OpenAI" }),
  item("c", { start_date: "2026-10-01", source: "blog", url: "https://www.anthropic.com/research/c", why: "Good.\nImage: https://cdn.example.com/c.png" }),
];
let row = watchRow(rows, today);
assert.deepEqual(row.map((c) => c.resource.id), ["b", "a", "c"]); // newest first, the rest filtered out
assert.equal(row[0].image, "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
assert.equal(row[0].verb, "watch");
assert.equal(row[2].image, "https://cdn.example.com/c.png");
assert.equal(row[2].verb, "read");
assert.equal(row[2].kind, "Article");
assert.equal(row[2].why, "Good.");
// An article with no saved image has none: the card shows its soft tile.
assert.equal(watchRow([item("x", { source: "blog", url: "https://example.com/x" })], today)[0].image, null);

// At most six, the newest ones.
row = watchRow(Array.from({ length: 9 }, (_, i) => item(`n${i}`, { start_date: `2026-11-0${i + 1}`, provider: `p${i}` })), today);
assert.equal(row.length, ROW_SIZE);
assert.equal(row[0].resource.id, "n8");
assert.equal(row.at(-1).resource.id, "n3");

// The same source twice in a row is spread apart when something else is waiting.
row = watchRow([
  item("a1", { start_date: "2026-11-14" }), item("a2", { start_date: "2026-11-13" }), item("a3", { start_date: "2026-11-12" }),
  item("o1", { start_date: "2026-11-11", provider: "OpenAI" }), item("d1", { start_date: "2026-11-10", provider: "DeepMind" }),
], today);
assert.deepEqual(row.map((c) => c.resource.id), ["a1", "o1", "a2", "d1", "a3"]);
// All from one source: nothing to spread, the order stays.
assert.deepEqual(watchRow([item("a1", { start_date: "2026-11-14" }), item("a2", { start_date: "2026-11-13" })], today).map((c) => c.resource.id), ["a1", "a2"]);

// --- How recent, in plain words. ----------------------------------------------------
assert.equal(agoLabel("2026-11-15", today), "today");
assert.equal(agoLabel("2026-11-14", today), "yesterday");
assert.equal(agoLabel("2026-11-09", today), "6 days ago");
assert.equal(agoLabel("2026-10-25", today), "3 weeks ago");
assert.equal(agoLabel("2026-08-20", today), "3 months ago");
assert.equal(agoLabel(null, today), null);

console.log("watch: all checks passed");
