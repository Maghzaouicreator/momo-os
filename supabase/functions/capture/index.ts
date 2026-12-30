// Quick capture: one note into the inbox, sorted next time they talk to Claude (ADR 0001).
// Called by the iOS Shortcut (Action Button / Siri) and by the web app.
//
// POST /functions/v1/capture
// Authorization: Bearer <CAPTURE_SECRET>   (Shortcut)
// Authorization: Bearer <user access token> (web app)
// {"text": "Ask Jonah about the data meetup", "source": "shortcut"}

import { bearer, secretMatches } from "../_shared/auth.ts";
import { check, db } from "../_shared/db.ts";
import { embed } from "../_shared/embed.ts";
// @ts-types="../_shared/inbox_core.d.mts"
import { captureReply } from "../_shared/inbox_core.mjs";
import { CORS, json, signedIn } from "../_shared/web.ts";

const SOURCES = ["shortcut", "app", "claude", "other"];


// The Shortcut sends CAPTURE_SECRET; the web app sends the signed-in user's token.
async function authorized(req: Request): Promise<boolean> {
  return secretMatches(bearer(req), Deno.env.get("CAPTURE_SECRET")) || await signedIn(req);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!(await authorized(req))) return json({ error: "Not found" }, 404);
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  let text = "";
  let source = "shortcut";
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    text = String(body.text ?? "");
    if (SOURCES.includes(body.source)) source = body.source;
  } else {
    text = await req.text();
  }
  text = text.trim();
  if (!text) return json({ error: "Nothing to save" }, 400);

  try {
    check(await db.from("inbox").insert({ text, source, embedding: await embed(text) }));
    const { count } = await db.from("inbox").select("id", { count: "exact", head: true }).is("processed_at", null);
    return json({ saved: true, ...captureReply(count) });
  } catch (err) {
    console.error(err);
    return json({ error: "Couldn't save, try again" }, 500);
  }
});
