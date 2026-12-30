// Run with: node scripts/test-deck.mjs. Checks the weekly course deck rules on made-up data.
import assert from "node:assert/strict";
import {
  cardText, circleBelongs, courseGain, currentPick, deckCards, hoursLeft, isShortCourse, justFinished,
  lapsedPicks, pickCard, pickState, sessionsFor, DECK_SIZE,
} from "../app/src/lib/deck.ts";

const res = (id, o = {}) => ({ id, title: id, skill_id: "git", why: null, est_hours: 2, start_date: null,
  status: "suggested", resumed: false, ...o });
const ev = (skill_id, hours) => ({ id: Math.random().toString(), skill_id, kind: "course", occurred_on: "2026-11-02",
  title: "x", hours, finished: false, scope: "personal", people_helped: null, outcome: null, url: null });
const skill = (id, recipe = "learning", o = {}) => ({ id, name: id, roadmap_id: `r-${id}`, recipe, weights: null, targets: null, ...o });

// --- What counts as a deck course: 1 to 4 hours, tied to a skill. -----------------
assert.equal(isShortCourse(res("a", { est_hours: 1 })), true);
assert.equal(isShortCourse(res("a", { est_hours: 4 })), true);
assert.equal(isShortCourse(res("a", { est_hours: 0.5 })), false);
assert.equal(isShortCourse(res("a", { est_hours: 12 })), false);
assert.equal(isShortCourse(res("a", { est_hours: null })), false);
assert.equal(isShortCourse(res("a", { skill_id: null })), false);

// --- Card text: first line is what they'll learn, the rest is why. -------------------
assert.deepEqual(cardText("You'll learn: branches and pull requests\nWhy: every role ships through GitHub"),
  { learn: "branches and pull requests", why: "every role ships through GitHub" });
assert.deepEqual(cardText("Closes your Git gap."), { learn: null, why: "Closes your Git gap." });
assert.deepEqual(cardText(null), { learn: null, why: null });
assert.deepEqual(cardText("Branches\n\nFirst reason.\nSecond reason."), { learn: "Branches", why: "First reason. Second reason." });

// --- The gain is the progress the course's hours add, nothing self-rated. ----------
// A learning skill: courses are half of it, 20 h is enough. 2 h is a tenth of half: +5%.
let g = courseGain(skill("git"), [], 2);
assert.deepEqual(g, { before: 0, after: 5, gain: 5 });
// With a 5 h course target (a small skill), the same 2 h is worth +20%.
g = courseGain(skill("git", "learning", { targets: { course: 5 } }), [], 2);
assert.equal(g.gain, 20);
// On top of what they have: 4 h logged, 2 h more.
g = courseGain(skill("git", "learning", { targets: { course: 10 } }), [ev("git", 4)], 2);
assert.deepEqual(g, { before: 20, after: 30, gain: 10 });
// Course hours past "enough" add nothing: the card says +0%, honestly.
g = courseGain(skill("git"), [ev("git", 20)], 3);
assert.equal(g.gain, 0);
// A practice skill barely moves from a course.
assert.equal(courseGain(skill("git", "practice"), [], 4).gain, 2);
// Hours left once part of it is logged.
assert.equal(hoursLeft(4, 0), 4);
assert.equal(hoursLeft(4, 25), 3);
assert.equal(hoursLeft(4, 100), 0);

// --- The deck: suggested short courses, ranked by what they do for their roles. ------
const skills = [skill("git", "learning", { targets: { course: 10 } }), skill("sql", "learning", { targets: { course: 10 } }),
  skill("cloud", "learning", { targets: { course: 10 } }), { ...skill("soft"), roadmap_id: null }];
const roles = [{ id: "an", company: "Anthropic" }, { id: "pa", company: "Palantir" }, { id: "co", company: "Northwind" }];
const requirements = [
  { role_id: "an", roadmap_id: "r-git", min_progress: 40, weight: "must" },
  { role_id: "pa", roadmap_id: "r-git", min_progress: 40, weight: "must" },
  { role_id: "co", roadmap_id: "r-git", min_progress: 40, weight: "plus" },
  { role_id: "pa", roadmap_id: "r-sql", min_progress: 40, weight: "must" },
  { role_id: "an", roadmap_id: "r-cloud", min_progress: 30, weight: "plus" },
];
const input = (resources, evidence = []) => ({ resources, skills, evidence, roles, requirements });

let deck = deckCards(input([
  res("cloud-intro", { skill_id: "cloud", est_hours: 2 }),
  res("sql-basics", { skill_id: "sql", est_hours: 2 }),
  res("github-intro", { skill_id: "git", est_hours: 2, why: "You'll learn: pull requests\nWhy: all three roles ask for it" }),
  res("long", { skill_id: "git", est_hours: 30 }),             // too long: not a deck card
  res("picked", { skill_id: "git", status: "active" }),        // already picked: not in the deck
  res("no-skill", { skill_id: null }),
  res("orphan", { skill_id: "gone" }),                          // skill not on the map
]));
// Git helps three roles (two musts), SQL one must, Cloud one plus.
assert.deepEqual(deck.map((c) => c.resource.id), ["github-intro", "sql-basics", "cloud-intro"]);
assert.equal(deck[0].gain, 10);
assert.equal(deck[0].learn, "pull requests");
assert.deepEqual(deck[0].roles, ["Anthropic", "Palantir", "Northwind"]);
assert.deepEqual(deck[1].roles, ["Palantir"]);
assert.ok(deck[0].yield > deck[1].yield && deck[1].yield > deck[2].yield);

// Same skill, same roles: the bigger gain first, then the shorter course.
deck = deckCards(input([res("a-1h", { est_hours: 1 }), res("b-3h", { est_hours: 3 }), res("c-3h", { est_hours: 3 })]));
assert.deepEqual(deck.map((c) => c.resource.id), ["b-3h", "c-3h", "a-1h"]);

// A requirement they already meet no longer pulls a course up; the role still shows if no role is left open.
deck = deckCards(input([res("git2"), res("sql2", { skill_id: "sql" })], [ev("git", 10)]));
assert.deepEqual(deck.map((c) => c.resource.id), ["sql2", "git2"]);
assert.equal(deck[1].yield, 0);
assert.deepEqual(deck[1].roles, ["Anthropic", "Palantir", "Northwind"]);

// A skill with no role behind it still makes a fine card (they are never forced into one topic).
deck = deckCards(input([res("talk", { skill_id: "soft" })]));
assert.equal(deck.length, 1);
assert.deepEqual(deck[0].roles, []);

// Never more than six cards.
deck = deckCards(input(Array.from({ length: 9 }, (_, i) => res(`c${i}`))));
assert.equal(deck.length, DECK_SIZE);
assert.equal(deckCards(input([])).length, 0);

// The pinned card reads the same way for a picked course.
assert.equal(pickCard(res("p", { status: "active" }), input([])).gain, 10);
assert.equal(pickCard(res("p", { est_hours: 30 }), input([])), null);
// Half of it already logged (1 h of 2 in the evidence): only the hour left counts, 5% → 10%.
let half = pickCard(res("p", { status: "active" }), input([], [ev("git", 1)]), 50);
assert.deepEqual([half.hours, half.before, half.after], [1, 5, 10]);

// --- A pick's week: fresh, then asked, kept one more week, then it steps aside. ----
const picked = (o = {}) => res("pick", { status: "active", start_date: "2026-11-09", ...o });
assert.deepEqual(pickState(picked(), "2026-11-09"), { state: "fresh", day: 0, daysLeft: 7 });
assert.deepEqual(pickState(picked(), "2026-11-15"), { state: "fresh", day: 6, daysLeft: 1 });
assert.deepEqual(pickState(picked(), "2026-11-16"), { state: "ask", day: 7, daysLeft: 7 });
assert.equal(pickState(picked(), "2026-11-22").state, "ask");                    // unanswered: it keeps asking
assert.deepEqual(pickState(picked({ resumed: true }), "2026-11-16"), { state: "kept", day: 7, daysLeft: 7 });
assert.deepEqual(pickState(picked({ resumed: true }), "2026-11-22"), { state: "kept", day: 13, daysLeft: 1 });
assert.equal(pickState(picked({ resumed: true }), "2026-11-23").state, "over"); // one more week, then it drops
assert.equal(pickState(picked(), "2026-11-23").state, "over");                   // answered or not
assert.equal(pickState(picked({ resumed: true }), "2026-11-12").state, "fresh"); // the flag means nothing in week one
assert.equal(pickState(picked({ start_date: null }), "2026-11-30").state, "fresh");
assert.equal(pickState(picked({ start_date: "2026-12-01" }), "2026-11-30").day, 0); // a start in the future is day 0

// --- Which course is pinned. --------------------------------------------------------
const list = [
  res("old", { status: "active", start_date: "2026-10-01" }),          // stepped aside
  res("long", { status: "active", start_date: "2026-11-14", est_hours: 40 }), // a long course is not the week's pick
  res("this", { status: "active", start_date: "2026-11-10" }),
  res("earlier", { status: "committed", start_date: "2026-11-08" }),
  res("waiting", { status: "suggested" }),
  res("finished", { status: "done", start_date: "2026-11-11", updated_at: "2026-11-13T22:10:00Z" }),
  res("finished-long-ago", { status: "done", updated_at: "2026-10-01T10:00:00Z" }),
];
assert.equal(currentPick(list, "2026-11-15").id, "this");
assert.deepEqual(lapsedPicks(list, "2026-11-15").map((r) => r.id), ["old"]);
assert.equal(currentPick([list[0], list[4]], "2026-11-15"), null);   // only a lapsed pick: the deck comes back
assert.equal(currentPick([list[5]], "2026-11-15"), null);            // done: nothing pinned
assert.equal(justFinished(list, "2026-11-15").id, "finished");
assert.equal(justFinished(list, "2026-11-25"), null);                // a week later the deck stops mentioning it

// --- Sessions a week and the Today circle. ------------------------------------------
assert.deepEqual([1, 1.5, 2, 3.5, 4].map(sessionsFor), [1, 2, 2, 4, 4]);
const c = (resource_id) => ({ resource_id });
assert.equal(circleBelongs(c("this"), list, "2026-11-15"), true);
assert.equal(circleBelongs(c("old"), list, "2026-11-15"), false);       // stepped aside: no circle
assert.equal(circleBelongs(c("finished"), list, "2026-11-15"), false);  // done: no circle
assert.equal(circleBelongs(c("long"), list, "2026-11-15"), true);       // long courses are left alone
assert.equal(circleBelongs(c(null), list, "2026-11-15"), true);         // habits are left alone
assert.equal(circleBelongs(c("unknown"), list, "2026-11-15"), true);

console.log("deck: all checks passed");
