// Run with: node scripts/test-skill-map.mjs. A skill map for any goal, checked before it is saved.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSkillMap } from "../supabase/functions/_shared/skill_map.mjs";

const topic = (name, area = "Basics", extra = {}) => ({ name, area, ...extra });
const six = () => ["Spreadsheets", "SQL", "Statistics", "Charts", "Python", "Storytelling"].map((n) => topic(n));

test("stages follow the prerequisites", () => {
  const map = six();
  map[1].requires = ["Spreadsheets"];
  map[4].requires = ["sql"];
  const stage = Object.fromEntries(cleanSkillMap(map).map((t) => [t.id, t.stage]));
  assert.deepEqual([stage.spreadsheets, stage.sql, stage.python], [1, 2, 3]);
});

test("areas keep the order they were given in", () => {
  const map = six();
  map[5].area = "Delivery";
  const out = cleanSkillMap(map);
  assert.equal(out[0].area_sort, 1);
  assert.equal(out[5].area_sort, 2);
});

test("every problem comes back in one message", () => {
  const map = six();
  map[0].area = "";
  map[1].requires = ["Cooking"];
  assert.throws(() => cleanSkillMap(map), (e) => /has no area/.test(e.message) && /requires "cooking"/.test(e.message));
});

test("too few topics, repeated topics and circles are refused", () => {
  assert.throws(() => cleanSkillMap(six().slice(0, 3)), /6 to 20 topics/);
  assert.throws(() => cleanSkillMap([...six(), topic("SQL")]), /share the id "sql"/);
  const loop = six();
  loop[0].requires = ["SQL"];
  loop[1].requires = ["Spreadsheets"];
  assert.throws(() => cleanSkillMap(loop), /in a circle/);
});
