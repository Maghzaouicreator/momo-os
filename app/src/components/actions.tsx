// One card, three verbs. Done / Snooze / Skip work the same way everywhere a
// commitment or to-do appears, each with a 5-second Undo.

import { useState } from "react";
import { logOccurrence, saveNote, undo, updateTask, type ActionResult } from "../lib/data";
import { SKIP_REASONS, type Item, type SkipReason } from "../lib/types";
import { atLocal, dueLabel, localDate, snoozeOptions, tomorrowMorningFor } from "../lib/time";
import { Icon, Sheet, useToast } from "./ui";
import { progressLabel, reminderWhen } from "../lib/today";
import { friendlyError } from "../lib/errors";

type Open =
  | { sheet: "task"; item: Item & { kind: "task" } }
  | { sheet: "commitment"; item: Item & { kind: "commitment" }; details?: () => void }
  | { sheet: "skip"; item: Item }
  | { sheet: "snooze"; item: Item }
  | { sheet: "blocker"; item: Item }
  | null;

const BLOCKERS = ["Too big", "Wrong time", "Not a priority now", "Something else"];

export function useItemActions(tz: string, reload: () => void) {
  const toast = useToast();
  const [open, setOpen] = useState<Open>(null);

  const withUndo = (r: ActionResult, label = "Logged") =>
    toast(label, {
      label: "Undo",
      run: () => undo(r.event_id).then(reload).catch((e) => toast(e.message)),
    });

  const fail = (e: unknown) => toast(friendlyError(e, "Something went wrong"));

  /** Resolves false when the save failed, so a row that already checked itself can uncheck. */
  async function done(item: Item): Promise<boolean> {
    try {
      const r = item.kind === "commitment"
        ? await logOccurrence(item.id, "done")
        : await updateTask(item.id, "done");
      reload();
      withUndo(r, "Done");
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  async function snooze(item: Item, until: Date) {
    setOpen(null);
    try {
      const r = item.kind === "commitment"
        ? await logOccurrence(item.id, "snoozed", { until })
        : await updateTask(item.id, "snooze", { until });
      reload();
      const count = r.snoozes_today ?? r.snooze_count ?? 0;
      if (count >= 3) setOpen({ sheet: "blocker", item });
      else withUndo(r, "Snoozed");
    } catch (e) {
      fail(e);
    }
  }

  async function skip(item: Item, reason: SkipReason) {
    setOpen(null);
    try {
      const r = item.kind === "commitment"
        ? await logOccurrence(item.id, "skipped", { reason })
        : await updateTask(item.id, "skip", { reason, until: tomorrowMorningFor(tz) });
      reload();
      withUndo(r, "Skipped");
    } catch (e) {
      fail(e);
    }
  }

  async function blocker(item: Item, answer: string) {
    setOpen(null);
    try {
      // The real title: this note is for Claude, not the lock screen.
      const title = item.kind === "commitment" ? item.c.title : item.t.title;
      await saveNote(`What's in the way of "${title}": ${answer}`);
      reload();
      toast("Saved for tonight's check-in");
    } catch (e) {
      fail(e);
    }
  }

  const sheets = open && (
    <Sheet label={open.sheet === "task" ? "To-do" : open.sheet === "commitment" ? "Commitment" : open.sheet}
      onClose={() => setOpen(null)}>
      {open.sheet === "commitment" && (
        <CommitmentSheet
          item={open.item}
          onDone={() => { setOpen(null); done(open.item); }}
          onSnooze={() => setOpen({ sheet: "snooze", item: open.item })}
          onSkip={() => setOpen({ sheet: "skip", item: open.item })}
          onDetails={open.details && (() => { setOpen(null); open.details!(); })}
        />
      )}
      {open.sheet === "task" && (
        <TaskSheet
          item={open.item}
          tz={tz}
          onDone={() => { setOpen(null); done(open.item); }}
          onSnooze={() => setOpen({ sheet: "snooze", item: open.item })}
          onSkip={() => setOpen({ sheet: "skip", item: open.item })}
        />
      )}
      {open.sheet === "skip" && <SkipSheet item={open.item} onPick={(r) => skip(open.item, r)} />}
      {open.sheet === "snooze" && <SnoozeSheet item={open.item} tz={tz} onPick={(d) => snooze(open.item, d)} />}
      {open.sheet === "blocker" && <BlockerSheet item={open.item} onPick={(a) => blocker(open.item, a)} />}
    </Sheet>
  );

  return {
    done,
    /** The to-do with its full notes (cards and rows show one line at most). */
    openTask: (item: Item & { kind: "task" }) => setOpen({ sheet: "task", item }),
    /** A commitment's three verbs, with a way into its details. */
    openCommitment: (item: Item & { kind: "commitment" }, details?: () => void) =>
      setOpen({ sheet: "commitment", item, details }),
    openSkip: (item: Item) => setOpen({ sheet: "skip", item }),
    openSnooze: (item: Item) => setOpen({ sheet: "snooze", item }),
    sheets,
  };
}

function TaskSheet(
  { item, tz, onDone, onSnooze, onSkip }: {
    item: Item & { kind: "task" };
    tz: string;
    onDone: () => void;
    onSnooze: () => void;
    onSkip: () => void;
  },
) {
  const t = item.t;
  return (
    <>
      <h2>{t.title}</h2>
      {t.due_at && <div className="sub">Due {dueLabel(t.due_at, tz)}</div>}
      {t.notes && <p className="task-notes">{t.notes}</p>}
      <div className="card-actions" style={{ marginTop: 16 }}>
        <button className="btn primary" onClick={onDone}>Done</button>
        <button className="btn" onClick={onSnooze}>Snooze</button>
        <button className="btn text" onClick={onSkip}>Skip</button>
      </div>
    </>
  );
}

function CommitmentSheet(
  { item, onDone, onSnooze, onSkip, onDetails }: {
    item: Item & { kind: "commitment" };
    onDone: () => void;
    onSnooze: () => void;
    onSkip: () => void;
    onDetails?: () => void;
  },
) {
  const c = item.c;
  const reminder = c.kind === "reminder";
  return (
    <>
      <h2>{c.title}</h2>
      <div className="sub">{reminder ? `Reminder · ${reminderWhen(c)}` : progressLabel(c)}</div>
      <div className="card-actions">
        <button className="btn primary" onClick={onDone}>Done</button>
        {!reminder && <button className="btn" onClick={onSnooze}>Snooze</button>}
        <button className="btn text" onClick={onSkip}>Skip</button>
      </div>
      {onDetails && (
        <button className="btn text block" style={{ marginTop: 8 }} onClick={onDetails}>
          Details and history{Icon.chev}
        </button>
      )}
    </>
  );
}

function SkipSheet({ item, onPick }: { item: Item; onPick: (r: SkipReason) => void }) {
  const [more, setMore] = useState(false);
  const shown = more ? SKIP_REASONS : SKIP_REASONS.slice(0, 4);
  return (
    <>
      <h2>Skip {item.title} today?</h2>
      <div className="sub">No problem. What got in the way?</div>
      <div className="chips">
        {shown.map((r) => <button key={r.value} className="chip" onClick={() => onPick(r.value)}>{r.label}</button>)}
        {!more && <button className="chip quiet" onClick={() => setMore(true)}>Something else</button>}
      </div>
    </>
  );
}

function SnoozeSheet({ item, tz, onPick }: { item: Item; tz: string; onPick: (d: Date) => void }) {
  const [custom, setCustom] = useState("");
  const snoozedTimes = item.kind === "task" ? item.t.snooze_count : 0;
  return (
    <>
      <h2>Snooze {item.title}</h2>
      {snoozedTimes >= 2 && <div className="sub">Snoozed {snoozedTimes === 2 ? "twice" : `${snoozedTimes} times`}</div>}
      <div style={{ marginTop: 8 }}>
        {snoozeOptions(tz).map((o) => (
          <button key={o.label} className="option" onClick={() => onPick(o.until)}>{o.label}</button>
        ))}
      </div>
      <label className="lbl" htmlFor="snooze-time">Pick a time</label>
      <div style={{ display: "flex", gap: 8 }}>
        <input id="snooze-time" className="field" type="time" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button
          className="btn primary"
          disabled={!custom}
          onClick={() => {
            let at = atLocal(tz, localDate(tz), custom);
            if (at.getTime() < Date.now()) at = new Date(at.getTime() + 86_400_000);
            onPick(at);
          }}
        >
          Snooze
        </button>
      </div>
    </>
  );
}

function BlockerSheet({ item, onPick }: { item: Item; onPick: (a: string) => void }) {
  const [other, setOther] = useState("");
  const [typing, setTyping] = useState(false);
  return (
    <>
      <h2>What's in the way of <em>{item.title}</em>?</h2>
      <div className="sub">That's the third snooze. Your answer goes to tonight's check-in, where Claude can help.</div>
      {!typing && (
        <div className="chips">
          {BLOCKERS.map((b) => (
            <button key={b} className="chip" onClick={() => (b === "Something else" ? setTyping(true) : onPick(b))}>{b}</button>
          ))}
        </div>
      )}
      {typing && (
        <>
          <textarea className="field" autoFocus value={other} onChange={(e) => setOther(e.target.value)} />
          <button className="btn primary block" style={{ marginTop: 12 }} disabled={!other.trim()} onClick={() => onPick(other.trim())}>
            Save for tonight
          </button>
        </>
      )}
    </>
  );
}
