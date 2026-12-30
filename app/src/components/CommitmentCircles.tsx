// Today's commitments as a row of small circles: read, chess, gym, flowers…
// A tap marks it done, a second tap undoes it. Holding a circle opens the commitment.
// No percentages: done is a filled circle, that's all.

import { useRef, useState } from "react";
import { logOccurrence, undo, undoOccurrence } from "../lib/data";
import type { CommitmentStatus, Occurrence } from "../lib/types";
import { friendlyError } from "../lib/errors";

import { BellMark, Icon, useToast } from "./ui";

export function CommitmentCircles(
  { circles, occurrencesToday, reload, onOpen }: {
    circles: CommitmentStatus[];
    occurrencesToday: Occurrence[];
    reload: () => void;
    onOpen: (id: string) => void;
  },
) {
  const toast = useToast();
  // What they just tapped, shown at once while the save runs: id → done or not.
  const [pending, setPending] = useState<Map<string, boolean>>(new Map());
  // The event behind a done they logged in this session, so a second tap can undo it directly.
  const logged = useRef(new Map<string, string>());
  const held = useRef<{ timer: number | null; fired: boolean }>({ timer: null, fired: false });
  // Circles with a save in flight: a second tap waits for the first, so a double tap can't undo too early.
  const saving = useRef(new Set<string>());

  if (circles.length === 0) return null;

  const isDone = (c: CommitmentStatus) => pending.get(c.id) ?? c.done_today;

  async function toggle(c: CommitmentStatus) {
    if (saving.current.has(c.id)) return;
    saving.current.add(c.id);
    const next = !isDone(c);
    setPending((m) => new Map(m).set(c.id, next));
    try {
      if (next) {
        const r = await logOccurrence(c.id, "done");
        logged.current.set(c.id, r.event_id);
      } else {
        const ev = logged.current.get(c.id);
        if (ev) await undo(ev);
        else {
          const occ = [...occurrencesToday].reverse().find((o) => o.commitment_id === c.id && o.status === "done");
          if (!occ) throw new Error("Couldn't find that to undo");
          await undoOccurrence(occ.id);
        }
        logged.current.delete(c.id);
      }
      reload();
    } catch (e) {
      toast(friendlyError(e, "Couldn't save, try again"));
    } finally {
      saving.current.delete(c.id);
      // Let the reload land before dropping the local state, so the circle doesn't flicker back.
      setTimeout(() => setPending((m) => { const n = new Map(m); n.delete(c.id); return n; }), 1200);
    }
  }

  const press = (c: CommitmentStatus) => {
    held.current.fired = false;
    held.current.timer = window.setTimeout(() => { held.current.fired = true; onOpen(c.id); }, 550);
  };
  const release = () => { if (held.current.timer) window.clearTimeout(held.current.timer); held.current.timer = null; };

  return (
    <>
      <div className="section-label section-bell"><BellMark />Commitments</div>
      <div className="circles-row" role="list">
        {circles.map((c) => {
          const done = isDone(c);
          return (
            <button
              key={c.id}
              role="listitem"
              className={`circle-item${done ? " done" : ""}`}
              aria-pressed={done}
              aria-label={`${c.display_title}: ${done ? "done today, tap to undo" : "tap when done"}. Hold to open.`}
              onPointerDown={() => press(c)}
              onPointerUp={release}
              onPointerLeave={release}
              onPointerCancel={release}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => { if (!held.current.fired) toggle(c); }}
            >
              <span className="circle-dot" aria-hidden>{done ? Icon.check : initial(c.display_title)}</span>
              <span className="circle-name">{c.display_title}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

const initial = (title: string) => (title.trim()[0] ?? "·").toUpperCase();
