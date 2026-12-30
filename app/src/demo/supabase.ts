// The demo's lib/supabase.ts: same exports, no server. See client.ts for how it answers.

import { build, clientFor } from "./client";
import platform from "./platform.sql?raw";
import dataUrl from "virtual:pglite-data";
import seed from "../../../supabase/seed.sql?raw";
import { SETUP } from "./view";
import { captureReply } from "../../../supabase/functions/_shared/inbox_core.mjs";

const migrations = import.meta.glob("../../../supabase/migrations/*.sql", { query: "?raw", import: "default", eager: true });

async function unpack(url: string): Promise<Blob> {
  const { body } = await fetch(url);
  return new Response(body!.pipeThrough(new DecompressionStream("gzip"))).blob();
}

/** The database, once it has started. It lives in this tab: a reload starts Maya's day again. */
export const ready = (async () => {
  const [{ PGlite }, { vector }, fsBundle] = await Promise.all([
    import("@electric-sql/pglite"), import("@electric-sql/pglite-pgvector"), dataUrl ? unpack(dataUrl) : undefined,
  ]);
  const db = await PGlite.create({ extensions: { vector }, fsBundle });
  await build(db, {
    platform, seed: SETUP ? "" : seed, migrations: Object.keys(migrations).sort().map((k) => migrations[k] as string),
  });
  return db;
})();

const client = clientFor(ready);
const notHere = (what: string) => ({ data: null, error: new Error(`${what} needs your own copy of Momo OS`) });

async function invoke(fn: string, { body }: { body: Record<string, unknown> }) {
  if (fn !== "capture") return notHere(fn === "invite" ? "Sending invites" : "Notifications");
  const { error } = await client.from("inbox").insert({ text: body.text, source: "app" });
  return error ? { data: null, error: new Error(error.message) } : { data: captureReply(1), error: null };
}

const session = { user: { email: "maya@momo.test" } };
const quiet = { on: () => quiet, subscribe: () => quiet };

export const supabase = {
  ...client,
  functions: { invoke },
  auth: {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => location.reload(),
  },
  channel: () => quiet,
  removeChannel() {},
};

export const SUPABASE_URL = "";

export function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
