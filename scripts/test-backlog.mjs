// Run with: node scripts/test-backlog.mjs. Checks the backlog's five rules on made-up data.
import assert from "node:assert/strict";
import { dayShape, pickFromBacklog, inBacklog, score } from "../app/src/lib/backlog.ts";

const tz = "America/New_York";
const today = "2026-11-27"; // a Friday
const at = (hm, day = today) => new Date(`${day}T${hm}:00-05:00`).toISOString();
let n = 0;
const task = (o = {}) => ({
  id: `t${++n}`, title: `task ${n}`, notes: null, due_at: null, priority: 2, status: "open", snooze_count: 0,
  snoozed_until: null, last_progress_at: null, completed_at: null, created_at: "2026-11-10T12:00:00Z", goal_id: null,
  private: false, is_private: false, display_title: `task ${n}`, help_level: null, first_step: null, claude_prompt: null,
  claude_steps: null, blocked_on: null, blocked_until: null, hard_deadline: false, nudge: null, nudge_at: null,
  proposed_slot: null, proposed_at: null, placed_at: null, place_declined_count: 0, ...o,
});
const ev = (title, from, to, o = {}) => ({
  id: title, title, starts_at: at(from), ends_at: at(to), all_day: false, location: null, notes: null, place_id: null,
  place_name: null, travel_minutes: null, travel_estimated: false, leave_at: null, address: null, travel_source: null,
  commitment_id: null, goal_id: null, private: false, is_private: false, display_title: title, person_ids: [], ...o,
});
const base = { names: { sam: "Sam" }, today, tz, wake: "07:00", checkin: "21:30", committed: 0,
  now: Date.parse(at("08:00")) };
const pick = (tasks, events = [], o = {}) => pickFromBacklog({ ...base, tasks, events, ...o });
const ids = (picks) => picks.map((p) => p.task.id);

// --- Day shape: free time is the day minus events and travel. ---------------------------
const work = ev("Work", "09:00", "17:00", { location: "Riverside Tower, 200 Main St", travel_minutes: 30 });
const shape = dayShape([work], today, tz, "07:00", "21:30");
assert.deepEqual(shape.busy, [[8 * 60 + 30, 17 * 60 + 30]]);
assert.equal(shape.free, 90 + 240); // 7:00–8:30 and 17:30–21:30

// --- Backlog membership: dated-for-today, snoozed and blocked ones aren't in it. --------
const end = new Date(at("23:59"));
assert.equal(inBacklog(task(), end), true);
assert.equal(inBacklog(task({ due_at: at("10:00") }), end), false);
assert.equal(inBacklog(task({ snoozed_until: at("10:00", "2026-11-30") }), end, base.now), false);
assert.equal(inBacklog(task({ status: "done" }), end), false);

// --- Rule 1, fit: only as much as half the free time holds. -----------------------------
{
  const big = task({ size_minutes: 240, priority: 1 });
  const small = task({ size_minutes: 30 });
  // 330 free minutes → 165 offered: the half-day one doesn't fit, the small one does.
  assert.deepEqual(ids(pick([big, small], [work])), [small.id]);
  // Minutes already spoken for come off the top.
  assert.deepEqual(ids(pick([small], [work], { committed: 150 })), []);
}

// --- Never more than four in a day, even on an empty one. --------------------------------
{
  const many = Array.from({ length: 8 }, () => task({ size_minutes: 5 }));
  assert.equal(pick(many).length, 4);
}

// --- Rule 2, place: only on a day they're near it, with room around the visit. -------------
{
  const errand = task({ size_minutes: 30, kind: "errand", place: "Riverside Tower" });
  assert.deepEqual(ids(pick([errand], [work])), [errand.id]);
  assert.match(pick([errand], [work])[0].reason, /near Riverside Tower/);
  assert.deepEqual(ids(pick([errand], [])), []); // not downtown today: it waits
  // Straight from work to friends: no gap around the visit, so it waits.
  const friends = ev("Friends", "17:30", "21:30");
  const before = ev("Gym", "07:00", "08:30");
  assert.deepEqual(ids(pick([errand], [before, work, friends])), []);
}

// --- Rule 3, batch: calls come together. -------------------------------------------------
{
  const dentist = task({ size_minutes: 5, kind: "call", priority: 1 });
  const sunlife = task({ size_minutes: 5, kind: "call", priority: 3 });
  const other = task({ size_minutes: 30, priority: 2 });
  const picks = pick([dentist, other, sunlife]);
  assert.deepEqual(ids(picks), [dentist.id, sunlife.id, other.id]);
  assert.equal(picks[0].batch, "call");
  assert.equal(picks[1].reason, "calls together");
  assert.equal(picks[2].batch, null);
}

// --- Rule 4, person: a to-do with someone waits for a day they see them. ------------------
{
  const key = task({ size_minutes: 5, kind: "with_someone", person_id: "sam" });
  assert.deepEqual(ids(pick([key])), []);
  const dinner = ev("Dinner", "19:00", "21:00", { person_ids: ["sam"] });
  const picks = pick([key], [dinner]);
  assert.deepEqual(ids(picks), [key.id]);
  assert.equal(picks[0].reason, "seeing Sam today");
}

// --- Rule 5, order: hard deadline close → first; then priority; then waiting. ------------
{
  const deadline = task({ priority: 3, hard_deadline: true, due_at: at("12:00", "2026-11-29"), size_minutes: 30 });
  const p1 = task({ priority: 1, size_minutes: 30 });
  const old = task({ priority: 2, created_at: "2026-10-01T12:00:00Z", size_minutes: 30 });
  const fresh = task({ priority: 2, created_at: "2026-11-26T12:00:00Z", size_minutes: 30 });
  assert.deepEqual(ids(pick([fresh, old, p1, deadline])), [deadline.id, p1.id, old.id, fresh.id]);
  assert.equal(pick([deadline])[0].reason, "due in 2 days");
  // A far deadline adds nothing yet.
  const far = task({ priority: 3, hard_deadline: true, due_at: at("12:00", "2026-12-17") });
  assert.ok(score(far, today, tz) < score(p1, today, tz));
}

// --- Stable through the day: the time now doesn't change the picks. ----------------------
{
  const tasks = [task({ size_minutes: 30 }), task({ size_minutes: 90 })];
  assert.deepEqual(ids(pick(tasks, [work], { now: Date.parse(at("08:00")) })),
    ids(pick(tasks, [work], { now: Date.parse(at("20:00")) })));
}

console.log("backlog: all checks passed");
