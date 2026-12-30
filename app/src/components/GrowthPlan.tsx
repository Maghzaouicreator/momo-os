// The plan side of Growth: this week's quest, the roadmap's stages, and how far they are
// from each target role. Quiet by design: the benchmark is a back-end system first.

import { finishQuest, skipQuest, type TodayData } from "../lib/data";
import { friendlyError } from "../lib/errors";
import type { Node } from "../lib/roadmap";
import { OPEN_AT, stageProgress, workNow } from "../lib/roadmap";
import type { Benchmark } from "../lib/roles";
import { sharedGaps } from "../lib/roles";
import { undo } from "../lib/data";
import { useToast } from "./ui";

/** One concrete 30 to 60 minute step for the week. Done logs the time as practice. */
export function QuestCard({ data, reload }: { data: TodayData; reload: () => void }) {
  const toast = useToast();
  const q = data.quest;
  if (!q) {
    return (
      <div className="card">
        <div className="card-label">This week's quest</div>
        <p className="small quiet" style={{ margin: "6px 0 0" }}>No quest yet. It arrives at Sunday's review: one small step, 30 to 60 minutes.</p>
      </div>
    );
  }
  const skill = data.skills.find((s) => s.id === q.skill_id);
  return (
    <div className="card">
      <div className="card-label">This week's quest</div>
      <div className="card-title"><span>{q.title}</span></div>
      <div className="card-line">{[skill?.name, `${q.minutes} min`].filter(Boolean).join(" · ")}</div>
      {q.why && <div className="card-line">Why: {q.why}</div>}
      <div className="card-actions">
        <button className="btn primary" onClick={async () => {
          try {
            const r = await finishQuest(q.id);
            reload();
            toast("Quest done. Time logged.", { label: "Undo", run: () => undo(r.event_id).then(reload) });
          } catch (e) { toast(friendlyError(e, "Couldn't save that")); }
        }}>I did it</button>
        {q.url && <a className="btn" href={q.url} target="_blank" rel="noreferrer" style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>Open</a>}
        <button className="btn text" onClick={async () => {
          try {
            const r = await skipQuest(q.id);
            reload();
            toast("Skipped", { label: "Undo", run: () => undo(r.event_id).then(reload) });
          } catch (e) { toast(friendlyError(e, "Couldn't save that")); }
        }}>Skip</button>
      </div>
    </div>
  );
}

/** Four stages, each with its skills: open, going, done or waiting on a prerequisite. */
export function Roadmap({ nodes, onOpen }: { nodes: Node[]; onOpen: (skillId: string) => void }) {
  const stages = stageProgress(nodes);
  const now = workNow(nodes).slice(0, 3);
  return (
    <div>
      {now.length > 0 && (
        <p className="small" style={{ margin: "0 0 12px" }}>
          <span className="quiet">Work on now: </span>{now.map((n) => n.name).join(", ")}
        </p>
      )}
      {stages.map((s) => (
        <div key={s.n} style={{ marginBottom: 14 }}>
          <div className="area-head">
            <span style={{ fontWeight: 600 }}>{s.n}. {s.name}</span>
            <span className="tiny quiet">{s.percent}%</span>
          </div>
          <div className="chips" style={{ marginTop: 8 }}>
            {nodes.filter((n) => n.stage === s.n).map((n) => (
              <button key={n.id} className="chip" aria-label={`${n.name}: ${LABEL[n.state]}${n.waitingOn.length ? `, needs ${n.waitingOn.join(", ")} first` : ""}`}
                style={{ minHeight: 32, opacity: n.state === "locked" ? 0.55 : 1 }} onClick={() => onOpen(n.skillId)}>
                {n.name}{n.state === "done" ? " ✓" : n.state === "going" ? ` · ${n.percent}%` : n.state === "locked" ? " · waits" : ""}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="tiny quiet" style={{ margin: 0 }}>A skill opens once what it builds on reaches {OPEN_AT}%.</p>
    </div>
  );
}

const LABEL = { done: "finished", going: "in progress", open: "open", locked: "waiting on a prerequisite" } as const;

/** Distance from each target role, closest first, with the gaps that matter most. */
export function RoleBenchmark({ ranked, nameOf }: { ranked: Benchmark[]; nameOf: (roadmapId: string) => string }) {
  if (!ranked.length) return null;
  const shared = sharedGaps(ranked).filter((g) => g.roles >= 3).slice(0, 3);
  return (
    <div>
      {ranked.map((b) => (
        <div key={b.role.id} style={{ marginBottom: 12 }}>
          <div className="area-head">
            <span style={{ fontWeight: 600 }}>{b.role.company}</span>
            <span className="tiny quiet">{b.closeness}% · {b.met}/{b.total} met{b.ready ? " · ready" : ""}</span>
          </div>
          <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${Math.max(b.closeness, 2)}%` }} /></div>
          {b.gaps[0] && (
            <div className="tiny quiet" style={{ marginTop: 4 }}>
              Biggest gap: {nameOf(b.gaps[0].roadmap_id)} ({b.gaps[0].have}% of {b.gaps[0].need}%)
            </div>
          )}
        </div>
      ))}
      {shared.length > 0 && (
        <p className="small" style={{ margin: "8px 0 0" }}>
          <span className="quiet">Helps most roles at once: </span>{shared.map((g) => nameOf(g.roadmap_id)).join(", ")}
        </p>
      )}
      <p className="tiny quiet" style={{ margin: "8px 0 0" }}>
        From job listings read {ranked[0].role.checked_on}. Skills only: years of experience and degrees aren't counted.
      </p>
    </div>
  );
}
