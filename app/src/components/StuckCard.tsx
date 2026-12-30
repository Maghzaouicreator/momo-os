// A to-do that is getting stuck: what changes at each step is what they are asked to do, not how loudly.
// Level 2+ shows a small first step, how Claude can help, and a nudge if Claude wrote one.

import { useState } from "react";
import { acceptPlacement, closeTask, undo, updateTask, type TodayData } from "../lib/data";
import { friendlyError } from "../lib/errors";
import { ageLabel, firstStepOf, hasHelp, nudgeOf, type Stuck } from "../lib/stuck";
import { addDays, atLocal, localDate } from "../lib/time";
import type { Task } from "../lib/types";
import { Sheet, useToast } from "./ui";

/** What to paste into Claude: Claude's own prompt or steps if it wrote them, else a plain one from the to-do. */
export function promptFor(t: Task): string {
  if (t.claude_steps?.trim()) return t.claude_steps.trim();
  if (t.claude_prompt?.trim()) return t.claude_prompt.trim();
  return `Help me get started on this: ${t.title}.${t.notes ? ` Context: ${t.notes}` : ""} Walk me through it one small step at a time.`;
}

const HEADLINE: Record<Stuck["level"], string> = {
  heads_up: "Coming up",
  missed: "Missed its day",
  smaller: "Try a smaller step",
  decide: "Time to decide",
  final: "Last call",
};

export function StuckCard({ stuck, data, reload }: { stuck: Stuck; data: TodayData; reload: () => void }) {
  const toast = useToast();
  const { task: t, level } = stuck;
  const tz = data.profile.timezone;
  const [moving, setMoving] = useState(false);
  const [custom, setCustom] = useState("");
  // A private to-do shows only its neutral label here: no step, no nudge, no prompt preview.
  const hidden = t.is_private;
  const nudge = hidden ? null : nudgeOf(t);

  const run = async (label: string, fn: () => Promise<{ event_id: string }>) => {
    try {
      const r = await fn();
      reload();
      toast(label, { label: "Undo", run: () => undo(r.event_id).then(reload).catch((e) => toast(friendlyError(e, "Couldn't undo"))) });
    } catch (e) {
      toast(friendlyError(e, "Something went wrong"));
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(promptFor(t));
      toast("Copied. Paste it into Claude.");
    } catch {
      toast("Couldn't copy. Open the to-do and copy it from there.");
    }
  };
  const done = () => run("Done", () => updateTask(t.id, "done"));
  const tomorrow = atLocal(tz, addDays(localDate(tz), 1), "08:00");
  const notToday = () => run("Not today", () => updateTask(t.id, "snooze", { until: tomorrow }));
  const park = () => run("Parked for a month", () => updateTask(t.id, "snooze", { until: new Date(Date.now() + 30 * 86_400_000) }));
  const letGo = () => run("Let go", () => closeTask(t.id, "skipped"));
  const moveTo = (at: Date) => { setMoving(false); run("Moved", () => acceptPlacement(t.id, at)); };

  const slots = [
    { label: "Tomorrow morning", at: tomorrow },
    { label: "Tomorrow evening", at: atLocal(tz, addDays(localDate(tz), 1), "19:00") },
  ];

  return (
    <div className="card">
      <div className="card-label">{HEADLINE[level]} · {ageLabel(stuck)}</div>
      <div className="card-title"><span>{t.display_title}</span></div>
      {nudge && <div className="card-line">{nudge}</div>}
      {!hidden && level !== "missed" && level !== "heads_up" && (
        <div className="card-line"><b>First step:</b> {firstStepOf(t)}</div>
      )}
      {!hidden && hasHelp(t) && level !== "missed" && (
        <div className="card-line quiet">Claude can help with this one.</div>
      )}
      <div className="card-actions">
        <button className="btn primary" onClick={done}>Done</button>
        {level === "smaller" || level === "missed" || level === "heads_up"
          ? <button className="btn" onClick={() => setMoving(true)}>Move it</button>
          : <button className="btn" onClick={() => setMoving(true)}>Schedule it</button>}
        {((level === "smaller" && (hasHelp(t) || !hidden)) || level === "decide" || level === "final") && (
          <button className="btn" onClick={copy}>{level === "smaller" ? "Copy for Claude" : "Hand to Claude"}</button>
        )}
      </div>
      <div className="card-actions" style={{ marginTop: 4 }}>
        {(level === "smaller" || level === "missed") && <button className="btn text" onClick={notToday}>Not today</button>}
        {level === "decide" && <button className="btn text" onClick={park}>Park it</button>}
        {(level === "decide" || level === "final") && <button className="btn text" onClick={letGo}>{level === "final" ? "Let it go" : "Drop it"}</button>}
      </div>
      {level === "final" && (
        <div className="tiny quiet" style={{ marginTop: 8 }}>If it's still here tomorrow, it is let go, and you can undo that.</div>
      )}
      {moving && (
        <Sheet label="Move" onClose={() => setMoving(false)}>
          <h2>When?</h2>
          <div className="sub">A new day starts it fresh.</div>
          <div style={{ marginTop: 8 }}>
            {slots.map((s) => <button key={s.label} className="option" onClick={() => moveTo(s.at)}>{s.label}</button>)}
          </div>
          <label className="lbl" htmlFor={`move-${t.id}`}>Pick a time</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input id={`move-${t.id}`} className="field" type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} />
            <button className="btn primary" disabled={!custom} onClick={() => moveTo(new Date(custom))}>Move</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
