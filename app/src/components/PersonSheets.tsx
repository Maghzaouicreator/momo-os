// The few things they edit by hand on People: a person's card (or a new person),
// a note, a thread. Claude does the rest from their check-ins.

import { useState } from "react";
import { Sheet, useToast } from "./ui";
import { addNote, savePerson, saveThread, undo, type PersonFields } from "../lib/data";
import type { Circle, Closeness, Person, Thread } from "../lib/types";
import { CIRCLES, CLOSENESS } from "../lib/types";
import { friendlyError } from "../lib/errors";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** New person (person null: just a name and a circle to start) or their whole card. */
export function PersonSheet(
  { person, onClose, onSaved, onCreated }: {
    person: Person | null;
    onClose: () => void;
    onSaved: () => void;
    onCreated?: (id: string) => void;
  },
) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    name: person?.name ?? "",
    circle: person?.circle ?? ("friend" as Circle),
    closeness: person?.closeness ?? null as Closeness | null, // null on a new person: follows the circle
    relationship: person?.relationship ?? "",
    role: person?.role ?? "",
    company: person?.company ?? "",
    met_at: person?.met_at ?? "",
    met_on: person?.met_on ?? "",
    country: person?.country ?? "",
    email: person?.email ?? "",
    phone: person?.phone ?? "",
    summary: person?.summary ?? "",
  });
  const [bMonth, setBMonth] = useState(person?.birthday?.slice(0, 2) ?? "");
  const [bDay, setBDay] = useState(person?.birthday?.slice(3, 5) ?? "");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const emailOk = !f.email.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim());

  async function save() {
    setBusy(true);
    try {
      const fields: PersonFields = person ? { ...f, closeness: f.closeness ?? person.closeness } : { name: f.name, circle: f.circle };
      if (!person && f.closeness) fields.closeness = f.closeness;
      if (person) fields.birthday = bMonth && bDay ? `${bMonth}-${bDay}` : "";
      const r = await savePerson(person?.id ?? null, fields);
      onSaved();
      onClose();
      toast(person ? "Saved" : `Added ${f.name.trim()}`, { label: "Undo", run: () => undo(r.event_id).then(onSaved) });
      if (!person) onCreated?.(r.id);
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    } finally {
      setBusy(false);
    }
  }

  const closeness = f.closeness ?? (f.circle === "family" ? "inner" : f.circle === "friend" ? "close" : "known");

  return (
    <Sheet tall={!!person} label={person ? `Edit ${person.name}` : "Add someone"} onClose={onClose}>
      <h2>{person ? "Edit" : "Add someone"}</h2>
      {!person && <div className="sub">Just a name and how you know them. Claude fills in the rest as you talk about them.</div>}

      <label className="lbl" htmlFor="p-name">Name</label>
      <input id="p-name" className="field" autoFocus={!person} value={f.name} onChange={set("name")} />

      <span className="lbl">Circle</span>
      <div className="chips">
        {CIRCLES.map((c) => (
          <button key={c.value} className="chip" aria-pressed={f.circle === c.value}
            onClick={() => setF({ ...f, circle: c.value })}>{c.label}</button>
        ))}
      </div>

      <span className="lbl">Keep in touch</span>
      <div className="segmented" role="tablist" aria-label="Closeness">
        {CLOSENESS.map((c) => (
          <button key={c.value} role="tab" aria-selected={closeness === c.value}
            onClick={() => setF({ ...f, closeness: c.value })}>{c.label}</button>
        ))}
      </div>
      <div className="tiny quiet">{CLOSENESS.find((c) => c.value === closeness)!.rhythm[0].toUpperCase() +
        CLOSENESS.find((c) => c.value === closeness)!.rhythm.slice(1)}</div>

      {person && (
        <>
          <label className="lbl" htmlFor="p-summary">Things to know</label>
          <textarea id="p-summary" className="field" value={f.summary} onChange={set("summary")}
            placeholder="Who they are: family, work, where they live, what they love" />

          <label className="lbl" htmlFor="p-rel">Who they are to you</label>
          <input id="p-rel" className="field" value={f.relationship} onChange={set("relationship")} placeholder="Cousin, teammate, mentor" />

          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ flex: 1 }}>
              <label className="lbl" htmlFor="p-role">Role</label>
              <input id="p-role" className="field" value={f.role} onChange={set("role")} />
            </div>
            <div style={{ flex: 1 }}>
              <label className="lbl" htmlFor="p-company">Company</label>
              <input id="p-company" className="field" value={f.company} onChange={set("company")} />
            </div>
          </div>

          <label className="lbl" htmlFor="p-met">How you met</label>
          <input id="p-met" className="field" value={f.met_at} onChange={set("met_at")} placeholder="A conference, through a friend" />
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ flex: 1 }}>
              <label className="lbl" htmlFor="p-meton">When</label>
              <input id="p-meton" className="field" type="date" value={f.met_on} onChange={set("met_on")} />
            </div>
            <div style={{ flex: 1 }}>
              <label className="lbl" htmlFor="p-country">From</label>
              <input id="p-country" className="field" value={f.country} onChange={set("country")} placeholder="Country" />
            </div>
          </div>

          <span className="lbl">Birthday</span>
          <div style={{ display: "flex", gap: 8 }}>
            <select className="field" aria-label="Birthday month" value={bMonth} onChange={(e) => setBMonth(e.target.value)}>
              <option value="">Month</option>
              {MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
            </select>
            <select className="field" aria-label="Birthday day" value={bDay} onChange={(e) => setBDay(e.target.value)}>
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => (
                <option key={d} value={d}>{Number(d)}</option>
              ))}
            </select>
          </div>

          <label className="lbl" htmlFor="p-email">Email</label>
          <input id="p-email" className="field" type="email" value={f.email} onChange={set("email")} />
          {!emailOk && <div className="tiny quiet">That doesn't look like an email yet.</div>}
          <label className="lbl" htmlFor="p-phone">Phone</label>
          <input id="p-phone" className="field" type="tel" value={f.phone} onChange={set("phone")} />
        </>
      )}

      <button className="btn primary block" style={{ marginTop: 16 }}
        disabled={busy || !f.name.trim() || !emailOk || (!!bMonth !== !!bDay)} onClick={save}>
        {busy ? "Saving…" : person ? "Save" : "Add"}
      </button>
    </Sheet>
  );
}

/** A note they write themselves: it goes on their timeline. */
export function NoteSheet(
  { person, today, onClose, onSaved }: { person: Person; today: string; onClose: () => void; onSaved: () => void },
) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const r = await addNote(person.id, text, date);
      onSaved();
      onClose();
      toast("Note added", { label: "Undo", run: () => undo(r.event_id).then(onSaved) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet label={`Note about ${person.name}`} onClose={onClose}>
      <h2>Note</h2>
      <div className="sub">What happened with {person.name.split(" ")[0]}, in a line or two.</div>
      <textarea className="field" autoFocus value={text} onChange={(e) => setText(e.target.value)}
        aria-label="What happened" placeholder="Lunch at the office, she's training for a marathon" />
      <label className="lbl" htmlFor="n-date">When</label>
      <input id="n-date" className="field" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      <button className="btn primary block" style={{ marginTop: 16 }} disabled={busy || !text.trim() || !date} onClick={save}>
        {busy ? "Saving…" : "Add note"}
      </button>
    </Sheet>
  );
}

/** Something to come back to: with a date it shows on Today when it's close. */
export function ThreadSheet(
  { person, thread, onClose, onSaved }: { person: Person; thread: Thread | null; onClose: () => void; onSaved: () => void },
) {
  const toast = useToast();
  const [title, setTitle] = useState(thread?.title ?? "");
  const [due, setDue] = useState(thread?.due_on ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const r = await saveThread(thread?.id ?? null, person.id, title, due || null);
      onSaved();
      onClose();
      toast(thread ? "Saved" : "Thread added", { label: "Undo", run: () => undo(r.event_id).then(onSaved) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet label={thread ? "Edit thread" : "New thread"} onClose={onClose}>
      <h2>{thread ? "Edit thread" : "Something to come back to"}</h2>
      <div className="sub">Something {person.name.split(" ")[0]} mentioned. With a date, it shows on Today when it's close.</div>
      <input className="field" autoFocus={!thread} value={title} onChange={(e) => setTitle(e.target.value)}
        aria-label="What" placeholder="Job interview, moving to Denver, the intro I promised" />
      <label className="lbl" htmlFor="t-date">When (optional)</label>
      <input id="t-date" className="field" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      <button className="btn primary block" style={{ marginTop: 16 }} disabled={busy || !title.trim()} onClick={save}>
        {busy ? "Saving…" : thread ? "Save" : "Add"}
      </button>
    </Sheet>
  );
}
