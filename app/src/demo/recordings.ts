// What Claude did and said in evals/results/demo.json, replayed. The replies are word for word,
// except that dates are written as distances ("{+3 weekday}") so they stay true on other days.
// Each change Claude made through a tool is the same change here, as SQL on the visitor's copy.

import type { PGlite } from "@electric-sql/pglite";

export interface Change {
  table: string;
  where?: string; // set: updates that row; missing: adds one
  sql: string;
  summary?: string; // its line in the receipt, as the real tool writes it
}

export interface Recording {
  setup?: boolean; // said during first setup, on an empty account
  you: string;
  steps: { tool: string; changes?: Change[] }[];
  reply: string;
}

const TODAY = "local_today()";
const at = (days: number, time: string) =>
  `((${TODAY} + ${days} + time '${time}') at time zone (select timezone from profile where id = 1))`;
const commitment = (title: string) => `(select id from commitments where title = '${title}')`;

export const RECORDINGS: Recording[] = [
  {
    you: "Tired today, skipped my run. Soccer ran late again, so no Python. The dentist moved to 11 tomorrow. And I need to ask Leo his jacket size.",
    steps: [
      { tool: "get_context" },
      { tool: "log_occurrence", changes: [{
        table: "occurrences", summary: "Skipped Run · tired",
        sql: `(commitment_id, occurred_on, status, skip_reason) values (${commitment("Run")}, ${TODAY}, 'skipped', 'tired')`,
      }] },
      { tool: "log_occurrence", changes: [{
        table: "occurrences", summary: "Skipped Python practice · busy",
        sql: `(commitment_id, occurred_on, status, skip_reason, note) values (${commitment("Python practice")}, ${TODAY}, 'skipped', 'busy', 'Soccer ran late again')`,
      }] },
      { tool: "upsert_event", changes: [{
        table: "events", where: `title = 'Dentist' and starts_at::date > ${TODAY} - 1`, summary: "Moved Dentist to {+1 weekday} at 11:00",
        sql: `starts_at = ${at(1, "11:00")}, ends_at = ${at(1, "11:45")}`,
      }] },
      { tool: "upsert_task", changes: [{
        table: "tasks", summary: "New to-do: Ask Leo his running jacket size",
        sql: "(title, priority, notes, last_progress_at) values ('Ask Leo his running jacket size', 2, 'For the running jacket gift idea', now())",
      }] },
      { tool: "add_journal_entry", changes: [{
        table: "journal", summary: "Tonight's check-in",
        sql: `(date, text, mood, energy, tags) values (${TODAY}, 'Tired today, skipped my run. Soccer ran late again, so no Python. Dentist moved to 11 tomorrow. Need to ask Leo his jacket size.', 3, 2, '{tired,soccer,running,python}')`,
      }] },
      { tool: "search_memory" },
      { tool: "get_stuck_tasks" },
      { tool: "get_coach_context" },
      { tool: "process_inbox", changes: [
        { table: "inbox", where: "text ilike '%leo%'", sql: "processed_at = now()" },
        { table: "inbox", where: "text ilike '%drop-off%'", sql: "question = 'The signup drop-off before/after idea: a SQL practice project, a post idea, or just a note?'" },
      ] },
      { tool: "plan_task", changes: [{
        table: "tasks", where: "title = 'Book a dentist cleaning'", summary: "Planned to-do: Book a dentist cleaning",
        sql: "first_step = 'At tomorrow''s dentist visit, ask the front desk if the cleaning can be booked while you''re there.', help_level = 'you'",
      }] },
      { tool: "propose_placement", changes: [{
        table: "tasks", where: "title = 'Ask Leo his running jacket size'", summary: "Proposed a slot: Ask Leo his running jacket size",
        sql: `proposed_slot = ${at(1, "18:30")}, proposed_at = now(), first_step = 'Text Leo: "What size running jacket do you wear?"'`,
      }] },
      { tool: "save_insight", changes: [{
        table: "insights", summary: "Momo's insight for tomorrow",
        sql: `(date, text) values (${TODAY} + 1, 'Okay, different angle on Python. It''s never happened on a soccer night, six tries now, and honestly that''s not on you, it''s the slot. SQL works because it fits your evenings. So what if Python just waits until SQL basics is done, or gets one 20-minute go on a night with no soccer, like ' || to_char(${TODAY} + 2, 'FMDay') || '? Which one sounds more like you''d actually do it?')`,
      }] },
      { tool: "save_brief", changes: [{
        table: "briefs", summary: "Tomorrow's brief",
        sql: `(date, priorities, notes) values (${TODAY} + 1, array['Send the trip dates to Priya', 'Dentist at 11', 'Roadmap planning at 1'], 'At the dentist, ask about booking the cleaning while you''re there.')`,
      }] },
      { tool: "get_receipt" },
    ],
    reply: "I logged today's run and Python practice as skipped. The dentist is now at 11 tomorrow, so leave by 10:25.\n\nAsking Leo his jacket size is a to-do, and Today will suggest doing it at 6:30 tomorrow. Get some rest.",
  },
  {
    you: "I'm having dinner with Priya this week, what should I know?",
    steps: [{ tool: "get_context" }, { tool: "get_person" }],
    reply: "Dinner with Priya is {+3 weekday} at 7 at Lula Cafe. Leave by 6:10.\n\nShe's your college friend and a product manager at Ledgerly. You're planning Japan together.\n\nYou last talked on {-15 date}, on the phone, comparing flights. She'd rather go in the first half of the month.\n\nThe trip dates still aren't settled. Your to-do to send them to her is due tonight, so if you send them first, dinner is about locking them in.",
  },
  {
    you: "Who should I reach out to this week?",
    steps: [{ tool: "get_context" }],
    reply: "Here are three people to reach out to this week:\n\nPriya: send her the trip dates tonight, before your dinner {+3 weekday}. Why: Japan trip.\nFelix Aubry: he replied and offered to share a case study, but you haven't booked a chat yet. Why: moving into data analysis.\nMom: you haven't had this week's call yet, and her birthday is {+6 weekday}. Her apron is already bought.\n\nYou don't need to message Jonah, because you're seeing him {+2 weekday}. Ask him how the bakery lease went.",
  },
  {
    setup: true,
    you: "Dentist tomorrow at 10",
    steps: [{ tool: "get_context" }, { tool: "upsert_event", changes: [{
      table: "events", summary: "New event: Dentist, {+1 weekday} at 10:00",
      sql: `(title, starts_at, ends_at, location) values ('Dentist', ${at(1, "10:00")}, ${at(1, "11:00")}, 'Dentist')`,
    }] }],
    reply: "I added the dentist to your calendar for tomorrow, {+1 weekday}, at 10. For now you should leave by 9:10, but that guesses a 30-minute drive. How many minutes is the dentist from home?",
  },
  {
    setup: true,
    you: "Mom would love a silk scarf for her birthday",
    steps: [{ tool: "get_context" }, { tool: "get_person" }, { tool: "upsert_person", changes: [{
      table: "people", summary: "New person: Mom", sql: "(name, circle, relationship, closeness, stage) values ('Mom', 'family', 'Mom', 'inner', null)",
    }] }, { tool: "upsert_gift", changes: [{
      table: "gifts", summary: "Gift idea for Mom: Silk scarf",
      sql: "(person_id, title, notes) values ((select id from people where name = 'Mom'), 'Silk scarf', 'For her birthday. Mom would love a silk scarf.')",
    }] }],
    reply: "I saved the silk scarf as a gift idea for Mom's birthday. She wasn't in People yet, so I added her too. When's her birthday?",
  },
  {
    setup: true,
    you: "Remind me to water the plants on Sundays",
    steps: [{ tool: "get_context" }, { tool: "upsert_commitment", changes: [{
      table: "commitments", summary: "New reminder: Water the plants, Sundays",
      sql: `(title, kind, cadence) values ('Water the plants', 'reminder', '{"per":"week","days":["sun"]}')`,
    }] }],
    reply: "Done. \"Water the plants\" will show up on Today every Sunday, starting this Sunday.",
  },
];

/** One recorded change, made the way the connector makes it: as the server's role, with its log line. */
export async function apply(db: PGlite, { table, where, sql, summary }: Change, dates = (s: string) => s) {
  await db.transaction(async (tx) => {
    await tx.exec("set local role service_role; set local request.role = 'service_role'");
    const before = where ? (await tx.query(`select * from ${table} where ${where}`)).rows[0] : null;
    const { rows } = await tx.query<{ id: string }>(where ? `update ${table} set ${sql} where ${where} returning *` : `insert into ${table} ${sql} returning *`);
    if (!summary) return;
    await tx.query(
      "insert into events_log (action, table_name, record_id, before, after, summary, source) values ($1, $2, $3, $4, $5, $6, 'agent')",
      [before ? "update" : "insert", table, rows[0].id, before && JSON.stringify(before), JSON.stringify(rows[0]), dates(summary)]);
  });
}
