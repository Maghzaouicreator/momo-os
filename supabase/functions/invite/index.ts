// Invite people to an event by email, from their Gmail.
// Called by the web app when they tap Send in an event.
//
// POST /functions/v1/invite
// Authorization: Bearer <user access token>
// {"event_id": "...", "emails": ["someone@example.com"]}

import { invitesReady, inviteTo } from "../_shared/invite.ts";
import { CORS, json, signedIn } from "../_shared/web.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!(await signedIn(req))) return json({ error: "Not found" }, 404);
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!invitesReady()) return json({ error: "Email invites aren't set up yet (Gmail app password missing)" }, 503);

  const body = await req.json().catch(() => ({}));
  const eventId = String(body.event_id ?? "");
  const emails = Array.isArray(body.emails) ? body.emails.map(String) : [];
  if (!eventId || !emails.length) return json({ error: "Needs event_id and emails" }, 400);

  try {
    return json(await inviteTo(eventId, emails));
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
