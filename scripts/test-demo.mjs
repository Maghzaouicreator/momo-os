// The demo's in-browser database: the real migrations and Maya's data, no Docker needed.
// Also the quickest proof that a fresh install works from an empty database.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "../app/node_modules/@electric-sql/pglite/dist/index.js";
import { vector } from "../app/node_modules/@electric-sql/pglite-pgvector/dist/index.js";
import { build, clientFor } from "../app/src/demo/client.ts";
import { apply, RECORDINGS } from "../app/src/demo/recordings.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const migrations = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();

async function start(seed) {
  const db = await PGlite.create({ extensions: { vector } });
  await build(db, {
    platform: read("../app/src/demo/platform.sql"),
    migrations: migrations.map((f) => read(`../supabase/migrations/${f}`)),
    seed,
  });
  return db;
}
const pg = await start(read("../supabase/seed.sql"));
const supabase = clientFor(Promise.resolve(pg));
const ok = async (q) => { const r = await q; assert.equal(r.error, null, r.error?.message); return r.data; };

// Reads: views, filters, ordering, and the types PostgREST would send.
const profile = await ok(supabase.from("profile").select("name, timezone, areas").eq("id", 1).single());
assert.equal(profile.name, "Maya");
assert.equal(profile.areas.length, 5);
const run = (await ok(supabase.from("commitment_status").select().neq("kind", "routine").order("title"))).find((c) => c.title === "Run");
assert.equal(typeof run.target, "number");
assert.match(run.period_start, /^\d{4}-\d{2}-\d{2}$/);
assert.ok((await ok(supabase.from("tasks").select().or("status.eq.open,priority.gte.1").limit(3))).length === 3);
assert.ok(Array.isArray(await ok(supabase.rpc("app_people_today"))));
assert.equal(await ok(supabase.from("briefs").select("date").eq("date", "1999-01-01").maybeSingle()), null);

// A tap, its log line, and undo.
const done = await ok(supabase.rpc("app_log_occurrence", {
  p_commitment_id: run.id, p_status: "done", p_skip_reason: null, p_snoozed_until: null, p_note: null,
}));
const status = async () => (await ok(supabase.from("commitment_status").select("done_today").eq("id", run.id).single())).done_today;
assert.equal(await status(), true);
await ok(supabase.rpc("undo_event", { p_event_id: done.event_id }));
assert.equal(await status(), false);

// Writes through the table API.
const gift = await ok(supabase.from("gifts").insert({ person_id: null, title: "Test", status: "idea" }).select("id").single());
await ok(supabase.from("gifts").update({ title: "Changed" }).eq("id", gift.id));
assert.equal((await ok(supabase.from("gifts").select("title").eq("id", gift.id).single())).title, "Changed");
await ok(supabase.from("gifts").delete().eq("id", gift.id));
await ok(supabase.from("profile").update({ tips_seen: ["growth"] }).eq("id", 1));

// The app's role keeps its limits here too.
const denied = await supabase.rpc("create_skill_map", { p_goal: "x", p_target: null, p_horizon: null, p_topics: [], p_source: "app" });
assert.match(denied.error.message, /permission denied/);

// The replayed conversations: every change still fits the tables, and each one can be undone.
for (const [db, setup] of [[pg, false], [await start(""), true]]) {
  const client = clientFor(Promise.resolve(db));
  for (const { you, steps } of RECORDINGS.filter((r) => !!r.setup === setup)) {
    for (const change of steps.flatMap((s) => s.changes ?? [])) {
      await apply(db, change).catch((e) => assert.fail(`"${you}" · ${change.table}: ${e.message}`));
    }
  }
  const log = await ok(client.from("events_log").select("id").eq("source", "agent").is("undone_at", null).order("created_at", { ascending: false }));
  assert.ok(log.length >= 4);
  await ok(client.rpc("undo_event", { p_event_id: log[0].id }));
}

console.log(`demo database: ok (${migrations.length} migrations)`);
process.exit(0);
