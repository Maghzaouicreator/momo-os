// One field for everything quick: find a person, open a habit, log a catch-up,
// or send a note to tonight's check-in. Built on cmdk (MIT, github.com/pacocoursey/cmdk),
// the engine behind shadcn/ui's Command. Lives on Today and at the top of People.

import { useState } from "react";
import { Command } from "cmdk";
import { addNote, saveNote, type TodayData } from "../lib/data";
import { friendlyError } from "../lib/errors";
import { localDate } from "../lib/time";
import { Avatar } from "./Avatar";
import { Icon, Sheet, useToast } from "./ui";

export function CommandBar(
  { data, reload, onOpenPerson, onOpenCommitment, placeholder = "Find someone, log a catch-up, or note something" }: {
    data: TodayData;
    reload: () => void;
    onOpenPerson: (id: string) => void;
    onOpenCommitment?: (id: string) => void;
    placeholder?: string;
  },
) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="command-trigger" onClick={() => setOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <span>{placeholder}</span>
      </button>
      {open && (
        <CommandSheet data={data} reload={reload} onClose={() => setOpen(false)}
          onOpenPerson={(id) => { setOpen(false); onOpenPerson(id); }}
          onOpenCommitment={onOpenCommitment && ((id) => { setOpen(false); onOpenCommitment(id); })} />
      )}
    </>
  );
}

function CommandSheet(
  { data, reload, onClose, onOpenPerson, onOpenCommitment }: {
    data: TodayData;
    reload: () => void;
    onClose: () => void;
    onOpenPerson: (id: string) => void;
    onOpenCommitment?: (id: string) => void;
  },
) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const q = query.trim();
  const today = localDate(data.profile.timezone);

  // People first: the ones they're most likely after (close circles, then the rest).
  // Typing searches everyone; an empty field suggests who's due for a catch-up.
  const due = data.everyone.filter((p) => (data.status[p.id]?.overdue_days ?? 0) > 0)
    .sort((a, b) => (data.status[b.id]?.overdue_days ?? 0) - (data.status[a.id]?.overdue_days ?? 0)).slice(0, 4);
  const people = q ? data.everyone : due;
  const habits = data.commitments.filter((c) => c.active);

  async function run(work: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    try {
      const message = await work();
      reload();
      onClose();
      toast(message);
    } catch (e) {
      toast(friendlyError(e, "Couldn't save, try again"));
      setBusy(false);
    }
  }
  const logCatchUp = (id: string, name: string) =>
    run(async () => {
      await addNote(id, "Caught up", today);
      return `Logged a catch-up with ${name.split(" ")[0]}`;
    });
  const sendNote = () =>
    run(async () => (await saveNote(q)).message ?? "Saved. I'll sort it at tonight's check-in.");

  return (
    <Sheet onClose={onClose} label="Command bar" tall>
      <Command label="Command bar" className="cmdk" loop
        filter={(value, search) => (value.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}>
        <div className="cmdk-field">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <Command.Input autoFocus value={query} onValueChange={setQuery}
            placeholder="Find someone, log a catch-up, or note something" />
        </div>
        <Command.List className="cmdk-list">
          <Command.Empty className="cmdk-empty">No one or nothing by that name.</Command.Empty>

          <Command.Group heading={q ? "People" : "Due for a catch-up"}>
            {people.map((p) => (
              <Command.Item key={p.id} value={`${p.name} ${p.relationship ?? ""} ${p.company ?? ""}`}
                onSelect={() => onOpenPerson(p.id)} className="cmdk-item">
                <Avatar name={p.name} size={32} />
                <span className="cmdk-text">{p.name}<span className="cmdk-sub">{p.relationship ?? p.company ?? "Open"}</span></span>
              </Command.Item>
            ))}
          </Command.Group>

          <Command.Group heading="Log a catch-up">
            {people.map((p) => (
              <Command.Item key={`log:${p.id}`} value={`log:${p.name}`}
                onSelect={() => logCatchUp(p.id, p.name)} className="cmdk-item">
                <span className="cmdk-icon" aria-hidden="true">{Icon.check}</span>
                <span className="cmdk-text">Talked to {p.name.split(" ")[0]} today</span>
              </Command.Item>
            ))}
          </Command.Group>

          {onOpenCommitment && q && (
            <Command.Group heading="Habits">
              {habits.map((c) => (
                <Command.Item key={c.id} value={`habit:${c.display_title}`} onSelect={() => onOpenCommitment(c.id)}
                  className="cmdk-item">
                  <span className="cmdk-icon" aria-hidden="true">{Icon.list}</span>
                  <span className="cmdk-text">{c.display_title}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
          {q && (
            <Command.Group heading="Note" forceMount>
              <Command.Item value={`note:${q}`} onSelect={sendNote} forceMount className="cmdk-item">
                <span className="cmdk-icon" aria-hidden="true">{Icon.chat}</span>
                <span className="cmdk-text">Send “{q}”<span className="cmdk-sub">Claude acts on it now, or at tonight's check-in</span></span>
              </Command.Item>
            </Command.Group>
          )}

        </Command.List>
      </Command>
    </Sheet>
  );
}
