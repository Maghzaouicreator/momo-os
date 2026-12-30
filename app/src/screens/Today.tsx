// Today: "what needs me now?" in one glance (redesign, 2026-11-27).
// One list: what's dated for today, stuck to-dos in place with a tag, and what the backlog
// brings today (lib/backlog.ts) → commitments below it → the rest. Weather, AI news and
// decisions live in the header (TodayTools); Momo speaks in a bubble above the tab bar.
// Only today's things: what's coming up lives in the calendar.

import { useEffect, useRef, useState } from "react";
import { mask } from "../lib/privacy";
import { ActionCard } from "../components/ActionCard";
import { useItemActions } from "../components/actions";
import { ReceiptSheet } from "../components/ReceiptSheet";
import { useTalk } from "../components/Talk";
import { LeaveByCard, nextLeave } from "../components/LeaveByCard";
import { StuckCard } from "../components/StuckCard";
import { stuckTasks, topStuck } from "../lib/stuck";
import { Logo } from "../components/Logo";
import { TodayRail } from "../components/TodayRail";
import { MoneyCard } from "../components/MoneyCard";
import { MomoInsight } from "../components/MomoInsight";
import { PeopleCard } from "../components/PeopleCard";
import { Icon, Sheet } from "../components/ui";
import { markPicked, undo, type TodayData } from "../lib/data";
import type { Item } from "../lib/types";
import { atLocal, clock, localDate, localHour } from "../lib/time";
import { CARD_CAP, circlesToday, isDueToday, isTaskDueToday, orderItems, type Blocks } from "../lib/today";
import { CommitmentCircles } from "../components/CommitmentCircles";
import { circleBelongs } from "../lib/deck";
import { pickFromBacklog, sizeOf } from "../lib/backlog";

export function Today(
  { data, reload, highlight, onOpenCommitment, onOpenCalendar, onOpenMoney, onOpenPerson, wide = false }: {
    data: TodayData;
    reload: () => void;
    highlight: string | null;
    onOpenCommitment: (id: string) => void;
    onOpenCalendar: () => void;
    onOpenMoney: () => void;
    onOpenPerson: (id: string) => void;
    wide?: boolean;
  },
) {
  const { profile, today } = data;
  const tz = profile.timezone;
  const actions = useItemActions(tz, reload);
  const [showLater, setShowLater] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [gone, setGone] = useState<Set<string>>(new Set()); // let-go notices they have undone

  const skippedToday = new Set(
    data.occurrencesToday.filter((o) => o.status === "skipped").map((o) => o.commitment_id),
  );
  const endOfToday = atLocal(tz, today, "23:59");
  const blocks: Blocks = { scheduled: new Set(), today: new Set() };
  for (const e of data.events) {
    if (!e.commitment_id) continue;
    blocks.scheduled.add(e.commitment_id);
    if (localDate(tz, new Date(e.starts_at)) === today) blocks.today.add(e.commitment_id);
  }

  // Stuck to-dos (2 days and beyond, and hard-deadline heads-ups) stay in the list, tagged.
  const stuck = topStuck(stuckTasks(data.tasks, tz, today));
  const stuckById = new Map(stuck.map((s) => [s.task.id, s]));
  const [stuckOpen, setStuckOpen] = useState<string | null>(null);

  // Habits and learning show as circles; the list holds to-dos and light reminders.
  // A course that was finished, let go or stepped aside keeps no circle.
  const circles = circlesToday(data.commitments, today, skippedToday, blocks)
    .filter((c) => circleBelongs(c, data.resources, today));
  const dated: Item[] = orderItems([
    ...data.tasks.filter((t) => isTaskDueToday(t, endOfToday) || (stuckById.has(t.id) && t.status === "open"))
      .map((t): Item => ({ kind: "task", id: t.id, title: t.display_title, t })),
    ...data.commitments.filter((c) => c.kind === "reminder" && isDueToday(c, today, skippedToday, blocks))
      .map((c): Item => ({ kind: "commitment", id: c.id, title: c.display_title, c })),
  ], today);

  // What the backlog brings today: the five rules, on the day's calendar (lib/backlog.ts).
  const doneTodayTasks = data.tasks.filter((t) => t.status === "done" && t.completed_at
    && localDate(tz, new Date(t.completed_at)) === today);
  const committed = [...dated.flatMap((i) => (i.kind === "task" ? [i.t] : [])), ...doneTodayTasks]
    .reduce((m, t) => m + sizeOf(t), 0);
  const names = Object.fromEntries(data.everyone.map((p) => [p.id, p.name.split(" ")[0]]));
  const picks = pickFromBacklog({
    tasks: data.tasks.filter((t) => !stuckById.has(t.id)), events: data.events, names, today, tz,
    wake: profile.wake_time, checkin: profile.checkin_time, committed,
  });
  const reasons = new Map(picks.map((p) => [p.task.id, p.reason]));
  // Count the day's picks once each (the RPC ignores repeats on the same day).
  const pickKey = picks.map((p) => p.task.id).join(",");
  useEffect(() => {
    if (!pickKey) return;
    markPicked(pickKey.split(",")).catch(() => { /* next open tries again */ });
  }, [pickKey, today]);
  // Stuck first (they've waited longest), then what's dated, then the backlog's picks, batches together.
  const items: Item[] = [
    ...dated.filter((i) => stuckById.has(i.id)),
    ...dated.filter((i) => !stuckById.has(i.id)),
    ...picks.map((p): Item => ({ kind: "task", id: p.task.id, title: p.task.display_title, t: p.task })),
  ];

  // A highlighted card (from a push) is always shown, even past the cap.
  const key = (i: Item) => `${i.kind}:${i.id}`;
  const highlighted = items.findIndex((i) => key(i) === highlight);
  const visible = showLater ? items : items.slice(0, CARD_CAP);
  if (highlighted >= CARD_CAP && !showLater) visible.push(items[highlighted]);
  const later = items.length - visible.length;

  // A row they just checked stays where it was a moment longer, so the check can draw and the row can
  // fold away, instead of vanishing the instant the save lands. The save itself is never delayed.
  const [settling, setSettling] = useState<Map<string, { item: Item; at: number }>>(new Map());
  const release = (k: string) => setSettling((m) => { const n = new Map(m); n.delete(k); return n; });
  async function markDone(item: Item, at: number) {
    const k = key(item);
    setSettling((m) => new Map(m).set(k, { item, at }));
    const ok = await actions.done(item);
    if (ok) setTimeout(() => release(k), 700);
    else release(k);
    return ok;
  }
  for (const [k, s] of settling) {
    if (!visible.some((i) => key(i) === k)) visible.splice(Math.min(s.at, visible.length), 0, s.item);
  }

  // Done today stays on the page, checked, so done vs pending reads at a glance.
  const doneItems = [
    ...data.commitments.filter((c) => c.done_today && c.kind === "reminder")
      .map((c) => ({ id: c.id, title: c.display_title, commitment: true })),
    ...doneTodayTasks.map((t) => ({ id: t.id, title: t.display_title, commitment: false })),
  ].filter((d) => !settling.has(`${d.commitment ? "commitment" : "task"}:${d.id}`));
  const total = items.length + doneItems.length + [...settling.keys()].filter((k) => !items.some((i) => key(i) === k)).length;

  // The spiral turns only when they clear the last thing, not every time the page opens.
  const left = visible.length + later;
  const pending = useRef(left);
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    if (pending.current > 0 && left === 0) setCleared(true);
    pending.current = left;
  }, [left]);

  // Money: unfolded near the top on payday until they open it, then a quiet card at the end.
  const moneyPayday = !!data.money[0] && !data.money[0].opened_at;
  const money = <MoneyCard money={data.money} onOpen={onOpenMoney} />;
  const leave = nextLeave(data.events);

  // The time-of-day card: the check-in prompt in the evening and "Rest well" after it stay at
  // the top (the check-in is what keeps everything fed); the morning brief sits below the day.
  const evening = !!data.checkinAt || localHour(tz) >= Number(profile.checkin_time.slice(0, 2)) - 2 || localHour(tz) < 4;
  const mode = <ModeCard data={data} onReview={() => setReceiptOpen(true)} items={items} />;
  const openStuck = stuckOpen ? stuckById.get(stuckOpen) : undefined;

  const main = (
    <>
      {leave && (
        <div style={{ marginBottom: 12 }}>
          <LeaveByCard event={leave} data={data} highlight={highlight === `event:${leave.id}`} onOpen={onOpenCalendar} />
        </div>
      )}
      {evening && mode}
      {moneyPayday && money}
      {data.letGo.filter((g) => !gone.has(g.event_id)).map((g) => (
        <div key={g.event_id} className="banner" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
          <span style={{ flex: 1 }}>Let go after two weeks: {g.private ? (profile.private_label || "Personal") : g.title}.</span>
          <button className="btn" onClick={async () => {
            try { await undo(g.event_id); setGone((m) => new Set(m).add(g.event_id)); reload(); } catch { /* the page reloads on next open */ }
          }}>Undo</button>
        </div>
      ))}

      <div className="section-label today-head">
        <span>Today</span>
        {total > 0 && <span className="today-progress">{doneItems.length} of {total} done</span>}
      </div>
      {total === 0 && (
        <div className="card empty">
          {data.commitments.length === 0 && data.tasks.length === 0
            ? "Your first check-in tonight builds this page."
            : "Nothing for today. Enjoy it."}
        </div>
      )}
      {left === 0 && doneItems.length > 0 && (
        <div className={`all-clear${cleared ? " turning" : ""}`} role="status">
          <span className="all-clear-mark" aria-hidden><Logo height={28} title="" /></span>
          <span>That's <span className="serif">everything</span> for today.</span>
        </div>
      )}
      {(visible.length > 0 || doneItems.length > 0) && (
        <div className="item-list">
          {visible.map((item, at) => (
            <ActionCard
              key={key(item)}
              item={item}
              today={today}
              tz={tz}
              highlight={key(item) === highlight}
              reason={reasons.get(item.id)}
              stuck={stuckById.has(item.id)}
              onDone={() => markDone(item, at)}
              onSnooze={() => actions.openSnooze(item)}
              onOpen={item.kind === "commitment"
                ? () => actions.openCommitment(item, () => onOpenCommitment(item.id))
                : stuckById.has(item.id) ? () => setStuckOpen(item.id) : () => actions.openTask(item)}
            />
          ))}
          {doneItems.map((d) => (
            <button key={d.id} className="done-row" disabled={!d.commitment}
              onClick={d.commitment ? () => onOpenCommitment(d.id) : undefined}>
              <span className="check" aria-hidden>{Icon.check}</span>
              <span>{d.title}</span>
            </button>
          ))}
        </div>
      )}
      {later > 0 && (
        <button className="collapse" onClick={() => setShowLater(true)}>{later} more for today {Icon.chev}</button>
      )}

      <CommitmentCircles circles={circles} occurrencesToday={data.occurrencesToday} reload={reload}
        onOpen={onOpenCommitment} />

      <PeopleCard data={data} onOpenPerson={onOpenPerson} />

      {!evening && mode && <div style={{ marginTop: 24 }}>{mode}</div>}

      {!moneyPayday && data.money.length > 0 && (
        <>
          <div className="section-label">Money</div>
          <div style={{ marginTop: -12 }}>{money}</div>
        </>
      )}

      {!wide && data.notesWaiting > 0 && (
        <p className="quiet small" style={{ marginTop: 16 }}>
          {data.notesWaiting} {data.notesWaiting === 1 ? "note" : "notes"} waiting
        </p>
      )}

      <MomoInsight insight={data.insight} reload={reload} />

      {openStuck && (
        <Sheet label="Stuck to-do" onClose={() => setStuckOpen(null)}>
          <StuckCard stuck={openStuck} data={data} reload={() => { setStuckOpen(null); reload(); }} />
        </Sheet>
      )}
      {actions.sheets}
      {receiptOpen && (
        <ReceiptSheet
          events={data.receipt}
          checkinAt={data.checkinAt}
          tz={tz}
          onClose={() => setReceiptOpen(false)}
          onChanged={reload}
        />
      )}
    </>
  );

  if (!wide) return main;
  // Desktop: the day's work on the left, the day's shape on the right.
  return (
    <div className="today-grid">
      <div style={{ minWidth: 0 }}>{main}</div>
      <TodayRail data={data} onOpenCalendar={onOpenCalendar} />
    </div>
  );
}

/** Brief in the morning, nothing midday, check-in in the evening, then "done". */
function ModeCard(
  { data, onReview, items }: { data: TodayData; onReview: () => void; items: Item[] },
) {
  const tz = data.profile.timezone;
  const { here, talk } = useTalk();
  const [revealed, setRevealed] = useState(false);
  const hour = localHour(tz);
  const checkinHour = Number(data.profile.checkin_time.slice(0, 2));

  if (data.checkinAt) {
    const changes = data.receipt.filter((e) => !e.undone_at).length;
    const tomorrow = data.briefTomorrow?.priorities ?? [];
    return (
      <div className="card mode-card">
        <div className="greet">Rest <span className="serif">well.</span></div>
        <div className="card-title">
          <span>{changes} {changes === 1 ? "change" : "changes"}</span>
          <button className="btn" onClick={onReview}>Review</button>
        </div>
        {tomorrow.length > 0 && <div className="card-line">Tomorrow: {mask(data.privacy, tomorrow.join(" · "))}</div>}
      </div>
    );
  }

  if (hour >= checkinHour - 2 || hour < 4) {
    return (
      <div className="card mode-card">
        {new Date(`${data.today}T12:00:00Z`).getUTCDay() === 0
          ? (
            <>
              <div className="greet">How was your <span className="serif">week?</span></div>
              <div className="card-line">Your day and your week, in one go. I'll sort it and recap the week.</div>
            </>
          )
          : (
            <>
              <div className="greet">How was <span className="serif">today?</span></div>
              <div className="card-line">Talk for two minutes. I'll sort it and write tomorrow's brief.</div>
            </>
          )}
        <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => talk()}>
          {here ? "Start" : <>Start in Claude{Icon.external}</>}
        </button>
      </div>
    );
  }

  if (hour >= 12) return null;

  const brief = data.briefToday;
  const priorities = brief?.priorities.length ? brief.priorities : items.slice(0, 3).map((i) => i.title);
  const leaveBy = brief?.leave_by.length
    ? brief.leave_by
    : data.events.filter((e) => e.leave_at && localDate(tz, new Date(e.leave_at)) === data.today)
      .map((e) => ({ event: e.title, leave_at: e.leave_at! }));
  if (priorities.length === 0 && leaveBy.length === 0) return null;
  // Discreet mode: private items read as the label until they tap the brief.
  const hide = (t: string) => (revealed ? t : mask(data.privacy, t));
  const hiding = !revealed && [...priorities, ...leaveBy.map((l) => l.event)].some((t) => hide(t) !== t);
  return (
    <div className="card mode-card" onClick={hiding ? () => setRevealed(true) : undefined}
      style={hiding ? { cursor: "pointer" } : undefined}>
      <div className="greet">
        Good morning{data.profile.name
          ? <>, <span className="serif">{data.profile.name.split(" ")[0]}.</span></>
          : "."}
      </div>
      <div style={{ color: "var(--text-2)" }}>{priorities.length === 1
        ? "One thing today:"
        : `${["", "", "Two", "Three"][priorities.length] ?? priorities.length} things today:`}</div>
      <ol>{priorities.map((p, i) => <li key={i}>{hide(p)}</li>)}</ol>
      {brief?.notes && <div className="small" style={{ marginTop: 4 }}>Prep: {brief.notes}</div>}
      {leaveBy.map((l, i) => (
        <div key={i} className="small" style={{ marginTop: 4 }}>
          Leave by {clock(l.leave_at, tz)} · {hide(l.event)}
        </div>
      ))}
      <div className="tiny quiet" style={{ marginTop: 8 }}>
        {brief?.source === "checkin" ? "Written last night after check-in" : "Quick brief from your commitments"}
      </div>
    </div>
  );
}
