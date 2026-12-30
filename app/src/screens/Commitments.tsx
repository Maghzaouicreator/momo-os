// Commitments: every promise and its rhythm, so nothing silently dies.
// No add button: new commitments come from the check-in.

import { useState } from "react";
import { useItemActions } from "../components/actions";
import { BellMark, Collapsible, Icon } from "../components/ui";
import { updateTask, undo, type TodayData } from "../lib/data";
import type { CommitmentStatus, Item, Task } from "../lib/types";
import { addDays, dueLabel, lastDoneLabel, localDate } from "../lib/time";
import { isFreshStart, reminderWhen, rhythmLabel } from "../lib/today";
import { useToast } from "../components/ui";
import { HabitHeatmap, WeekDots } from "../components/HabitViz";

export function Commitments(
  { data, reload, onOpen, selected = null }: {
    data: TodayData;
    reload: () => void;
    onOpen: (id: string) => void;
    selected?: string | null;
  },
) {
  const [segment, setSegment] = useState<"recurring" | "todos">("recurring");
  return (
    <>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={segment === "recurring"} onClick={() => setSegment("recurring")}>Recurring</button>
        <button role="tab" aria-selected={segment === "todos"} onClick={() => setSegment("todos")}>To-dos</button>
      </div>
      {segment === "recurring" ? <Recurring data={data} onOpen={onOpen} selected={selected} /> : <Todos data={data} reload={reload} />}
      <p className="quiet small" style={{ marginTop: 24 }}>
        {segment === "recurring"
          ? "New commitments come from your check-in. Say “from now on…”"
          : "New to-dos come from your check-in and your notes."}
      </p>
    </>
  );
}

function Recurring({ data, onOpen, selected }: { data: TodayData; onOpen: (id: string) => void; selected: string | null }) {
  const active = data.commitments.filter((c) => c.active);
  // Most behind first: the biggest share of this period still to do.
  const behind = (c: CommitmentStatus) => (c.target - c.done_this_period) / c.target;
  const habits = active.filter((c) => c.kind === "habit").sort((a, b) => behind(b) - behind(a) || a.title.localeCompare(b.title));
  const learning = active.filter((c) => c.kind === "learning");
  const reminders = active.filter((c) => c.kind === "reminder");
  const paused = data.commitments.filter((c) => !c.active);
  const goalTitle = (id: string | null) => data.goals.find((g) => g.id === id)?.title;

  if (data.commitments.length === 0) {
    return <div className="empty">No commitments yet. Tell Claude at your check-in: “from now on I want to…”</div>;
  }

  return (
    <>
      <HabitHeatmap data={data} />
      {habits.length > 0 && <div className="section-label">This week</div>}
      {habits.map((c) => (
        <button key={c.id} className="row" aria-current={selected === c.id ? "true" : undefined} onClick={() => onOpen(c.id)}>
          <div className="row-main">
            <div className="row-title">{c.display_title}</div>
            <div className="row-sub">
              {c.is_new && <span className="badge" style={{ marginRight: 6 }}>New</span>}
              {rhythmLabel(c)}
              {goalTitle(c.goal_id) ? ` · ${goalTitle(c.goal_id)}` : ""}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            {isFreshStart(c)
              ? <div className="small quiet">Fresh start</div>
              : c.cadence.per !== "day"
              ? <WeekDots data={data} commitmentId={c.id} />
              : <div className="small">{c.done_today ? <span className="done-tag">{Icon.check}today</span> : ""}</div>}
            <div className="row-sub">{c.last_done_on ? `last ${lastDoneLabel(c.last_done_on, data.today)}` : "not yet"}</div>
          </div>
          <span className="chev">{Icon.chev}</span>
        </button>
      ))}

      {learning.length > 0 && <div className="section-label">Learning</div>}
      {learning.map((c) => {
        const r = data.resources.find((r) => r.id === c.resource_id);
        return (
          <button key={c.id} className="row" onClick={() => onOpen(c.id)}>
            <div className="row-main">
              <div className="row-title">{r?.title ?? c.title}</div>
              <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${r?.progress ?? 0}%` }} /></div>
            </div>
            <span className="small">{Math.round(r?.progress ?? 0)}%</span>
            <span className="chev">{Icon.chev}</span>
          </button>
        );
      })}

      {reminders.length > 0 && <div className="section-label section-bell"><BellMark />Reminders</div>}
      {reminders.map((c) => (
        <button key={c.id} className="row" aria-current={selected === c.id ? "true" : undefined} onClick={() => onOpen(c.id)}>
          <div className="row-main">
            <div className="row-title">{c.display_title}</div>
            <div className="row-sub">{reminderWhen(c)}</div>
          </div>
          {c.done_today && <div className="small"><span className="done-tag">{Icon.check}today</span></div>}
          <span className="chev">{Icon.chev}</span>
        </button>
      ))}

      {paused.length > 0 && (
        <Collapsible label={`Paused · ${paused.length}`}>
          {paused.map((c) => (
            <button key={c.id} className="row" onClick={() => onOpen(c.id)}>
              <div className="row-main"><div className="row-title quiet">{c.display_title}</div></div>
              <span className="chev">{Icon.chev}</span>
            </button>
          ))}
        </Collapsible>
      )}
    </>
  );
}

function Todos({ data, reload }: { data: TodayData; reload: () => void }) {
  const toast = useToast();
  const actions = useItemActions(data.profile.timezone, reload);
  const tz = data.profile.timezone;
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const open = data.tasks.filter((t) => t.status === "open");
  const day = (t: Task) => localDate(tz, new Date(t.due_at!));
  // Today's to-dos live on Today; this page is the rest of the list, in one flat list:
  // anything with a date first (soonest first, the date on the row), then the rest, oldest first.
  const dueToday = open.filter((t) => t.due_at && day(t) <= data.today);
  const dated = open.filter((t) => t.due_at && day(t) > data.today).sort((a, b) => Date.parse(a.due_at!) - Date.parse(b.due_at!));
  const undated = open.filter((t) => !t.due_at)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const list = [...dated, ...undated];
  const done = data.tasks.filter((t) => t.status === "done" && t.completed_at && t.completed_at >= addDays(data.today, -7));
  const asItem = (t: Task): Item & { kind: "task" } => ({ kind: "task", id: t.id, title: t.display_title, t });

  // Done: the row drifts away (after Magic UI's Animated List, MIT), then saves.
  async function finish(t: Task) {
    setLeaving((s) => new Set(s).add(t.id));
    const ok = await actions.done(asItem(t));
    if (!ok) setLeaving((s) => { const n = new Set(s); n.delete(t.id); return n; });
  }

  const row = (t: Task) => (
    <div key={t.id} className={`todo-line${leaving.has(t.id) ? " drifting" : ""}`}>
      <button className="todo-check" aria-label={`Done: ${t.display_title}`} onClick={() => finish(t)}><span>{Icon.check}</span></button>
      <button className="todo-body" onClick={() => actions.openTask(asItem(t))}>
        <span className="todo-title">{t.display_title}</span>
        {(t.due_at || (t.snoozed_until && Date.parse(t.snoozed_until) > Date.now())) && (
          <span className="todo-when">
            {t.due_at ? dueLabel(t.due_at, tz) : ""}
            {t.snoozed_until && Date.parse(t.snoozed_until) > Date.now() ? `${t.due_at ? " · " : ""}snoozed until ${dueLabel(t.snoozed_until, tz)}` : ""}
          </span>
        )}
      </button>
    </div>
  );
  if (data.tasks.length === 0) return <div className="empty">No to-dos. Anything you mention at check-in lands here.</div>;

  return (
    <>
      {dueToday.length > 0 && (
        <p className="todo-note">{dueToday.length} due today {dueToday.length === 1 ? "is" : "are"} on Today.</p>
      )}
      {list.length > 0 ? (
        <section className="todo-group sky-someday">
          <div className="todo-sky"><span className="serif">Someday</span><span>{list.length} to do</span></div>
          <div className="todo-rows">{list.map(row)}</div>
        </section>
      ) : (
        <div className="empty">Nothing waiting. Today has what's due now.</div>
      )}
      {done.length > 0 && (
        <Collapsible label={`Done (last 7 days) · ${done.length}`}>
          {done.map((t) => (
            <div key={t.id} className="row" style={{ cursor: "default" }}>
              <div className="row-main"><div className="row-title quiet done-title"><span className="done-tag">{Icon.check}</span>{t.display_title}</div></div>
              <button
                className="btn text"
                onClick={async () => {
                  const r = await updateTask(t.id, "reopen");
                  reload();
                  toast("Reopened", { label: "Undo", run: () => undo(r.event_id).then(reload) });
                }}
              >
                Reopen
              </button>
            </div>
          ))}
        </Collapsible>
      )}

      {actions.sheets}
    </>
  );
}
