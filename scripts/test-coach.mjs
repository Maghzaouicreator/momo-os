// Unit test for Momo's rules: the 6-week window, how commitments are summed up for
// coaching, Momo's history, which date an insight lands on, and the tone guard.
//   node scripts/test-coach.mjs

import assert from "node:assert/strict";
import { appUse, cleanLearning,
  cleanInsight, coachWindow, commitmentPatterns, insightDate, insightHistory,
} from "../supabase/functions/_shared/coach_core.mjs";

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

test("Momo reads 6 weeks back, and the calendar two weeks either side", () => {
  assert.deepEqual(coachWindow("2026-11-07"), {
    since: "2026-09-26",
    calendar_from: "2026-10-24",
    calendar_to: "2026-11-21",
  });
});

test("commitments are summed up with skip reasons and their dates", () => {
  const commitments = [
    { id: "gym", title: "Go to the gym", goal_id: "g1" },
    { id: "dad", title: "Time with Dad", goal_id: "g2" },
    { id: "idle", title: "Read 20 min", goal_id: null },
  ];
  const occ = [
    { commitment_id: "gym", occurred_on: "2026-11-02", status: "skipped", skip_reason: "tired", note: "phone till 2am" },
    { commitment_id: "gym", occurred_on: "2026-11-04", status: "done" },
    { commitment_id: "gym", occurred_on: "2026-11-06", status: "skipped", skip_reason: "tired" },
    { commitment_id: "gym", occurred_on: "2026-10-30", status: "snoozed" },
    { commitment_id: "dad", occurred_on: "2026-11-01", status: "skipped", skip_reason: "busy" },
  ];
  const out = commitmentPatterns(commitments, occ);
  const gym = out.find((c) => c.title === "Go to the gym");
  assert.equal(gym.done, 1);
  assert.equal(gym.skipped, 2);
  assert.equal(gym.snoozed, 1);
  assert.equal(gym.last_done, "2026-11-04");
  assert.equal(gym.goal_id, "g1");
  assert.deepEqual(gym.skips, [
    { date: "2026-11-02", reason: "tired", note: "phone till 2am" },
    { date: "2026-11-06", reason: "tired", note: null },
  ]);
  const dad = out.find((c) => c.title === "Time with Dad");
  assert.equal(dad.last_done, null);
  // A commitment with nothing logged is still listed: silence is a signal too.
  const idle = out.find((c) => c.title === "Read 20 min");
  assert.deepEqual([idle.done, idle.skipped, idle.snoozed, idle.last_done], [0, 0, 0, null]);
});

test("Momo's history is newest first and says which ones they hid", () => {
  const rows = [
    { id: "1", date: "2026-11-01", text: "a", goal_ids: ["g1"], hidden_at: "2026-11-01T08:00:00Z" },
    { id: "2", date: "2026-11-05", text: "b", goal_ids: null, hidden_at: null },
  ];
  assert.deepEqual(insightHistory(rows), [
    { id: "2", date: "2026-11-05", text: "b", goal_ids: [], hidden: false },
    { id: "1", date: "2026-11-01", text: "a", goal_ids: ["g1"], hidden: true },
  ]);
  assert.deepEqual(insightHistory(null), []);
});

test("an insight lands on tomorrow unless a date is given, never in the past", () => {
  assert.equal(insightDate("2026-11-07"), "2026-11-08");
  assert.equal(insightDate("2026-11-07", "2026-11-07"), "2026-11-07");
  assert.equal(insightDate("2026-11-07", "2026-11-09"), "2026-11-09");
  assert.throws(() => insightDate("2026-11-07", "2026-11-06"), /past/i);
  assert.throws(() => insightDate("2026-11-07", "2026-11-20"), /a week/i);
});

test("an insight is tidied and kept to a readable size", () => {
  assert.equal(cleanInsight("  You keep saying running matters.\n\nWhat's in the way?  "),
    "You keep saying running matters.\n\nWhat's in the way?");
  assert.throws(() => cleanInsight("   "), /empty/i);
  assert.throws(() => cleanInsight("x".repeat(1201)), /long/i);
});

test("the tone guard refuses streaks, guilt and labels", () => {
  for (const bad of [
    "You're on a 3-day streak!",
    "You failed to go to the gym again.",
    "You missed Dad time three times.",
    "Honestly you're being lazy about coding.",
    "You lack discipline.",
    "You should feel bad about the phone.",
    "This looks like depression.",
  ]) assert.throws(() => cleanInsight(bad), /coach honestly/i, bad);
  // Direct, evidence-based and hard questions are fine.
  for (const ok of [
    "Gym got skipped 'tired' twice this week, both after nights you mentioned your phone in bed. Want to try the phone out of the room this week?",
    "You've said SQL is the goal three times this month, but no practice since the 18th. Is it still yours?",
    "Is it the day, or do you just not want to go?",
  ]) assert.equal(cleanInsight(ok), ok);
});

test("app use shows what they open, what they leave alone, and which suggestions they took", () => {
  const use = appUse({
    visits: [{ day: "2026-11-01", screen: "today" }, { day: "2026-11-03", screen: "today" }, { day: "2026-10-02", screen: "money" }],
    taps: [{ created_at: "2026-11-02T03:10:00Z" }, { created_at: "2026-11-03T03:40:00Z" }],
    suggestions: [{ title: "Long course", provider: "A", est_hours: "12", status: "rejected" }, { title: "Short talk", est_hours: 0.5, status: "done" }],
  }, "America/Chicago");
  assert.deepEqual(use.screens.find((s) => s.screen === "today"), { screen: "today", days_opened: 2, last_opened: "2026-11-03" });
  assert.deepEqual(use.screens.find((s) => s.screen === "growth"), { screen: "growth", days_opened: 0, last_opened: null });
  assert.deepEqual(use.taps_by_hour, { 21: 2 }); // their evening, not UTC's
  assert.deepEqual(use.suggestions.passed_on, [{ title: "Long course", from: "A", hours: 12 }]);
  assert.equal(use.suggestions.took[0].title, "Short talk");
  assert.equal(appUse({ visits: null, taps: null, suggestions: null }, "UTC").screens.length, 6);
});

test("a learning needs a count behind it, and follows the same tone rules", () => {
  const change = "I'll suggest things you can finish in an evening.";
  assert.equal(cleanLearning("You passed on 4 long courses.", change).change, change);
  assert.throws(() => cleanLearning("You seem to like short things.", change), /how often/i);
  assert.throws(() => cleanLearning("You failed to finish 3 courses.", change), /coach honestly/i);
  assert.throws(() => cleanLearning(`You did it 3 times. ${"x".repeat(200)}`, change), /200/);
});

console.log(`✓ ${passed} coach tests passed`);
