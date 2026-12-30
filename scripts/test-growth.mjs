// Run with: node scripts/test-growth.mjs. Checks the progress rules on made-up evidence.
import assert from "node:assert/strict";
import { areaProgress, progressOf, weeklyRun } from "../app/src/lib/progress.ts";

const ev = (kind, o = {}) => ({ id: Math.random().toString(), skill_id: "s", kind, occurred_on: "2026-11-02", title: "x",
  hours: 0, finished: false, scope: "personal", people_helped: null, outcome: null, url: null, ...o });

// Nothing logged is 0%, with nothing to say.
let p = progressOf({ recipe: "learning", weights: null, targets: null }, []);
assert.equal(p.percent, 0);
assert.equal(p.summary, "");

// A learning skill is mostly courses: 20 h of courses alone is half of it.
p = progressOf({ recipe: "learning", weights: null, targets: null }, [ev("course", { hours: 20 })]);
assert.equal(p.percent, 50);

// A practice skill: the same 20 h of courses is only a tenth.
p = progressOf({ recipe: "practice", weights: null, targets: null }, [ev("course", { hours: 20 })]);
assert.equal(p.percent, 10);

// Hours past the target don't count extra; hours can't make a practice skill 100% alone.
p = progressOf({ recipe: "practice", weights: null, targets: null }, [ev("practice", { hours: 600 })]);
assert.equal(p.percent, 50);

// A project with a result counts as a project and an outcome.
p = progressOf({ recipe: "delivery", weights: null, targets: null },
  [ev("project", { scope: "client", outcome: "cut review time 40%", people_helped: 12 })]);
assert.equal(p.done.project, 1);
assert.equal(p.done.outcome, 1);
assert.equal(p.percent, Math.round((0.3 * 0.5 + 0.4 * 0.5) * 100));
assert.match(p.summary, /1 project, 1 with a result/);

// Custom weights and targets win over the preset.
p = progressOf({ recipe: "mixed", weights: { course: 1, practice: 0, project: 0, outcome: 0 }, targets: { course: 10 } },
  [ev("course", { hours: 5 })]);
assert.equal(p.percent, 50);

// Areas average their skills equally.
assert.equal(areaProgress([0, 50, 100]), 50);
assert.equal(areaProgress([]), 0);

// Weekly minimum: Nov 2 2026 is a Monday.
assert.deepEqual(weeklyRun([], "2026-11-04"), { weeks: 0, thisWeek: false });
assert.deepEqual(weeklyRun(["2026-11-03"], "2026-11-04"), { weeks: 1, thisWeek: true });
assert.deepEqual(weeklyRun(["2026-10-27", "2026-10-20"], "2026-11-04"), { weeks: 2, thisWeek: false }); // open week doesn't break it
assert.deepEqual(weeklyRun(["2026-10-20"], "2026-11-04"), { weeks: 0, thisWeek: false }); // a missed week resets
assert.deepEqual(weeklyRun(["2026-11-02", "2026-10-26", "2026-10-12"], "2026-11-04"), { weeks: 2, thisWeek: true });

console.log("growth progress: ok");

// --- Roadmap and roles ------------------------------------------------------------------
{
  const { roadmapNodes, workNow, stageProgress } = await import("../app/src/lib/roadmap.ts");
  const { benchmark, rankRoles, readiness, sharedGaps } = await import("../app/src/lib/roles.ts");

  const topics = [
    { id: "language", topic: "Language", stage: 1, requires: [] },
    { id: "backend", topic: "Backend", stage: 2, requires: ["language"] },
    { id: "ai-agents", topic: "Agents", stage: 3, requires: ["ai-engineering", "backend"] },
    { id: "ai-engineering", topic: "AI", stage: 2, requires: ["language"] },
  ];
  const skills = topics.map((t) => ({ id: "s-" + t.id, name: t.topic, roadmap_id: t.id }));
  const pctMap = (o) => new Map(Object.entries(o));

  // Nothing started: only fundamentals are open; the rest wait on them.
  let nodes = roadmapNodes(topics, skills, pctMap({}));
  const byId = (id) => nodes.find((n) => n.id === id);
  assert.equal(byId("language").state, "open");
  assert.equal(byId("backend").state, "locked");
  assert.deepEqual(byId("backend").waitingOn, ["Language"]);

  // Language at 35%: backend and AI open up (30% is enough), agents still wait on both.
  nodes = roadmapNodes(topics, skills, pctMap({ language: 35 }));
  assert.equal(byId("language").state, "going");
  assert.equal(byId("backend").state, "open");
  assert.equal(byId("ai-agents").state, "locked");
  assert.deepEqual(byId("ai-agents").waitingOn.sort(), ["AI", "Backend"]);
  // Fundamentals first, then least done.
  assert.deepEqual(workNow(nodes).map((n) => n.id), ["language", "backend", "ai-engineering"]);
  assert.equal(stageProgress(nodes)[0].percent, 35);

  // Role benchmark: musts count double, partial credit counts, 80% of requirements met is ready.
  const role = { id: "r", company: "X", title: "Analyst", source: "s", checked_on: "2026-11-04", note: null };
  const reqs = [
    { id: "1", role_id: "r", label: "Python", roadmap_id: "language", min_progress: 50, weight: "must" },
    { id: "2", role_id: "r", label: "Agents", roadmap_id: "ai-agents", min_progress: 50, weight: "must" },
    { id: "3", role_id: "r", label: "Cloud", roadmap_id: "cloud", min_progress: 40, weight: "plus" },
  ];
  let b = benchmark(role, reqs, pctMap({ language: 25 }));
  assert.equal(b.met, 0);
  assert.equal(b.closeness, Math.round(((0.5 * 2) / 5) * 100)); // 25/50 of a must worth 2 of 5
  assert.deepEqual(b.gaps.map((g) => g.label), ["Agents", "Python", "Cloud"]); // musts first, biggest gap first
  assert.equal(b.ready, false);
  b = benchmark(role, reqs, pctMap({ language: 60, "ai-agents": 55, cloud: 40 }));
  assert.equal(b.closeness, 100);
  assert.equal(b.ready, true);
  b = benchmark(role, reqs, pctMap({ language: 60, "ai-agents": 55 })); // 2 of 3 met = 67%
  assert.equal(b.ready, false);

  // Readiness: half the best two roles, half the overall activity.
  const far = benchmark(role, reqs, pctMap({}));
  const near = benchmark({ ...role, id: "r2" }, reqs.map((r) => ({ ...r, role_id: "r2" })), pctMap({ language: 60, "ai-agents": 55, cloud: 40 }));
  const ranked = rankRoles([far, near]);
  assert.equal(ranked[0].role.id, "r2");
  assert.equal(readiness(ranked, 20), Math.round(0.5 * ((100 + 0) / 2) + 0.5 * 20));
  assert.equal(readiness([], 40), 40); // no target role: only the skills count
  assert.equal(sharedGaps([far, far])[0].roles, 2);
}
