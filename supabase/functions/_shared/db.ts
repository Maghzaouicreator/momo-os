// Database access and the logged-write helpers every tool uses.
// The connector runs with the service role; every write lands in events_log so
// the check-in receipt can show it and undo_action can revert it.

import { createClient } from "jsr:@supabase/supabase-js@2";

export const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

export type Row = Record<string, unknown>;

// Large or derived columns the agent never needs to see.
const HIDDEN = ["embedding", "fts"];

export function clean<T extends Row | null>(row: T): T {
  if (!row) return row;
  const out: Row = { ...row };
  for (const k of HIDDEN) delete out[k];
  return out as T;
}

export function cleanAll(rows: Row[] | null): Row[] {
  return (rows ?? []).map((r) => clean(r));
}

export function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

async function logEvent(
  action: "insert" | "update" | "delete",
  table: string,
  recordId: string,
  before: Row | null,
  after: Row | null,
  summary: string,
): Promise<string> {
  const ev = check(
    await db.from("events_log")
      .insert({ action, table_name: table, record_id: recordId, before, after, summary })
      .select("id")
      .single(),
  );
  return (ev as Row).id as string;
}

export async function insertRow(table: string, values: Row, summary: string) {
  const record = check(await db.from(table).insert(values).select().single()) as Row;
  const event_id = await logEvent("insert", table, String(record.id), null, record, summary);
  return { record: clean(record), event_id, summary };
}

export async function updateRow(table: string, id: string | number, values: Row, summary: string) {
  if (Object.keys(values).length === 0) throw new Error("Nothing to change");
  const before = check(await db.from(table).select().eq("id", id).maybeSingle()) as Row | null;
  if (!before) throw new Error(`No ${table} row with id ${id}`);
  const record = check(await db.from(table).update(values).eq("id", id).select().single()) as Row;
  const event_id = await logEvent("update", table, String(id), before, record, summary);
  return { record: clean(record), event_id, summary };
}

/** Undo puts a deleted row back from its logged copy. */
export async function deleteRow(table: string, id: string, summary: string) {
  const before = check(await db.from(table).select().eq("id", id).maybeSingle()) as Row | null;
  if (!before) throw new Error(`No ${table} row with id ${id}`);
  check(await db.from(table).delete().eq("id", id));
  const event_id = await logEvent("delete", table, id, before, null, summary);
  return { event_id, summary };
}

export async function getRow(table: string, id: string): Promise<Row> {
  const row = check(await db.from(table).select().eq("id", id).maybeSingle()) as Row | null;
  if (!row) throw new Error(`No ${table} row with id ${id}`);
  return row;
}
