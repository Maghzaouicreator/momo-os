// Run with: node scripts/test-proactive.mjs. Checks the stuck ladder and the placement rules.
import assert from "node:assert/strict";
import { ageLabel, firstStepOf, hasHelp, isWaiting, ladderLevels, levelOf, liveProposal, nudgeOf, stuckTasks, topStuck, LADDER } from "../app/src/lib/stuck.ts";
import { LADDER as DB_LADDER, levelOf as dbLevelOf } from "../supabase/functions/_shared/ladder.ts";
import { dayKind, hhmm, pickSlots, placementPlan } from "../supabase/functions/_shared/placement.ts";

const tz = "America/New_York";
const task = (o = {}) => ({
  id: Math.random().toString(), title: "T", notes: null, due_at: null, priority: 2, status: "open", snooze_count: 0,
  snoozed_until: null, last_progress_at: null, completed_at: null, created_at: "2026-10-01T12:00:00Z", goal_id: null,
  private: false, is_private: false, display_title: "T", help_level: null, first_step: null, claude_prompt: null,
  claude_steps: null, blocked_on: null, blocked_until: null, hard_deadline: false, nudge: null, nudge_at: null,
  proposed_slot: null, proposed_at: null, placed_at: null, place_declined_count: 0, ...o,
});
const due = (date) => `${date}T15:00:00Z`; // 10-11am New York: the same local date

// --- Ladder: 1, 2, 7 and 14 days after the due day; no 4-day step ---
assert.equal(levelOf(0), null);
assert.equal(levelOf(1), "missed");
assert.equal(levelOf(2), "smaller");
assert.equal(levelOf(3), "smaller");
assert.equal(levelOf(4), "smaller"); // no step at 4
assert.equal(levelOf(6), "smaller");
assert.equal(levelOf(7), "decide");
assert.equal(levelOf(13), "decide");
assert.equal(levelOf(14), "final");
assert.equal(levelOf(-1), null);
assert.equal(levelOf(-2), null); // heads-up only for hard deadlines
assert.equal(levelOf(-2, true), "heads_up");
assert.equal(levelOf(-3, true), null);
assert.equal(ageLabel({ level: "smaller", age: 3 }), "3 days ago");
assert.equal(ageLabel({ level: "missed", age: 1 }), "Yesterday");
assert.equal(ageLabel({ level: "heads_up", age: -1 }), "Due tomorrow");
assert.equal(LADDER.skipAfter, 15);

// --- Which to-dos are stuck ---
const today = "2026-11-10";
const ts = [
  task({ id: "a", due_at: due("2026-11-09") }),             // 1 day
  task({ id: "b", due_at: due("2026-11-08") }),             // 2 days
  task({ id: "c", due_at: due("2026-11-03") }),             // 7 days
  task({ id: "d", due_at: due("2026-10-27") }),             // 14 days
  task({ id: "e" }),                                         // undated: placed, not laddered
  task({ id: "f", due_at: due("2026-11-01"), blocked_on: "Jonah" }), // waiting: paused
  task({ id: "g", due_at: due("2026-11-01"), status: "done" }),
  task({ id: "h", due_at: due("2026-11-12"), hard_deadline: true }), // heads-up in 2 days
  task({ id: "i", due_at: due("2026-11-12") }),             // not a hard deadline: quiet
];
const stuck = stuckTasks(ts, tz, today);
assert.deepEqual(stuck.map((s) => s.task.id), ["d", "c", "b", "a", "h"]); // furthest first
assert.deepEqual(stuck.map((s) => s.level), ["final", "decide", "smaller", "missed", "heads_up"]);
// Two reserved slots: day 2 and beyond, furthest first; day 1 and heads-ups are not reserved... heads-ups are.
assert.deepEqual(topStuck(stuck).map((s) => s.task.id), ["d", "c"]);
assert.equal(topStuck(stuck.slice(2)).length, 2); // b (smaller) and h (heads-up)

// A waiting to-do comes back once its date passes.
assert.equal(isWaiting(task({ blocked_on: "Jonah", blocked_until: "2026-11-09" }), today), false);
assert.equal(isWaiting(task({ blocked_on: "Jonah", blocked_until: "2026-11-12" }), today), true);
assert.equal(isWaiting(task({ blocked_on: "Jonah" }), today), true);

// Snoozed to-dos don't show.
assert.equal(stuckTasks([task({ due_at: due("2026-11-01"), snoozed_until: new Date(Date.now() + 3600_000).toISOString() })], tz, today).length, 0);

// The ladder in app and database agree: every age from 0 to 20.
assert.deepEqual(ladderLevels(20).map((l) => l ?? "-").join(","), Array.from({ length: 21 }, (_, i) => levelOf(i) ?? "-").join(","));

// --- First step, help, nudge, proposals ---
assert.match(firstStepOf(task()), /two minutes/);
assert.equal(firstStepOf(task({ first_step: " Open the airline site " })), "Open the airline site");
assert.equal(hasHelp(task({ help_level: "claude_helps", claude_prompt: "Draft…" })), true);
assert.equal(hasHelp(task({ help_level: "you", claude_prompt: "Draft…" })), false);
assert.equal(hasHelp(task({ help_level: "claude_does" })), false); // nothing to copy
const now = Date.now();
assert.equal(nudgeOf(task({ nudge: "Python would help", nudge_at: new Date(now - 86_400_000).toISOString() }), now), "Python would help");
assert.equal(nudgeOf(task({ nudge: "old", nudge_at: new Date(now - 5 * 86_400_000).toISOString() }), now), null);
assert.equal(nudgeOf(task({ nudge: "no date" }), now), null);
const slot = new Date(now + 20 * 3600_000).toISOString();
assert.equal(liveProposal(task({ proposed_slot: slot, proposed_at: new Date(now - 3600_000).toISOString() }), now), true);
assert.equal(liveProposal(task({ proposed_slot: slot, proposed_at: new Date(now - 40 * 3600_000).toISOString() }), now), false); // expired
assert.equal(liveProposal(task({ proposed_slot: new Date(now - 1000).toISOString(), proposed_at: new Date(now - 3600_000).toISOString() }), now), false); // slot passed

// --- Placement: day kinds ---
const ev = (s, e) => ({ start: s * 60, end: e * 60 });
assert.equal(dayKind({ weekday: 2, events: [], priorities: 1 }), "free");
assert.equal(dayKind({ weekday: 2, events: [ev(9, 10), ev(12, 13)], priorities: 2 }), "normal");
assert.equal(dayKind({ weekday: 2, events: [ev(9, 10), ev(12, 13), ev(15, 16)], priorities: 0 }), "heavy"); // more than two events
assert.equal(dayKind({ weekday: 2, events: [], priorities: 3 }), "heavy");

// Free weekday: 6 pm to 10 pm, up to 3.
let plan = placementPlan({ weekday: 2, events: [], priorities: 0 });
assert.equal(plan.kind, "free");
assert.equal(plan.max, 3);
assert.deepEqual(plan.windows, [{ start: 18 * 60, end: 22 * 60 }]);
let slots = pickSlots(plan, [30, 30, 30, 30]);
assert.equal(slots.length, 3); // never more than 3
assert.deepEqual(slots.map((s) => hhmm(s.start)), ["18:00", "18:40", "19:20"]);

// Normal day: one only, and an event at 6:30 pm keeps an hour clear on each side.
plan = placementPlan({ weekday: 2, events: [ev(18.5, 19.5)], priorities: 2 });
assert.equal(plan.kind, "normal");
assert.equal(plan.max, 1);
assert.deepEqual(plan.windows, [{ start: 20.5 * 60, end: 22 * 60 }]); // 17:30 to 20:30 is blocked
assert.equal(pickSlots(plan, [45, 45]).length, 1);

// Heavy day: only tiny ones, 10 minutes, still possible in a short gap.
plan = placementPlan({ weekday: 2, events: [ev(9, 10), ev(12, 13), ev(18.25, 20)], priorities: 1 });
assert.equal(plan.kind, "heavy");
assert.equal(plan.tinyOnly, true);
slots = pickSlots(plan, [45, 30]);
assert.ok(slots.every((s) => s.minutes === 10));
assert.ok(slots.length >= 1 && slots.length <= 2);

// Weekend: mornings, not evenings.
plan = placementPlan({ weekday: 6, events: [], priorities: 0 });
assert.deepEqual(plan.windows, [{ start: 8 * 60, end: 12 * 60 }]);

// A window shorter than the to-do doesn't fit it.
plan = placementPlan({ weekday: 2, events: [ev(19, 20)], priorities: 2 }); // 18:00-18:00 and 21:00-22:00 -> only 21:00 (60 min)
assert.deepEqual(plan.windows, [{ start: 21 * 60, end: 22 * 60 }]);
assert.equal(pickSlots(plan, [90]).length, 0);

// Claude's tools use the same ladder as the app, hard deadlines included.
assert.deepEqual(DB_LADDER, LADDER);
for (let age = -5; age <= 20; age++) {
  assert.equal(dbLevelOf(age), levelOf(age), `age ${age}`);
  assert.equal(dbLevelOf(age, true), levelOf(age, true), `age ${age} hard`);
}

console.log("proactive tasks: ok");
