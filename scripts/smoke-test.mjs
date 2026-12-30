// End-to-end check of the connector and capture function against a running
// Supabase (local by default). Plays an example check-in, then undoes a
// change, the way a real session would.
//
//   node scripts/smoke-test.mjs
//   BASE_URL=https://<ref>.supabase.co/functions/v1 node scripts/smoke-test.mjs
//
// Reads MCP_SECRET and CAPTURE_SECRET from supabase/functions/.env.
// It writes test records; run it locally, not against your real data.

import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../supabase/functions/.env", import.meta.url), "utf8")
    .split("\n").filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:54321/functions/v1";
const MCP = `${BASE}/mcp/${env.MCP_SECRET}`;

let nextId = 1;
let failures = 0;

async function rpc(method, params) {
  const res = await fetch(MCP, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

async function call(name, args = {}) {
  const result = await rpc("tools/call", { name, arguments: args });
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return result.structuredContent;
}

function ok(label, cond, detail = "") {
  console.log(`${cond ? "✓" : "✗"} ${label}${detail ? ` · ${detail}` : ""}`);
  if (!cond) failures++;
}

// --- Protocol -------------------------------------------------------------
const init = await rpc("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "smoke-test", version: "0" },
});
ok("initialize", init.serverInfo.name === "momo-os", init.protocolVersion);

const notif = await fetch(MCP, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
});
ok("notification gets 202", notif.status === 202);

const { tools } = await rpc("tools/list");
ok("tools/list", tools.length === 42, `${tools.length} tools`);

const wrong = await fetch(`${BASE}/mcp/not-the-secret`, { method: "POST", body: "{}" });
ok("wrong secret is rejected", wrong.status === 404);

// --- Capture ----------------------------------------------------------------
const cap = await fetch(`${BASE}/capture`, {
  method: "POST",
  headers: { authorization: `Bearer ${env.CAPTURE_SECRET}`, "content-type": "application/json" },
  body: JSON.stringify({ text: "Ask Jonah about the data meetup next month", source: "shortcut" }),
}).then((r) => r.json());
ok("capture saves a note", cap.saved === true, cap.footer);

// --- Setup ------------------------------------------------------------------
const ctx0 = await call("get_context");
const since = ctx0.session_started_at;
ok("get_context", !!ctx0.profile && ctx0.unprocessed_inbox.length >= 1, `${ctx0.unprocessed_inbox.length} notes`);

const goal = await call("upsert_goal", { title: "Move into data analysis", horizon: "2027-10-31" });
const skill = await call("update_skill", {
  goal_id: goal.record.id, name: "Building with AI", current_level: 3, target_level: 5,
});
const gym = await call("upsert_commitment", {
  title: "Gym", cadence: { per: "week", times: 3, days: ["tue", "thu", "sat"] }, preferred_time: "mornings",
});
const code = await call("upsert_commitment", {
  title: "Code 1 h", cadence: { per: "day" }, goal_id: goal.record.id,
});
ok("setup records", !!goal.event_id && !!skill.event_id && !!gym.event_id, gym.summary);

// --- An example check-in ---------------------------------------------
// "Not feeling well, skip the gym today. Did an hour on the RAG project.
//  From now on I want to read 20 minutes before bed."
const skip = await call("log_occurrence", {
  commitment_id: gym.record.id, status: "skipped", skip_reason: "sick",
});
await call("log_occurrence", { commitment_id: code.record.id, status: "done", progress: 60 });
await call("update_skill", { skill_id: skill.record.id, evidence: "Coded 1 h on RAG project" });
const read = await call("upsert_commitment", {
  title: "Read 20 min before bed", cadence: { per: "day" }, preferred_time: "before bed",
});
ok("new commitment summary", read.summary === "New commitment: Read 20 min before bed, daily", read.summary);

const journal = await call("add_journal_entry", {
  text: "Felt sick so skipped the gym. Still did an hour on the RAG project, the retrieval part finally works. " +
    "Want to start reading before bed instead of scrolling.",
  mood: 3, energy: 2, tags: ["sick", "rag", "reading"],
});
ok("journal entry", !!journal.event_id);

const inboxIds = ctx0.unprocessed_inbox.map((n) => n.id);
const processed = await call("process_inbox", { mark_processed: inboxIds });
ok("inbox processed", processed.to_sort.length === 0);

const brief = await call("save_brief", {
  priorities: ["Finish RAG demo for Thursday", "Gym, you're at 0 of 3", "Call grandparents"],
  notes: "Bring laptop charger",
});
ok("brief saved", brief.record.priorities.length === 3, brief.summary);

// --- Status, memory, receipt, undo -----------------------------------------
const ctx1 = await call("get_context");
const codeStatus = ctx1.commitments.find((c) => c.id === code.record.id);
ok("commitment status", codeStatus?.done_today === true && codeStatus.done_this_period === 1,
  `Code 1 h ${codeStatus?.done_this_period} of ${codeStatus?.target}`);
const gymStatus = ctx1.commitments.find((c) => c.id === gym.record.id);
ok("last skip reason", gymStatus?.last_skip_reason === "sick");
const ownGap = ctx1.skill_gaps.find((g) => g.id === skill.record.id);
ok("skill gaps ranked", ownGap?.gap === 2 && ctx1.skill_gaps.every((g, i, l) => i === 0 || l[i - 1].gap >= g.gap),
  `Building with AI gap ${ownGap?.gap}`);

const mem = await call("search_memory", { query: "why did I miss the gym" });
ok("search by meaning", mem.results[0]?.source === "journal", mem.results[0]?.content.slice(0, 50));
const kw = await call("search_memory", { query: "meetup" });
ok("search by keyword finds the note", kw.results.some((r) => r.source === "note"));

const receipt = await call("get_receipt", { since });
ok("receipt groups", receipt.receipt.logged.length === 2 && receipt.receipt.created.length >= 4,
  `${receipt.changes} changes`);

const undo = await call("undo_action", { event_id: skip.event_id });
ok("undo", undo.undone === "Skipped Gym · sick");
const ctx2 = await call("get_context");
ok("undo took effect", ctx2.commitments.find((c) => c.id === gym.record.id)?.last_skip_reason === null);

const undoUpdate = await call("undo_action", { event_id: processed.marked[0] });
ok("undo an update", !!undoUpdate.undo_event_id);
const ctx3 = await call("get_context");
ok("note is unprocessed again", ctx3.unprocessed_inbox.some((n) => n.id === inboxIds[0]));

try {
  await call("undo_action", { event_id: skip.event_id });
  ok("double undo refused", false);
} catch (e) {
  ok("double undo refused", /already undone/.test(e.message));
}

try {
  await call("log_occurrence", { commitment_id: gym.record.id, status: "skipped" });
  ok("skip without reason refused", false);
} catch (e) {
  ok("skip without reason refused", /skip_reason/.test(e.message));
}

// --- Calendar and leave-by -------------------------------------------------
await call("upsert_place", { name: "Smoke test clinic", travel_minutes: 15 });
const inTwoDays = new Date(Date.now() + 2 * 86_400_000);
inTwoDays.setUTCMinutes(0, 0, 0);
const dentist = await call("upsert_event", {
  title: "Checkup", starts_at: inTwoDays.toISOString(), location: "Smoke test clinic, 2nd floor",
});
ok("event matched to place", dentist.place === "Smoke test clinic" && dentist.travel_minutes === 15, dentist.leave_by);
const cafe = await call("upsert_event", {
  title: "Coffee", starts_at: inTwoDays.toISOString(), location: "Somewhere nobody saved",
});
// With a Maps key the lookup may find a real transit time; without one, the default estimate applies.
ok("unknown place gets travel", (cafe.travel_estimated === true && cafe.travel_minutes === 30) ||
  (cafe.travel_source === "transit" && cafe.travel_minutes > 0), `${cafe.travel_minutes} min, ${cafe.travel_source}`);
const ctx4 = await call("get_context");
ok("calendar in context", ctx4.calendar.some((e) => e.id === dentist.record.id && e.leave_local));
const cancelled = await call("upsert_event", { id: cafe.record.id, cancelled: true });
const ctx5 = await call("get_context");
ok("cancelled event leaves the calendar", !ctx5.calendar.some((e) => e.id === cafe.record.id), cancelled.summary);

// --- Skill map -------------------------------------------------------------
const map = await call("get_skill_map", { goal_id: goal.record.id });
const all = map.areas.flatMap((a) => a.skills);
ok("skill map lists the goal's skills", all.some((x) => x.name === "Building with AI"), `${map.areas.length} area(s)`);
await call("update_skill", { skill_id: skill.record.id, area: "AI Engineering" });
const map2 = await call("get_skill_map", { goal_id: goal.record.id });
ok("skill placed in an area", map2.areas.some((a) => a.area === "AI Engineering"));

// --- Networking by default ----------------------------------------------------
const net0 = (await call("get_context")).networking;
ok("networking default", net0.target_drafts === 7 && net0.focus === null, `${net0.target_drafts} drafts a week`);
await call("steer_networking", { target_drafts: 14, focus: "Northwind" });
const net1 = (await call("get_context")).networking;
ok("networking steered for the week", net1.target_drafts === 14 && net1.focus === "Northwind");
await call("import_connections", { connections: [
  { first_name: "Test", last_name: "Person", profile_url: "https://www.linkedin.com/in/smoke-test-person", company: "Northwind", position: "Data analyst" },
] });
const found = await call("search_connections", { query: "northwind" });
ok("connections searchable", found.matches.some((m) => m.last_name === "Person"), `${found.connections_imported} imported`);
await call("steer_networking", { reset: true });
ok("networking reset", (await call("get_context")).networking.target_drafts === 7);

// --- LinkedIn connection notes ----------------------------------------------
const longNote = await rpc("tools/call", { name: "save_draft", arguments: { scope: "coffee_chat", body: "x".repeat(201) } });
ok("LinkedIn note over 200 refused", longNote.isError && /200 characters/.test(longNote.content[0].text));
const note = await call("save_draft", { scope: "coffee_chat", body: "x".repeat(200) });
ok("LinkedIn note of 200 saved", !!note.record.id);
await call("save_draft", { id: note.record.id, status: "rejected" });

// --- Someday suggestion in the brief ------------------------------------------
const someday = (await call("upsert_task", { title: "Smoke someday task", notes: "when there's time" })).record;
const lightBrief = await call("save_brief", { priorities: ["One thing"], suggestion: { task_id: someday.id } });
ok("brief carries a someday suggestion", lightBrief.record.suggestion?.title === "Smoke someday task" &&
  lightBrief.record.suggestion?.said === "when there's time");

// --- Learning picks: at most 3 waiting ----------------------------------------
// Short courses (1 to 4 hours) have their own deck and their own limit.
const waiting = (await call("get_context")).learning_picks_waiting.filter((r) => !(r.est_hours >= 1 && r.est_hours <= 4)).length;
for (let i = waiting; i < 3; i++) await call("upsert_resource", { title: `Smoke pick ${i}`, source: "other" });
const fourth = await rpc("tools/call", { name: "upsert_resource", arguments: { title: "Smoke pick 4", source: "other" } });
ok("a fourth learning pick is refused", fourth.isError && /3 learning picks/.test(fourth.content[0].text));

// --- Commitments on the calendar --------------------------------------------
await call("upsert_commitment", {
  id: gym.record.id, schedule: [{ days: ["mon", "thu", "fri"], time: "12:00", minutes: 60 }],
});
// Saving the schedule plans the blocks right away; the tick then has nothing new to plan.
const ctx6 = await call("get_context");
const gymBlocks = ctx6.calendar.filter((e) => e.commitment_id === gym.record.id);
ok("blocks on the calendar as soon as it's saved", gymBlocks.length >= 3 && gymBlocks.every((e) => e.title === "Gym"),
  `${gymBlocks.length} in 8 days`);
const tick = await fetch(`${BASE}/notify`, {
  method: "POST", headers: { "content-type": "application/json", "x-cron-secret": env.CRON_SECRET },
  body: JSON.stringify({ tick: true }),
}).then((r) => r.json());
ok("tick runs", !tick.error && !tick.planned_blocks, tick.error ?? "nothing left to plan");
ok("schedule in context", ctx6.commitments.find((c) => c.id === gym.record.id)?.schedule?.[0]?.time === "12:00");
await call("upsert_commitment", { id: gym.record.id, schedule: [] });
const ctx7 = await call("get_context");
ok("schedule removed clears future blocks", !ctx7.calendar.some((e) => e.commitment_id === gym.record.id));

// --- Routines: on the calendar, never tracked ----------------------------------
const work = (await call("upsert_commitment", {
  title: "Smoke work", kind: "routine", cadence: { per: "week", times: 5 },
})).record;
const ctx8 = await call("get_context");
ok("a routine isn't a commitment", !ctx8.commitments.some((c) => c.id === work.id) &&
  ctx8.routines.some((r) => r.id === work.id));
await call("upsert_commitment", { id: work.id, active: false });

// --- Stuck detector: review untouched items ------------------------------------
ok("stale items listed", Array.isArray(ctx8.stale_items));
const fresh = (await call("upsert_task", { title: "Smoke stale check" })).record;
ok("a new to-do isn't stale", !ctx8.stale_items.some((s) => s.id === fresh.id));
const kept = await call("review_stale_item", { kind: "task", id: fresh.id, decision: "keep", note: "still want it" });
ok("keep restarts the clock", !!kept.record.stale_reviewed_at && /^Kept to-do/.test(kept.summary));
const moved = await call("review_stale_item", {
  kind: "task", id: fresh.id, decision: "reschedule", until: new Date(Date.now() + 3 * 86_400_000).toISOString(),
});
ok("reschedule sets a due date", !!moved.record.due_at && /^Rescheduled/.test(moved.summary));
const dropped = await call("review_stale_item", { kind: "task", id: fresh.id, decision: "drop" });
ok("drop drops the to-do", dropped.record.status === "dropped");

// --- Light reminders ---------------------------------------------------------------
const cleaning = await call("upsert_commitment", {
  title: "Smoke clean the room", kind: "reminder", cadence: { per: "month", times: 1, dates: [1] },
});
ok("a reminder on the 1st", cleaning.record.kind === "reminder" && /1st of each month/.test(cleaning.summary), cleaning.summary);
const nails = (await call("upsert_commitment", {
  title: "Smoke nails", kind: "reminder", cadence: { per: "week", times: 1, days: ["fri"] },
})).record;
const ctx10 = await call("get_context");
ok("reminders are never stale", !ctx10.stale_items.some((s) => s.id === nails.id || s.id === cleaning.record.id));
await call("upsert_commitment", { id: nails.id, active: false });
await call("upsert_commitment", { id: cleaning.record.id, active: false });

// --- People and gifts ---------------------------------------------------------------
// force_new: earlier runs left a Smoke Mom behind.
const mom = (await call("upsert_person", {
  name: "Smoke Mom", circle: "family", relationship: "Mom", birthday: "03-15", force_new: true,
})).record;
ok("family has no pipeline stage", mom.stage === null && mom.circle === "family" && mom.closeness === "inner");
const again = await call("upsert_person", { name: "smoke mom", circle: "family" });
ok("same name isn't added twice", again.created === false && again.candidates.some((c) => c.id === mom.id));
const teapot = await call("upsert_gift", { person_id: mom.id, title: "Smoke teapot", notes: "the blue one" });
ok("a gift idea for someone", teapot.record.status === "idea" && /Gift idea for Smoke Mom/.test(teapot.summary));
const bin = await call("upsert_gift", { title: "Smoke bin", status: "bought" });
ok("a bought gift for Other", bin.record.person_id === null && !!bin.record.bought_at);
const ctx11 = await call("get_context");
ok("family in context, not in the pipeline", ctx11.family_and_friends.some((p) => p.id === mom.id) &&
  !ctx11.people.some((p) => p.id === mom.id) && ctx11.gift_ideas.some((g) => g.id === teapot.record.id));
const given = await call("upsert_gift", { id: teapot.record.id, status: "given" });
ok("given", given.record.status === "given" && /^Given/.test(given.summary));

// --- Discreet mode ---------------------------------------------------------------
await call("update_profile", { private_label: "Errand" });
const surprise = (await call("upsert_event", {
  title: "Smoke anniversary dinner", private: true,
  starts_at: new Date(Date.now() + 26 * 3600_000).toISOString(), ends_at: new Date(Date.now() + 27 * 3600_000).toISOString(),
})).record;
const marriage = (await call("upsert_goal", { title: "Smoke marriage", private: true })).record;
const flowers = (await call("upsert_event", {
  title: "Smoke flowers", goal_id: marriage.id,
  starts_at: new Date(Date.now() + 28 * 3600_000).toISOString(),
})).record;
const ctx9 = await call("get_context");
const shown = (id) => ctx9.calendar.find((e) => e.id === id);
ok("a private event shows the label", shown(surprise.id)?.is_private && shown(surprise.id)?.display_title === "Errand");
ok("an event in a private life area shows the label", shown(flowers.id)?.display_title === "Errand");
await call("upsert_event", { id: surprise.id, cancelled: true });
await call("upsert_event", { id: flowers.id, cancelled: true });
await call("upsert_goal", { id: marriage.id, status: "dropped" });
await call("update_profile", { private_label: "Personal" });

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
