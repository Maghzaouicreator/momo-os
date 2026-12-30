// Networking as a board: a funnel of where everyone is, then the stages as a
// kanban that scrolls sideways on the phone (after Kibo UI's Kanban, MIT). Tapping
// a card opens one person: their stage as a path of dots, why they matter, the
// draft that's ready (with the same actions as on Today), and the next stage.

import { useState } from "react";
import type { TodayData } from "../lib/data";
import { setPersonStage, undo } from "../lib/data";
import type { Person, Stage } from "../lib/types";
import { STAGES } from "../lib/types";
import { friendlyError } from "../lib/errors";
import { Avatar } from "./Avatar";
import { DecisionCard } from "./DecisionCards";
import { Sheet, useToast } from "./ui";

const FUNNEL = ["#d6d6fc", "#b9b9fa", "#8e8ef7", "#6a6af6", "#4a4af4", "#3b3bd9"];

export function NetworkBoard(
  { data, reload, onOpen }: { data: TodayData; reload: () => void; onOpen: (id: string) => void },
) {
  const [picked, setPicked] = useState<Person | null>(null);
  const people = data.people;
  if (people.length === 0) {
    return <div className="empty">No one in the pipeline yet. Start a networking session in Claude.</div>;
  }
  const counts = STAGES.map((s) => people.filter((p) => p.stage === s.value).length);
  const max = Math.max(1, ...counts);
  const chats = people.filter((p) => p.stage === "chat_booked" || p.stage === "followed_up").length;

  return (
    <>
      <section className="funnel" aria-label="Where everyone is">
        <div className="funnel-head"><span>Where everyone is</span><span>{chats} {chats === 1 ? "chat" : "chats"} so far</span></div>
        {STAGES.map((s, i) => (
          <div key={s.value} className="funnel-row">
            <span className="funnel-label">{s.label}</span>
            <span className="funnel-track"><span style={{ width: `${(counts[i] / max) * 100}%`, background: FUNNEL[i] }} /></span>
            <span className="funnel-n">{counts[i]}</span>
          </div>
        ))}
      </section>

      <div className="kanban" role="list" aria-label="Pipeline by stage">
        {STAGES.map((s) => {
          const col = people.filter((p) => p.stage === s.value);
          return (
            <section key={s.value} className="kanban-col" role="listitem" aria-label={`${s.label}, ${col.length}`}>
              <div className="kanban-head"><span>{s.label}</span><span>{col.length}</span></div>
              {col.length === 0 && <div className="kanban-empty">No one here</div>}
              {col.map((p) => (
                <button key={p.id} className="kanban-card" onClick={() => setPicked(p)}>
                  <span className="kanban-who">
                    <Avatar name={p.name} size={28} />
                    <span className="kanban-text">
                      <span className="kanban-name">{p.name}</span>
                      <span className="kanban-co">{p.company ?? p.role ?? ""}</span>
                    </span>
                  </span>
                  <span className="kanban-note">{noteFor(p, data)}</span>
                </button>
              ))}
            </section>
          );
        })}
      </div>
      <p className="kanban-hint">Swipe sideways for later stages · tap someone to act</p>

      {picked && (
        <PersonFocus person={people.find((p) => p.id === picked.id) ?? picked} data={data} reload={reload}
          onClose={() => setPicked(null)} onOpen={() => { setPicked(null); onOpen(picked.id); }} />
      )}
    </>
  );
}

function PersonFocus(
  { person, data, reload, onClose, onOpen }: { person: Person; data: TodayData; reload: () => void; onClose: () => void; onOpen: () => void },
) {
  const toast = useToast();
  const at = STAGES.findIndex((s) => s.value === person.stage);
  const next = STAGES[at + 1];
  const pending = data.drafts.find((d) => d.person_id === person.id && d.status === "pending");
  const approved = data.drafts.find((d) => d.person_id === person.id && d.status === "approved");

  async function advance(stage: Stage) {
    try {
      const r = await setPersonStage(person.id, stage);
      reload();
      toast(`${person.name.split(" ")[0]} moved to ${STAGES.find((s) => s.value === stage)!.label}`,
        { label: "Undo", run: () => undo(r.event_id).then(reload) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't move them"));
    }
  }

  return (
    <Sheet label={person.name} onClose={onClose} tall>
      <div className="focus-head">
        <Avatar name={person.name} size={60} />
        <span>
          <span className="focus-name">{person.name}</span>
          <span className="focus-role">{[person.role, person.company].filter(Boolean).join(" · ")}</span>
        </span>
      </div>
      {person.why_relevant && <p className="focus-why">{person.why_relevant}</p>}

      <div className="stage-path" aria-label={`Stage: ${STAGES[at]?.label}`}>
        <span className="stage-line" />
        <span className="stage-fill" style={{ width: `${(Math.max(0, at) / (STAGES.length - 1)) * 100}%` }} />
        {STAGES.map((s, i) => (
          <span key={s.value} className={`stage-stop${i <= at ? " on" : ""}${i === at ? " now" : ""}`}>
            <span className="stage-dot" />
            <span className="stage-label">{s.label}</span>
          </span>
        ))}
      </div>

      {(pending || approved) && (
        <div className="focus-draft">
          <div className="focus-draft-label">{pending ? "Your message, ready" : "Approved, waiting to go out"}</div>
          <DecisionCard decision={pending ? { kind: "draft", id: pending.id, draft: pending } : { kind: "sent-check", id: approved!.id, draft: approved! }}
            data={data} reload={reload} />
        </div>
      )}

      <div className="card-actions" style={{ marginTop: 16 }}>
        {next && <button className="btn primary" onClick={() => advance(next.value)}>Move to {next.label}</button>}
        <button className="btn" onClick={onOpen}>Their page</button>
      </div>
    </Sheet>
  );
}

function noteFor(p: Person, data: TodayData): string {
  if (data.drafts.some((d) => d.person_id === p.id && d.status === "pending")) return "Draft waiting for you";
  if (data.drafts.some((d) => d.person_id === p.id && d.status === "approved")) return "Did it go out?";
  if (!p.last_contact_at) return "No contact yet";
  const days = Math.floor((Date.now() - Date.parse(p.last_contact_at)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}
