import { useEffect, useState } from "react";
import { cancelEvent, type Invite, loadInvites, logOccurrence, saveEvent, sendInvites, undo } from "../lib/data";
import type { CalendarEvent, Goal, Place } from "../lib/types";
import { areaColor, areaName } from "../lib/areas";
import { atLocal, localDate } from "../lib/time";
import { Sheet, useToast } from "./ui";
import { friendlyError } from "../lib/errors";

function localTime(tz: string, iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date(iso));
}

export function travelLabel(e: CalendarEvent): string {
  if (!e.travel_minutes) return "";
  const by = { transit: "by transit", place: "from home", manual: "set by hand", default: "estimate" }[e.travel_source ?? "default"];
  return `${e.travel_minutes} min ${by}`;
}

function plusHour(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${String(Math.min(h + 1, 23)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Add or edit one event. Recurring things are commitments, not events. */
export function EventSheet(
  { event, defaultDate, defaultTime = "09:00", defaultEnd, tz, places, goals, tracked = true, onClose, onSaved }: {
    event: CalendarEvent | null;
    defaultDate: string;
    defaultTime?: string;
    defaultEnd?: string;
    tz: string;
    places: Place[];
    goals: Goal[];
    /** false for a routine's block (work): nothing to mark done. */
    tracked?: boolean;
    onClose: () => void;
    onSaved: () => void;
  },
) {
  const toast = useToast();
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(event ? localDate(tz, new Date(event.starts_at)) : defaultDate);
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [start, setStart] = useState(event && !event.all_day ? localTime(tz, event.starts_at) : defaultTime);
  const [end, setEnd] = useState(
    event?.ends_at && !event.all_day ? localTime(tz, event.ends_at) : event ? "" : defaultEnd ?? plusHour(defaultTime),
  );
  const [location, setLocation] = useState(event?.location ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [goalId, setGoalId] = useState<string | null>(event?.goal_id ?? null);
  const [own, setOwn] = useState(event?.private ?? false);
  // Private anyway when its life area (or its commitment) is private.
  const inherited = goals.some((g) => g.id === goalId && g.private) || (!!event?.is_private && !event.private);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim() || !date) return;
    setBusy(true);
    try {
      const startsAt = atLocal(tz, date, allDay ? "00:00" : start);
      let endsAt = !allDay && end ? atLocal(tz, date, end) : null;
      if (endsAt && endsAt < startsAt) endsAt = new Date(endsAt.getTime() + 86_400_000); // ends after midnight
      const r = await saveEvent(event?.id ?? null, {
        title: title.trim(), starts_at: startsAt, ends_at: endsAt, all_day: allDay, location, notes, goal_id: goalId, private: own,
      });
      onSaved();
      onClose();
      toast(event ? "Event updated" : "Event added", { label: "Undo", run: () => undo(r.event_id).then(onSaved) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
      setBusy(false);
    }
  }

  async function cancel() {
    if (!event) return;
    const r = await cancelEvent(event.id);
    onSaved();
    onClose();
    toast("Event cancelled", { label: "Undo", run: () => undo(r.event_id).then(onSaved) });
  }

  const matched = places.find((p) => location.toLowerCase().includes(p.name.toLowerCase()));

  return (
    <Sheet tall label={event ? "Edit event" : "New event"} onClose={onClose}>
      <h2>{event ? "Edit event" : "New event"}</h2>
      <label className="lbl" htmlFor="ev-title">What</label>
      <input id="ev-title" className="field" autoFocus={!event} value={title} placeholder="Dentist checkup"
        onChange={(e) => setTitle(e.target.value)} />

      <label className="lbl" htmlFor="ev-date">Day</label>
      <input id="ev-date" className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

      <label className="lbl" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
      </label>
      {!allDay && (
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ flex: 1 }}>
            <label className="lbl" htmlFor="ev-start">Starts</label>
            <input id="ev-start" className="field" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <label className="lbl" htmlFor="ev-end">Ends (optional)</label>
            <input id="ev-end" className="field" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
      )}

      <label className="lbl" htmlFor="ev-where">Where</label>
      <input id="ev-where" className="field" list="ev-places" value={location} placeholder="A saved place or an address"
        onChange={(e) => setLocation(e.target.value)} />
      <datalist id="ev-places">{places.map((p) => <option key={p.id} value={p.name} />)}</datalist>
      {event && event.location === location && (event.address || event.travel_minutes) && (
        <div className="tiny quiet" style={{ marginTop: 6 }}>
          {[event.address, travelLabel(event)].filter(Boolean).join(" · ")}
        </div>
      )}
      {location.trim() && !allDay && !(event && event.location === location) && (
        <div className="tiny quiet" style={{ marginTop: 6 }}>
          {matched
            ? matched.travel_minutes > 0
              ? `${matched.name}: ${matched.travel_minutes} min from home. You'll get a leave-by time.`
              : `${matched.name}: no travel needed.`
            : "Not a saved place yet: leave-by uses your default travel time. Add it in Settings → Places."}
        </div>
      )}

      {event?.commitment_id && (
        <div className="banner" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ flex: 1 }}>
            Part of your {tracked ? "commitment" : "routine"}. Moving this block keeps the rest of the schedule.
          </span>
          {tracked && <button className="btn primary" onClick={async () => {
            try {
              const r = await logOccurrence(event.commitment_id!, "done");
              onSaved();
              onClose();
              toast("Done", { label: "Undo", run: () => undo(r.event_id).then(onSaved) });
            } catch (err) {
              toast(friendlyError(err, "Couldn't save"));
            }
          }}>Mark done</button>}
        </div>
      )}

      {goals.length > 0 && (
        <>
          <span className="lbl">Life area</span>
          <div className="chips">
            {goals.map((g) => (
              <button key={g.id} className="chip area-chip" aria-pressed={goalId === g.id}
                style={{ "--area": areaColor(g) } as React.CSSProperties}
                onClick={() => setGoalId(goalId === g.id ? null : g.id)}>
                {areaName(g)}
              </button>
            ))}
          </div>
        </>
      )}

      <label className="lbl">On your lock screen and lists</label>
      {inherited
        ? <div className="small quiet">Private: its life area is private.</div>
        : (
          <div className="segmented">
            <button aria-selected={!own} onClick={() => setOwn(false)}>Show the title</button>
            <button aria-selected={own} onClick={() => setOwn(true)}>Private</button>
          </div>
        )}

      <label className="lbl" htmlFor="ev-notes">Notes</label>
      <textarea id="ev-notes" className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />

      {event && <InviteSection eventId={event.id} />}

      <button className="btn primary block" style={{ marginTop: 16 }} disabled={busy || !title.trim() || !date} onClick={save}>
        {busy ? "Saving…" : event ? "Save" : "Add event"}
      </button>
      {event && <button className="btn text block" style={{ marginTop: 8 }} onClick={cancel}>Cancel this event</button>}
    </Sheet>
  );
}

/** Invite people by email: a real calendar invite from their Gmail. Moves and
 *  cancellations reach them automatically. */
function InviteSection({ eventId }: { eventId: string }) {
  const toast = useToast();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    loadInvites(eventId).then(setInvites).catch(() => setInvites([]));
  }, [eventId]);
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  async function send() {
    setSending(true);
    try {
      const r = await sendInvites(eventId, [email.trim()]);
      setInvites(await loadInvites(eventId));
      if (r.failed.length) toast(`Couldn't send to ${r.failed.join(", ")}`);
      else {
        toast(`Invite sent to ${r.sent.join(", ")}`);
        setEmail("");
      }
    } catch (e) {
      toast(friendlyError(e, "Couldn't send the invite"));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <label className="lbl" htmlFor="ev-invite">Invite</label>
      {invites.map((i) => (
        <div key={i.email} className="tiny" style={{ margin: "4px 0", color: i.last_error ? "var(--accent)" : undefined }}>
          {i.email} · {i.last_error ? "not sent" : i.sent_at ? "invited" : "sending"}
        </div>
      ))}
      <div style={{ display: "flex", gap: 8 }}>
        <input id="ev-invite" className="field" type="email" inputMode="email" autoComplete="email" placeholder="their@email.com"
          value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: 1 }} />
        <button className="btn" disabled={!valid || sending} onClick={send}>{sending ? "Sending…" : "Send"}</button>
      </div>
      <div className="tiny quiet" style={{ marginTop: 6 }}>From your Gmail, as a calendar invite. If you move or cancel this, they get the update.</div>
    </>
  );
}
