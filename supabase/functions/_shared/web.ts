// What every function the web app calls needs: CORS, JSON replies, and "is this them?".

import { bearer } from "./auth.ts";
import { db } from "./db.ts";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS } });
}

/** True for the signed-in owner. Sign-ups are off, so any valid user is them. */
export async function signedIn(req: Request): Promise<boolean> {
  const token = bearer(req);
  if (!token) return false;
  const { data } = await db.auth.getUser(token);
  return !!data.user;
}
