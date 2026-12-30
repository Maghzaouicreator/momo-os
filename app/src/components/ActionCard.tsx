import { useEffect, useRef, useState } from "react";
import type { Item } from "../lib/types";
import { dayName, dueLabel, lastDoneLabel } from "../lib/time";
import { isFreshStart, progressLabel, reminderWhen } from "../lib/today";
import { Dots } from "./ui";

interface Props {
  item: Item;
  today: string;
  tz: string;
  highlight?: boolean;
  /** Resolves false if the save failed. */
  onDone: () => Promise<boolean> | void;
  onSnooze: () => void;
  onOpen: () => void;
  /** Why the backlog brought it today ("seeing Sam today"); replaces the plain "To-do" line. */
  reason?: string;
  /** A stuck to-do keeps its place in the list, with a small tag; tapping it opens the help. */
  stuck?: boolean;
}

/** One quiet row per thing to do today: a circle to mark it done, the title and one line of context.
 *  Tap the row for Snooze, Skip and details; swipe right = Done, swipe left = Snooze (not for reminders). */
export function ActionCard({ item, today, tz, highlight, onDone, onSnooze, onOpen, reason, stuck }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  // Checked the moment they tap: the circle fills and the check draws itself while the save runs.
  const [checked, setChecked] = useState(false);
  const finish = async () => {
    if (checked) return;
    setChecked(true);
    if ((await onDone()) === false) setChecked(false);
  };
  const reminder = item.kind === "commitment" && item.c.kind === "reminder";

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight]);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".item-check")) return;
    start.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const x = e.clientX - start.current.x;
    if (Math.abs(e.clientY - start.current.y) > 24 && Math.abs(x) < 24) {
      start.current = null;
      setDx(0);
      return;
    }
    setDx(Math.max(-120, Math.min(120, x)));
  };
  const onPointerUp = () => {
    if (dx > 90) { swiped.current = true; finish(); }
    else if (dx < -90 && !reminder) { swiped.current = true; onSnooze(); }
    else if (Math.abs(dx) > 6) swiped.current = true;
    start.current = null;
    setDx(0);
  };

  let meta: React.ReactNode = null;
  let context = "";
  let note = "";
  if (reminder && item.kind === "commitment") {
    context = `Reminder · ${reminderWhen(item.c)}`;
  } else if (item.kind === "commitment") {
    const c = item.c;
    meta = c.cadence.per === "day"
      ? <span>Daily</span>
      : <><span className="visually-hidden">{progressLabel(c)}</span><Dots done={c.done_this_period} total={c.target} /></>;
    const usual = c.cadence.days?.length ? `Usually ${c.cadence.days.map(dayName).join(" / ")}` : c.preferred_time ?? "";
    const last = c.last_done_on ? `last done ${lastDoneLabel(c.last_done_on, today)}` : "not done yet";
    context = isFreshStart(c) ? "Fresh start this week" : [usual, last].filter(Boolean).join(" · ");
  } else {
    const t = item.t;
    context = t.due_at ? `Due ${dueLabel(t.due_at, tz)}` : reason ?? "";
    if (t.due_at && reason) context = `${context} · ${reason}`;
    // One sentence at most in the row; the full notes open with it.
    if (t.notes) note = t.notes.trim().split(/(?<=[.!?])\s|\n/)[0];
  }

  return (
    <div
      ref={ref}
      className={`item-row${highlight ? " highlight" : ""}${checked ? " checked" : ""}`}
      style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDx(0)}
    >
      <button className="item-check" aria-label={`Done: ${item.title}`} aria-pressed={checked} onClick={finish}>
        <span>
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.6"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path pathLength={1} d="m5 12 5 5 9-10" /></svg>
        </span>
      </button>
      <button
        className="item-main"
        onClick={() => {
          if (swiped.current) { swiped.current = false; return; }
          onOpen();
        }}
      >
        <span className="item-title">
          <span className="one-line">{item.title}</span>
          {item.kind === "commitment" && item.c.is_new && <span className="badge">New</span>}
          {stuck && <span className="badge badge-stuck">Stuck</span>}
        </span>
        {context && <span className="item-line one-line">{context}</span>}
        {note && <span className="item-line one-line">{note}</span>}
      </button>
      {meta && <span className="item-meta">{meta}</span>}
    </div>
  );
}
