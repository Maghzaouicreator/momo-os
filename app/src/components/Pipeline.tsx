// The networking pipeline (found → drafted → sent → replied → chat booked →
// followed up). Moved from Growth into People: a board on desktop, stage chips
// and rows on the phone.

import { useState } from "react";
import { Collapsible, Icon } from "./ui";
import type { Person, Stage } from "../lib/types";
import { STAGES } from "../lib/types";

export function Pipeline(
  { people, wide, onOpen }: { people: Person[]; wide: boolean; onOpen: (id: string) => void },
) {
  const [stageFilter, setStageFilter] = useState<Stage | null>(null);

  if (people.length === 0) {
    return <div className="empty">No one in the pipeline yet. Start a networking session in Claude.</div>;
  }

  if (wide) {
    return (
      <div className="board">
        {STAGES.map((st) => {
          const col = people.filter((p) => p.stage === st.value);
          return (
            <div key={st.value} className="board-col">
              <div className="board-head">{st.label}<span className="tiny quiet">{col.length}</span></div>
              {col.map((p) => (
                <button key={p.id} className="board-card" onClick={() => onOpen(p.id)}>
                  <div style={{ fontWeight: 550 }}>{p.name}</div>
                  <div className="tiny quiet">{[p.company, sinceLabel(p.last_contact_at)].filter(Boolean).join(" · ")}</div>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  const shown = people.filter((p) => !stageFilter || p.stage === stageFilter);
  const row = (p: Person, withSince = false) => (
    <button key={p.id} className="row" onClick={() => onOpen(p.id)}>
      <div className="row-main">
        <div className="row-title">{p.name}</div>
        <div className="row-sub">
          {[p.company, STAGES.find((s) => s.value === p.stage)?.label, withSince && sinceLabel(p.last_contact_at)]
            .filter(Boolean).join(" · ")}
        </div>
      </div>
      <span className="chev">{Icon.chev}</span>
    </button>
  );

  return (
    <>
      <div className="chips" style={{ marginBottom: 4 }}>
        {STAGES.map((st) => {
          const n = people.filter((p) => p.stage === st.value).length;
          if (!n) return null;
          return (
            <button key={st.value} className="chip" aria-pressed={stageFilter === st.value}
              onClick={() => setStageFilter(stageFilter === st.value ? null : st.value)}>
              {st.label} {n}
            </button>
          );
        })}
      </div>
      {(stageFilter ? shown : shown.slice(0, 8)).map((p) => row(p, true))}
      {!stageFilter && shown.length > 8 && (
        <Collapsible label={`All ${shown.length} people`}>{shown.slice(8).map((p) => row(p))}</Collapsible>
      )}
    </>
  );
}

function sinceLabel(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}
