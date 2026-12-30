// Calendar invites by email. An invite is an email from their Gmail with
// a text/calendar part (iCalendar METHOD:REQUEST, or CANCEL), which Gmail and
// Google Calendar show as an invitation with Yes / No / Maybe.
//
// Needs GMAIL_ADDRESS and GMAIL_APP_PASSWORD (a Google app password, which they
// creates and stores themselves). SMTP_HOST / SMTP_PORT / SMTP_SECURE override
// Gmail's SMTP for local tests (the local stack's Mailpit).

import nodemailer from "npm:nodemailer@6.9.16";
import { check, db, type Row } from "./db.ts";

const FROM = Deno.env.get("GMAIL_ADDRESS");
const PASSWORD = Deno.env.get("GMAIL_APP_PASSWORD");
const HOST = Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com";
const PORT = Number(Deno.env.get("SMTP_PORT") ?? 465);
const SECURE = (Deno.env.get("SMTP_SECURE") ?? "true") === "true";

export const invitesReady = () => !!FROM && (!!PASSWORD || HOST !== "smtp.gmail.com");

interface EventRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  status: string;
  place: { name: string; address: string | null } | null;
}

async function loadEvent(eventId: string): Promise<EventRow> {
  return check(
    await db.from("events").select("id, title, starts_at, ends_at, all_day, location, status, place:places(name, address)")
      .eq("id", eventId).single(),
  ) as unknown as EventRow;
}

const where = (e: EventRow) => e.place ? [e.place.name, e.place.address].filter(Boolean).join(", ") : e.location ?? "";

/** What the invitee sees; a change here means they need an update. */
export const fingerprint = (e: EventRow) =>
  JSON.stringify([e.title, e.starts_at, e.ends_at, e.all_day, where(e), e.status]);

// --- iCalendar --------------------------------------------------------------

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dateOnly = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso)).replace(/-/g, "");

/** Lines longer than 75 octets continue on the next line after a space (RFC 5545). */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function ics(
  e: EventRow,
  opts: { method: "REQUEST" | "CANCEL"; sequence: number; organizer: string; organizerName: string; attendees: string[]; tz: string },
): string {
  const end = e.ends_at ?? new Date(Date.parse(e.starts_at) + 3600_000).toISOString();
  const allDayEnd = new Date(Date.parse(e.starts_at) + 86_400_000).toISOString();
  const lines = [
    "BEGIN:VCALENDAR",
    "PRODID:-//Momo OS//Calendar//EN",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    `METHOD:${opts.method}`,
    "BEGIN:VEVENT",
    `UID:${e.id}@momo-os`,
    `DTSTAMP:${utc(new Date().toISOString())}`,
    `SEQUENCE:${opts.sequence}`,
    ...(e.all_day
      ? [`DTSTART;VALUE=DATE:${dateOnly(e.starts_at, opts.tz)}`, `DTEND;VALUE=DATE:${dateOnly(allDayEnd, opts.tz)}`]
      : [`DTSTART:${utc(e.starts_at)}`, `DTEND:${utc(end)}`]),
    `SUMMARY:${esc(e.title)}`,
    ...(where(e) ? [`LOCATION:${esc(where(e))}`] : []),
    `ORGANIZER;CN=${esc(opts.organizerName)}:mailto:${opts.organizer}`,
    ...opts.attendees.map((a) => `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a}`),
    `STATUS:${opts.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

// --- Sending ----------------------------------------------------------------

function transport() {
  return nodemailer.createTransport({
    host: HOST,
    port: PORT,
    secure: SECURE,
    ...(PASSWORD ? { auth: { user: FROM, pass: PASSWORD } } : {}),
  });
}

function when(e: EventRow, tz: string): string {
  const opts: Intl.DateTimeFormatOptions = e.all_day
    ? { timeZone: tz, weekday: "long", month: "long", day: "numeric" }
    : { timeZone: tz, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" };
  return new Intl.DateTimeFormat("en-US", opts).format(new Date(e.starts_at)).replace(/\u202f/g, " ");
}

/** Sends the event to `to` (default: everyone invited), as an invite, an update or a cancellation. */
async function send(eventId: string, to: Row[], kind: "invite" | "update"): Promise<{ sent: string[]; failed: string[] }> {
  if (!invitesReady()) throw new Error("Email invites aren't set up yet: GMAIL_ADDRESS and GMAIL_APP_PASSWORD are missing");
  const e = await loadEvent(eventId);
  const profile = check(await db.from("profile").select("name, timezone").single()) as Row;
  const tz = String(profile.timezone);
  const name = String(profile.name || FROM);
  const everyone = (check(await db.from("event_invites").select("email").eq("event_id", eventId)) as Row[])
    .map((r) => String(r.email));
  const cancel = e.status === "cancelled";
  const mailer = transport();
  const sent: string[] = [];
  const failed: string[] = [];

  for (const inv of to) {
    const sequence = kind === "invite" ? Number(inv.sequence) : Number(inv.sequence) + 1;
    const calendar = ics(e, {
      method: cancel ? "CANCEL" : "REQUEST", sequence, organizer: FROM!, organizerName: name, attendees: everyone, tz,
    });
    const subject = cancel
      ? `Cancelled: ${e.title}`
      : `${kind === "update" ? "Updated invitation" : "Invitation"}: ${e.title} · ${when(e, tz)}`;
    const text = cancel
      ? `${name} cancelled ${e.title} on ${when(e, tz)}.`
      : `${name} invited you to ${e.title} on ${when(e, tz)}${where(e) ? ` at ${where(e)}` : ""}.`;
    try {
      await mailer.sendMail({
        from: { name, address: FROM! },
        to: String(inv.email),
        subject,
        text,
        icalEvent: { method: cancel ? "CANCEL" : "REQUEST", content: calendar },
      });
      await db.from("event_invites").update({
        sequence, sent_fingerprint: fingerprint(e), sent_at: new Date().toISOString(), last_error: null,
      }).eq("id", inv.id);
      sent.push(String(inv.email));
    } catch (err) {
      await db.from("event_invites").update({ last_error: String((err as Error).message ?? err) }).eq("id", inv.id);
      failed.push(String(inv.email));
    }
  }
  return { sent, failed };
}

/** They tapped Send: add these people to the event and send them the invite. */
export async function inviteTo(eventId: string, emails: string[]) {
  const clean = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!clean.length) throw new Error("Add an email address");
  const rows = check(
    await db.from("event_invites").upsert(clean.map((email) => ({ event_id: eventId, email })), {
      onConflict: "event_id,email",
    }).select(),
  ) as Row[];
  return send(eventId, rows, "invite");
}

/** Tick: events that changed (or were cancelled) since the invite went out get an update. */
export async function sendPendingUpdates(): Promise<number> {
  if (!invitesReady()) return 0;
  const invites = check(
    await db.from("event_invites").select("id, event_id, email, sequence, sent_fingerprint").not("sent_at", "is", null),
  ) as Row[];
  let sent = 0;
  const byEvent = new Map<string, Row[]>();
  for (const inv of invites) byEvent.set(String(inv.event_id), [...(byEvent.get(String(inv.event_id)) ?? []), inv]);
  for (const [eventId, rows] of byEvent) {
    const e = await loadEvent(eventId);
    const fp = fingerprint(e);
    const stale = rows.filter((r) => r.sent_fingerprint !== fp);
    if (stale.length) sent += (await send(eventId, stale, "update")).sent.length;
  }
  return sent;
}
