import { useState } from "react";
import { addEvidence, type TodayData } from "../lib/data";
import type { Skill } from "../lib/types";
import type { Evidence } from "../lib/progress";
import { progressOf, RECIPE_NAMES } from "../lib/progress";
import { OPEN_AT } from "../lib/roadmap";
import { friendlyError } from "../lib/errors";
import { Sheet, useToast } from "./ui";

const KINDS: { value: Evidence["kind"]; label: string }[] = [
  { value: "practice", label: "Practice" },
  { value: "course", label: "Course" },
  { value: "project", label: "Project" },
];

const kindLine = (e: Evidence) => {
  if (e.kind === "project") {
    return [e.scope === "client" ? "Client project" : "Personal project", e.people_helped ? `${e.people_helped} people helped` : null, e.outcome]
      .filter(Boolean).join(" · ");
  }
  return `${e.kind === "course" ? (e.finished ? "Course, finished" : "Course") : "Practice"} · ${e.hours} h`;
};

/** A skill: how far along, what backs it, and a form to log what they just did. */
export function SkillSheet(
  { skill, data, reload, onClose }: { skill: Skill; data: TodayData; reload: () => void; onClose: () => void },
) {
  const toast = useToast();
  const topic = data.roadmap.find((r) => r.id === skill.roadmap_id);
  const resources = data.resources.filter((r) => r.skill_id === skill.id);
  const evidence = data.evidence.filter((e) => e.skill_id === skill.id);
  const progress = progressOf(skill, evidence);
  // What this builds on, if they haven't got going on it yet.
  const waitingOn = (topic?.requires ?? []).flatMap((id) => {
    const s = data.skills.find((x) => x.roadmap_id === id);
    return s && progressOf(s, data.evidence.filter((e) => e.skill_id === s.id)).percent < OPEN_AT ? [s.name] : [];
  });
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Evidence["kind"]>("practice");
  const [title, setTitle] = useState("");
  const [hours, setHours] = useState("");
  const [finished, setFinished] = useState(false);
  const [client, setClient] = useState(false);
  const [people, setPeople] = useState("");
  const [outcome, setOutcome] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await addEvidence({
        skillId: skill.id, kind, title: title.trim(), hours: Number(hours) || 0, finished: kind === "course" && finished,
        scope: kind === "project" && client ? "client" : "personal", people: people ? Number(people) : null,
        outcome: outcome.trim() || null,
      });
      toast("Logged");
      setAdding(false); setTitle(""); setHours(""); setFinished(false); setClient(false); setPeople(""); setOutcome("");
      reload();
    } catch (e) {
      toast(friendlyError(e, "Couldn't save that"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet tall label={skill.name} onClose={onClose}>
      <h2>{skill.name}</h2>
      <div className="sub">{skill.area ?? "Skill"}</div>

      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 22, fontWeight: 650 }}>{progress.percent}%</div>
        <div className="progress" style={{ marginTop: 8 }}><div style={{ width: `${Math.max(progress.percent, 2)}%` }} /></div>
        <div className="card-line">{progress.summary || "Nothing logged yet."}</div>
        <div className="tiny quiet" style={{ marginTop: 6 }}>
          {RECIPE_NAMES[skill.recipe]}. Counts toward 100%: {progress.targets.course} h of courses, {progress.targets.practice} h of practice,
          {" "}{progress.targets.project} projects, {progress.targets.outcome} with a result.
        </div>
        {progress.last && <div className="tiny quiet" style={{ marginTop: 4 }}>Last logged {progress.last}</div>}
        {waitingOn.length > 0 && (
          <div className="tiny quiet" style={{ marginTop: 6 }}>Builds on {waitingOn.join(", ")}: get that to {OPEN_AT}% first, though you can still log anything you've done.</div>
        )}
      </div>

      {topic && (
        <>
          <p className="small" style={{ margin: "0 0 8px" }}>{topic.summary}</p>
          {topic.subtopics.length > 0 && (
            <div className="chips" style={{ marginBottom: 8 }}>
              {topic.subtopics.map((s) => <span key={s} className="chip" style={{ minHeight: 32, cursor: "default" }}>{s}</span>)}
            </div>
          )}
          {topic.source && <a className="tiny quiet" href={topic.source} target="_blank" rel="noreferrer">Read more ↗</a>}
        </>
      )}

      <div className="section-label">Evidence</div>
      {!adding && <button className="btn primary block" onClick={() => setAdding(true)}>Log what you did</button>}
      {adding && (
        <div className="card">
          <div className="chips" role="group" aria-label="What kind of evidence">
            {KINDS.map((k) => (
              <button key={k.value} className="chip" aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>{k.label}</button>
            ))}
          </div>
          <label className="lbl" htmlFor="ev-title">{kind === "project" ? "What you shipped" : kind === "course" ? "Course" : "What you worked on"}</label>
          <input id="ev-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === "project" ? "A dashboard the whole team uses" : kind === "course" ? "Statistics basics, online course" : "Answered a real question with a query"} />
          {kind !== "project" && (
            <>
              <label className="lbl" htmlFor="ev-hours">Hours</label>
              <input id="ev-hours" className="field" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="1.5" />
            </>
          )}
          {kind === "course" && (
            <label className="small" style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <input type="checkbox" checked={finished} onChange={(e) => setFinished(e.target.checked)} /> Finished the course
            </label>
          )}
          {kind === "project" && (
            <>
              <label className="small" style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input type="checkbox" checked={client} onChange={(e) => setClient(e.target.checked)} /> Client work (use a generic title, no client names)
              </label>
              <label className="lbl" htmlFor="ev-people">People it helped</label>
              <input id="ev-people" className="field" inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value)} placeholder="12" />
              <label className="lbl" htmlFor="ev-outcome">What changed</label>
              <input id="ev-outcome" className="field" value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Cut review time by 40%" />
            </>
          )}
          <div className="card-actions" style={{ marginTop: 14 }}>
            <button className="btn primary" disabled={busy || !title.trim()} onClick={save}>{busy ? "Saving…" : "Save"}</button>
            <button className="btn text" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      )}
      {evidence.length === 0 && !adding && <p className="small quiet" style={{ marginTop: 8 }}>Nothing logged yet. Tell Claude at check-in, or log it here.</p>}
      {evidence.slice(0, 12).map((e) => (
        <div key={e.id} className="small" style={{ margin: "10px 0 0" }}>
          <div><span className="quiet">{e.occurred_on}:</span> {e.title}</div>
          <div className="tiny quiet">{kindLine(e)}</div>
        </div>
      ))}

      {resources.length > 0 && (
        <>
          <div className="section-label">Resources</div>
          {resources.map((r) => (
            <div key={r.id} className="row" style={{ cursor: "default" }}>
              <div className="row-main">
                <div className="row-title">{r.title}</div>
                <div className="row-sub">{r.status === "suggested" ? "Suggested" : `${Math.round(r.progress)}% · ${r.status}`}</div>
              </div>
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
}
