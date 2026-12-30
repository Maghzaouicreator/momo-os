import { useState } from "react";
import { undo } from "../lib/data";
import type { LogEvent } from "../lib/types";
import { clock } from "../lib/time";
import { Icon, Sheet, useToast } from "./ui";
import { useTalk } from "./Talk";
import { friendlyError } from "../lib/errors";

const GROUPS: { key: string; label: string; match: (e: LogEvent) => boolean }[] = [
  { key: "logged", label: "Logged", match: (e) => e.table_name === "occurrences" },
  { key: "drafted", label: "Drafted", match: (e) => e.table_name === "drafts" && e.action === "insert" },
  { key: "created", label: "Created", match: (e) => e.action === "insert" },
  { key: "updated", label: "Updated", match: () => true },
];

/** Every change the check-in made, in plain words, each with Undo. */
export function ReceiptSheet(
  { events, checkinAt, tz, onClose, onChanged }: {
    events: LogEvent[];
    checkinAt: string | null;
    tz: string;
    onClose: () => void;
    onChanged: () => void;
  },
) {
  const toast = useToast();
  const { here, talk } = useTalk();
  const [undone, setUndone] = useState<Set<string>>(new Set(events.filter((e) => e.undone_at).map((e) => e.id)));

  const grouped = new Map<string, LogEvent[]>();
  for (const e of events) {
    const g = GROUPS.find((g) => g.match(e))!;
    grouped.set(g.key, [...(grouped.get(g.key) ?? []), e]);
  }
  const live = events.filter((e) => !undone.has(e.id)).length;

  async function undoOne(e: LogEvent) {
    try {
      await undo(e.id);
      setUndone(new Set([...undone, e.id]));
      onChanged();
    } catch (err) {
      toast(friendlyError(err, "Couldn't undo"));
    }
  }

  return (
    <Sheet tall label="Check-in receipt" onClose={onClose}>
      <div style={{ display: "flex", alignItems: "baseline" }}>
        <h2 style={{ flex: 1 }}>{checkinAt ? `Check-in · ${clock(checkinAt, tz)}` : "Last check-in"}</h2>
        <span className="quiet small">{live} {live === 1 ? "change" : "changes"}</span>
      </div>
      {events.length === 0 && <div className="empty">Nothing changed in the last check-in.</div>}
      {GROUPS.map((g) => {
        const list = grouped.get(g.key);
        if (!list) return null;
        return (
          <div className="receipt-group" key={g.key}>
            <div className="section-label" style={{ margin: 0 }}>{g.label}</div>
            {list.map((e) => (
              <div key={e.id} className={`receipt-line${undone.has(e.id) ? " undone" : ""}`}>
                <span>{e.summary}</span>
                {!undone.has(e.id) && <button className="btn text" onClick={() => undoOne(e)}>Undo</button>}
              </div>
            ))}
          </div>
        );
      })}
      <button className="btn block" style={{ marginTop: 20 }} onClick={() => { onClose(); talk(); }}>
        {here ? "Tell Momo what to fix" : <>Fix something in Claude{Icon.external}</>}
      </button>
    </Sheet>
  );
}
