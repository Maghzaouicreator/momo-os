// Run with: node scripts/test-news.mjs. Checks the daily AI news rules on made-up data:
// what Today shows (app/src/lib/news.ts) and what save_ai_news accepts (news_core.mjs).
import assert from "node:assert/strict";
import { cleanItems, hostOf, newsDay, newsFor, newsLabel, NEWS_MAX } from "../app/src/lib/news.ts";
import { newsSummary, planNews, recentItems, repeatSince, urlKey } from "../supabase/functions/_shared/news_core.mjs";

const item = (n, o = {}) => ({ headline: `Headline ${n}`, why: `Why ${n} matters. Second line.`, url: `https://example.com/${n}`, source: "Example", ...o });

// --- The day is their day, not UTC's. ------------------------------------------------
// 03:30 UTC on Nov 16 is still 10:30 pm on Nov 15 in New York.
assert.equal(newsDay("America/New_York", new Date("2026-11-16T03:30:00Z")), "2026-11-15");
// 11:30 UTC is 6:30 am in New York: the routine's hour, and already the 16th.
assert.equal(newsDay("America/New_York", new Date("2026-11-16T11:30:00Z")), "2026-11-16");

// --- What Today shows. --------------------------------------------------------------
// No row for today: the run didn't happen. Nothing, even if yesterday had a list.
assert.equal(newsFor([], "2026-11-15"), null);
assert.equal(newsFor([null], "2026-11-15"), null);
assert.equal(newsFor([{ day: "2026-11-14", items: [item(1)] }], "2026-11-15"), null);
// A row with an empty list: the run wrote "nothing major".
assert.deepEqual(newsFor([{ day: "2026-11-15", items: [] }], "2026-11-15"), { kind: "quiet" });
assert.equal(newsLabel({ kind: "quiet" }), "Nothing major today");
// A row with items: the count, in the order saved (most important first).
let n = newsFor([{ day: "2026-11-14", items: [item(9)] }, { day: "2026-11-15", items: [item(1), item(2), item(3), item(4)] }], "2026-11-15");
assert.equal(n.kind, "items");
assert.deepEqual(n.items.map((i) => i.headline), ["Headline 1", "Headline 2", "Headline 3", "Headline 4"]);
assert.equal(newsLabel(n), "AI news · 4");
assert.equal(newsLabel(null), null);
// Items saved but none usable is not a quiet day: say nothing.
assert.equal(newsFor([{ day: "2026-11-15", items: [{ headline: "", url: "x" }] }], "2026-11-15"), null);
assert.equal(newsFor([{ day: "2026-11-15", items: "oops" }], "2026-11-15"), null);

// --- Items: checked before they are shown. ------------------------------------------
assert.equal(NEWS_MAX, 5);
assert.equal(cleanItems([1, 2, 3, 4, 5, 6, 7].map((k) => item(k))).length, 5); // never more than five
assert.deepEqual(cleanItems([item(1, { url: "http://example.com/1" }), item(2, { url: "javascript:alert(1)" }), item(3, { headline: " " }), null, "x"]), []);
assert.equal(cleanItems([item(1, { source: "", url: "https://www.theverge.com/a" })])[0].source, "theverge.com");
assert.equal(cleanItems([item(1, { headline: "  Two\n lines  " })])[0].headline, "Two lines");
assert.equal(cleanItems([item(1, { why: undefined })])[0].why, ""); // a missing why still shows the headline
assert.equal(cleanItems("nope").length, 0);
assert.equal(hostOf("https://www.reuters.com/technology/x"), "reuters.com");
assert.equal(hostOf("not a link"), "");

// --- The connector: one story, one key. ---------------------------------------------
assert.equal(urlKey("https://www.Example.com/a/?utm_source=x&id=7#top"), "example.com/a?id=7");
assert.equal(urlKey("https://example.com/a"), urlKey("http://www.example.com/a/"));
assert.notEqual(urlKey("https://example.com/a?id=7"), urlKey("https://example.com/a?id=8"));
assert.equal(urlKey("mailto:a@b.c"), null);
assert.equal(urlKey("nope"), null);
assert.equal(repeatSince("2026-11-15"), "2026-11-01");

// --- The connector: what a morning's list may be. -----------------------------------
const rows = [
  { day: "2026-11-15", items: [item("today")] },
  { day: "2026-11-14", items: [item("old")] },
  { day: "2026-11-10", items: [] },
];
const recent = recentItems(rows, "2026-11-15");
assert.deepEqual(recent.map((r) => r.url), ["https://example.com/old"]); // the day being rewritten doesn't count
assert.equal(recentItems(rows, "").length, 2); // for reading: everything, newest first
assert.equal(recentItems(null, "x").length, 0);

// Five at most: six is refused outright, nothing is trimmed silently.
assert.throws(() => planNews({ items: [1, 2, 3, 4, 5, 6].map((k) => item(k)) }, []), /At most 5/);
// Either items or a quiet day, never both, never neither.
assert.throws(() => planNews({}, []), /quiet: true/);
assert.throws(() => planNews({ items: [] }, []), /quiet: true/);
assert.throws(() => planNews({ quiet: true, items: [item(1)] }, []), /quiet day has no items/);
assert.deepEqual(planNews({ quiet: true }, recent), { quiet: true, items: [], skipped: [] });
// Every part is needed, and the link must be https.
assert.throws(() => planNews({ items: [item(1, { why: " " })] }, []), /Item 1 is missing its why/);
assert.throws(() => planNews({ items: [item(1), item(2, { source: undefined })] }, []), /Item 2 is missing its source/);
assert.throws(() => planNews({ items: [item(1, { url: "http://example.com/1" })] }, []), /https/);
assert.throws(() => planNews({ items: [item(1, { why: "x".repeat(401) })] }, []), /why over/);
// Repeats from the last two weeks are left out and named; the rest keep their order.
let p = planNews({ items: [item(1), item("old", { url: "https://www.example.com/old/?utm_campaign=x" }), item(2)] }, recent);
assert.deepEqual(p.items.map((i) => i.headline), ["Headline 1", "Headline 2"]);
assert.deepEqual(p.skipped, [{ headline: "Headline old", url: "https://www.example.com/old/?utm_campaign=x", reason: "already shown on 2026-11-14" }]);
// The same link twice in one list is kept once.
p = planNews({ items: [item(1), item(1)] }, []);
assert.equal(p.items.length, 1);
assert.equal(p.skipped[0].reason, "twice in this list");
// Saving today's list again is not a repeat of itself.
assert.equal(planNews({ items: [item("today")] }, recent).items.length, 1);
// All repeats: nothing to save, and it is not a quiet day either (the tool writes nothing).
p = planNews({ items: [item("old")] }, recent);
assert.deepEqual([p.quiet, p.items.length, p.skipped.length], [false, 0, 1]);
// Text is tidied to one line each.
assert.equal(planNews({ items: [item(1, { headline: " A\n  B " })] }, []).items[0].headline, "A B");

assert.equal(newsSummary("2026-11-15", []), "AI news for 2026-11-15: nothing major");
assert.equal(newsSummary("2026-11-15", [item(1)]), "AI news for 2026-11-15: 1 item");
assert.equal(newsSummary("2026-11-15", [item(1), item(2)]), "AI news for 2026-11-15: 2 items");

// What the connector saves is exactly what the app shows.
p = planNews({ items: [item(1), item(2)] }, []);
n = newsFor([{ day: "2026-11-15", items: p.items }], "2026-11-15");
assert.deepEqual(n.items, p.items);

console.log("AI news rules: all checks passed");
