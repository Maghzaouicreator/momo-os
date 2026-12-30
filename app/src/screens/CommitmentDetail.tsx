// Commitment detail: the rule in plain words, this week, the last eight weeks,
// why it gets skipped, and notes from check-ins. Rule changes happen in Claude.

import { useEffect, useState } from "react";
import { Dots, Icon, useToast } from "../components/ui";
import { useTalk } from "../components/Talk";
import { loadCommitmentHistory, logOccurrence, setCommitmentActive, undo, type TodayData } from "../lib/data";
import { SKIP_REASONS, type Cadence, type Occurrence } from "../lib/types";
import { addDays, dayName, lastDoneLabel } from "../lib/time";
import { progressLabel, reminderWhen } from "../lib/today";
import { friendlyError } from "../lib/errors";

export function CommitmentDetail(
  { id, data, reload, onBack }: { id: string; data: TodayData; reload: () => void; onBack?: () => void },
) {
  const toast = useToast();
  const { here, talk } = useTalk();
  const c = data.commitments.find((x) => x.id === id);
  const [history, setHistory] = useState<Occurrence[] | null>(null);
  const weeksStart = addDays(data.today, -7 * 8 + 1);

  useEffect(() => {
    loadCommitmentHistory(id, weeksStart).then(setHistory).catch(() => setHistory([]));
  }, [id, weeksStart, data]);

  if (!c) return <div className="empty">This commitment is gone.{onBack && <button className="btn text" onClick={onBack}>Back</button>}</div>;

  const goal = data.goals.find((g) => g.id === c.goal_id)?.title;
  const days = c.cadence.days?.length ? `, usually ${c.cadence.days.map(dayName).join(" / ")}` : "";
  const reminder = c.kind === "reminder"; // a light reminder: when it comes up, nothing to count
  const rule = reminder
    ? `Reminder · ${reminderWhen(c)}`
    : `${ruleWords(c.cadence)}${days}${c.preferred_time ? `, ${c.preferred_time}` : ""}`;

  // Last 8 weeks, oldest first: how many times done each week.
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = addDays(mondayOf(data.today), -7 * (7 - i));
    const end = addDays(start, 6);
    const count = (history ?? []).filter((o) => o.status === "done" && o.occurred_on >= start && o.occurred_on <= end).length;
    return { start, count };
  });
  const weeklyTarget = c.cadence.per === "day" ? 7 * (c.cadence.times ?? 1) : c.cadence.per === "week" ? c.target : 1;

  const skips = (history ?? []).filter((o) => o.status === "skipped");
  const reasons = SKIP_REASONS.map((r) => ({ ...r, n: skips.filter((s) => s.skip_reason === r.value).length }))
    .filter((r) => r.n > 0);
  const notes = (history ?? []).filter((o) => o.note).slice(0, 5);

  async function doneNow() {
    try {
      const r = await logOccurrence(c!.id, "done");
      reload();
      toast("Done", { label: "Undo", run: () => undo(r.event_id).then(reload) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    }
  }

  async function togglePause() {
    const r = await setCommitmentActive(c!.id, !c!.active);
    reload();
    toast(c!.active ? "Paused" : "Resumed", { label: "Undo", run: () => undo(r.event_id).then(reload) });
  }

  return (
    <>
      {onBack && <button className="btn text" style={{ paddingLeft: 0 }} onClick={onBack}>{Icon.back}Commitments</button>}
      <h2 style={{ fontSize: 24, margin: "4px 0" }}>{c.title}</h2>
      <div className="quiet">{rule}</div>
      {goal && <div className="quiet small" style={{ marginTop: 4 }}>Serves: {goal}</div>}
      {!c.active && <div className="banner">Paused. It won't show on Today or nudge you.</div>}

      {reminder
        ? (
          <div className="quiet small" style={{ marginTop: 12 }}>
            {c.last_done_on ? `Last done ${lastDoneLabel(c.last_done_on, data.today)}` : "Not done yet"}
          </div>
        )
        : (
          <>
            <div className="section-label">{c.cadence.per === "month" ? "This month" : c.cadence.per === "day" ? "Today" : "This week"}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span>{progressLabel(c)}</span>
              {c.cadence.per !== "day" && <Dots done={c.done_this_period} total={c.target} />}
              <span className="quiet small" style={{ marginLeft: "auto" }}>
                {c.last_done_on ? `last done ${lastDoneLabel(c.last_done_on, data.today)}` : "not done yet"}
              </span>
            </div>

            <div className="section-label">Last 8 weeks</div>
            <div className="grid8">
              {weeks.map((w) => (
                <div key={w.start} className={`cell${w.count >= weeklyTarget ? " full" : w.count > 0 ? " some" : ""}`}
                  title={`Week of ${w.start}: ${w.count}`}>
                  {w.count || ""}
                </div>
              ))}
            </div>

            {reasons.length > 0 && (
              <>
                <div className="section-label">When it gets skipped</div>
                <div className="small">{reasons.map((r) => `${r.label} ${r.n}`).join(" · ")}</div>
              </>
            )}
          </>
        )}

      {notes.length > 0 && (
        <>
          <div className="section-label">Notes</div>
          {notes.map((o) => (
            <div key={o.id} className="small" style={{ marginBottom: 6 }}>
              <span className="quiet">{lastDoneLabel(o.occurred_on, data.today)}:</span> {o.note}
            </div>
          ))}
        </>
      )}

      <div className="card-actions" style={{ marginTop: 28 }}>
        {c.active && <button className="btn primary" onClick={doneNow} disabled={c.done_today && c.cadence.per === "day"}>Done now</button>}
        <button className="btn" onClick={togglePause}>{c.active ? "Pause" : "Resume"}</button>
      </div>
      <button className="btn block" style={{ marginTop: 8 }} onClick={() => talk()}>
        {here ? "Change it with Momo" : <>Change it in Claude{Icon.external}</>}
      </button>
    </>
  );
}

/** "3 times a week", "Every day", "Once every 2 weeks" */
function ruleWords({ per, times = 1, every = 1 }: Cadence): string {
  const count = times === 1 ? "Once" : times === 2 ? "Twice" : `${times} times`;
  if (per === "day") return times === 1 ? "Every day" : `${count} a day`;
  return every > 1 ? `${count} every ${every} ${per}s` : `${count} a ${per}`;
}

function mondayOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return addDays(iso, -((d.getUTCDay() + 6) % 7));
}
