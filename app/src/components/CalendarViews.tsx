// Week and Month views for the Calendar tab. Tap an empty slot to add, tap an
// event to edit, drag an event to move it (Week: snaps to 15 minutes, across
// days too; Month: to another day, keeping its time). In Week, dragging on an
// empty slot draws a new event as long as the drag (on touch: press and hold
// first, so a plain swipe still scrolls).

import { useEffect, useRef, useState } from "react";
import type { CalendarEvent, Goal } from "../lib/types";
import { eventColor } from "../lib/areas";
import { addDays, atLocal, clock, localDate } from "../lib/time";
import { firstNameOf, spanLabel, type ScheduleSpan } from "../lib/schedules";

const HOUR_PX = 44;
const SNAP_MIN = 15;
const HOLD_MS = 350; // touch: press this long on an empty slot to start drawing
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function mondayOf(iso: string): string {
  return addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
}

/** Minutes since local midnight for an instant, in tz. */
function minutesOf(tz: string, iso: string): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date(iso)).split(":").map(Number);
  return (h % 24) * 60 + m;
}

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

const dayNum = (iso: string) => Number(iso.slice(8));

/** The event's life-area colour as a CSS variable (styles.css tints it). */
export function areaStyle(goals: Goal[], e: CalendarEvent): React.CSSProperties | undefined {
  const c = eventColor(goals, e.goal_id);
  return c ? ({ "--area": c } as React.CSSProperties) : undefined;
}

export interface MoveRequest {
  event: CalendarEvent;
  starts: Date;
  ends: Date | null;
}

interface ViewProps {
  events: CalendarEvent[];
  overlay: ScheduleSpan[]; // people's usual weeks, drawn behind events
  overlayIds: string[]; // the people shown, in order (one lane each in Week)
  goals: Goal[];
  tz: string;
  today: string;
  anchor: string; // any date in the week or month shown
  onAdd: (date: string, time: string, end?: string) => void;
  onOpen: (e: CalendarEvent) => void;
  onMove: (m: MoveRequest) => void;
}

/** Moves an event to a new local date and start minute, keeping its length. */
function moved(e: CalendarEvent, tz: string, date: string, startMin: number): MoveRequest {
  const starts = atLocal(tz, date, hhmm(Math.max(0, Math.min(startMin, 24 * 60 - SNAP_MIN))));
  const length = e.ends_at ? Date.parse(e.ends_at) - Date.parse(e.starts_at) : null;
  return { event: e, starts, ends: length !== null ? new Date(starts.getTime() + length) : null };
}

// ---------------------------------------------------------------------------
// Week
// ---------------------------------------------------------------------------

/** Side-by-side lanes for overlapping events in one day. */
function lanes(list: { e: CalendarEvent; top: number; bottom: number }[]) {
  const sorted = [...list].sort((a, b) => a.top - b.top);
  const ends: number[] = [];
  const placed = sorted.map((x) => {
    let lane = ends.findIndex((end) => end <= x.top);
    if (lane === -1) {
      lane = ends.length;
      ends.push(x.bottom);
    } else ends[lane] = x.bottom;
    return { ...x, lane };
  });
  return { placed, count: Math.max(1, ends.length) };
}

export function WeekView({ events, overlay, overlayIds, goals, tz, today, anchor, onAdd, onOpen, onMove }: ViewProps) {
  const monday = mondayOf(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const start = useRef<{ x: number; y: number; e: CalendarEvent; moved: boolean } | null>(null);
  // Drawing a new event on an empty slot.
  const [ghost, setGhost] = useState<{ date: string; from: number; to: number } | null>(null);
  const draw = useRef<{ date: string; at: number; x: number; y: number; armed: boolean; moved: boolean; timer?: number } | null>(null);
  const skipClick = useRef(false);

  useEffect(() => {
    // While drawing on touch, the finger moves the new event, not the page.
    const el = scroller.current;
    const block = (e: TouchEvent) => {
      if (draw.current?.armed) e.preventDefault();
    };
    el?.addEventListener("touchmove", block, { passive: false });
    return () => el?.removeEventListener("touchmove", block);
  }, []);

  useEffect(() => {
    // Open on the working day: 7 am, or an hour before now if later.
    const now = minutesOf(tz, new Date().toISOString());
    const first = days.includes(today) ? Math.max(7 * 60, now - 60) : 7 * 60;
    scroller.current?.scrollTo({ top: (first / 60) * HOUR_PX });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monday]);

  const colWidth = () => (grid.current ? grid.current.clientWidth / 7 : 1);

  function down(ev: React.PointerEvent, e: CalendarEvent) {
    ev.stopPropagation();
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    start.current = { x: ev.clientX, y: ev.clientY, e, moved: false };
  }
  function move(ev: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    const dx = ev.clientX - s.x;
    const dy = ev.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < 6) return;
    s.moved = true;
    setDrag({ id: s.e.id, dx, dy });
  }
  function up(ev: React.PointerEvent) {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s) return;
    if (!s.moved) {
      onOpen(s.e);
      return;
    }
    const dayShift = Math.round((ev.clientX - s.x) / colWidth());
    const minShift = Math.round(((ev.clientY - s.y) / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN;
    if (!dayShift && !minShift) return;
    const date = addDays(localDate(tz, new Date(s.e.starts_at)), dayShift);
    onMove(moved(s.e, tz, date, minutesOf(tz, s.e.starts_at) + minShift));
  }

  const slotMin = (ev: React.PointerEvent | React.MouseEvent) => {
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const min = Math.floor(((ev.clientY - rect.top) / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN;
    return Math.max(0, Math.min(min, 24 * 60 - SNAP_MIN));
  };
  const span = (a: number, b: number) =>
    a === b ? { from: a, to: a + 60 } : { from: Math.min(a, b), to: Math.max(a, b) + SNAP_MIN };

  function slotDown(ev: React.PointerEvent, date: string) {
    if ((ev.target as HTMLElement).closest(".cal-event")) return;
    const at = slotMin(ev);
    const mouse = ev.pointerType === "mouse";
    const d = { date, at, x: ev.clientX, y: ev.clientY, armed: mouse, moved: false, timer: undefined as number | undefined };
    if (mouse) (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    else {
      d.timer = window.setTimeout(() => {
        d.armed = true;
        navigator.vibrate?.(10);
        setGhost({ date, ...span(at, at) });
      }, HOLD_MS);
    }
    draw.current = d;
  }
  function slotMove(ev: React.PointerEvent) {
    const d = draw.current;
    if (!d) return;
    if (!d.armed) {
      // Moved before the hold: it's a scroll, not a drawing.
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 8) {
        window.clearTimeout(d.timer);
        draw.current = null;
      }
      return;
    }
    const at = slotMin(ev);
    if (!d.moved && at === d.at) return;
    d.moved = true;
    setGhost({ date: d.date, ...span(d.at, at) });
  }
  function slotUp(ev: React.PointerEvent) {
    const d = draw.current;
    draw.current = null;
    setGhost(null);
    if (!d) return;
    window.clearTimeout(d.timer);
    if (!d.armed || (ev.pointerType === "mouse" && !d.moved)) return; // a plain click/tap: the click handler adds
    skipClick.current = true;
    const { from, to } = span(d.at, d.moved ? slotMin(ev) : d.at);
    onAdd(d.date, hhmm(from), hhmm(Math.min(to, 24 * 60 - 1)));
  }

  function tapSlot(ev: React.MouseEvent, date: string) {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const min = Math.floor(((ev.clientY - rect.top) / HOUR_PX) * 60 / 30) * 30;
    onAdd(date, hhmm(Math.min(min, 23 * 60 + 30)));
  }

  const timed = events.filter((e) => !e.all_day);
  const allDay = events.filter((e) => e.all_day);
  const nowMin = minutesOf(tz, new Date().toISOString());

  return (
    <div className="cal">
      <div className="cal-head" style={{ gridTemplateColumns: "40px repeat(7, 1fr)" }}>
        <span />
        {days.map((d, i) => (
          <button key={d} className={`cal-dayhead${d === today ? " today" : ""}`} onClick={() => onAdd(d, "09:00")}>
            <span className="tiny quiet">{DAY_NAMES[i]}</span>
            <span className="cal-daynum">{dayNum(d)}</span>
          </button>
        ))}
      </div>
      {allDay.some((e) => days.includes(localDate(tz, new Date(e.starts_at)))) && (
        <div className="cal-head" style={{ gridTemplateColumns: "40px repeat(7, 1fr)" }}>
          <span className="tiny quiet" style={{ alignSelf: "center" }}>all day</span>
          {days.map((d) => (
            <div key={d} style={{ padding: 2 }}>
              {allDay.filter((e) => localDate(tz, new Date(e.starts_at)) === d).map((e) => (
                <button key={e.id} className={`cal-chip${eventColor(goals, e.goal_id) ? " area" : ""}`}
                  style={areaStyle(goals, e)} onClick={() => onOpen(e)}>{e.display_title}</button>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="cal-scroll" ref={scroller}>
        <div style={{ display: "grid", gridTemplateColumns: "40px 1fr", height: 24 * HOUR_PX }}>
          <div style={{ position: "relative" }}>
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="cal-hour" style={{ top: h * HOUR_PX }}>{h === 0 ? "" : `${h % 12 || 12}${h < 12 ? "a" : "p"}`}</div>
            ))}
          </div>
          <div ref={grid} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", position: "relative" }}>
            {days.map((d) => {
              const { placed, count } = lanes(timed.filter((e) => localDate(tz, new Date(e.starts_at)) === d).map((e) => {
                const top = minutesOf(tz, e.starts_at);
                const end = e.ends_at && localDate(tz, new Date(e.ends_at)) === d ? minutesOf(tz, e.ends_at) : top + 60;
                return { e, top, bottom: Math.max(end, top + 30) };
              }));
              return (
                <div key={d} className={`cal-col${d === today ? " today" : ""}`} onClick={(ev) => tapSlot(ev, d)}
                  onPointerDown={(ev) => slotDown(ev, d)} onPointerMove={slotMove} onPointerUp={slotUp}
                  onPointerCancel={() => { if (draw.current) window.clearTimeout(draw.current.timer); draw.current = null; setGhost(null); }}
                  onContextMenu={(ev) => ev.preventDefault()}>
                  {Array.from({ length: 24 }, (_, h) => <div key={h} className="cal-line" style={{ top: h * HOUR_PX }} />)}
                  {ghost?.date === d && (
                    <div className="cal-ghost" style={{ top: (ghost.from / 60) * HOUR_PX, height: ((ghost.to - ghost.from) / 60) * HOUR_PX - 2 }}>
                      {hhmm(ghost.from)} – {hhmm(ghost.to)}
                    </div>
                  )}
                  {overlay.filter((x) => x.date === d).map((x) => {
                    const n = Math.max(1, overlayIds.length);
                    const lane = Math.max(0, overlayIds.indexOf(x.person.id));
                    return (
                      <div key={`${x.person.id}-${x.block.label}-${x.startMin}`}
                        className={`cal-overlay${x.block.soft ? " soft" : ""}`}
                        style={{
                          "--who": x.color,
                          top: (x.startMin / 60) * HOUR_PX,
                          height: ((x.endMin - x.startMin) / 60) * HOUR_PX - 1,
                          left: `${(lane * 100) / n}%`,
                          width: `${100 / n}%`,
                        } as React.CSSProperties}
                        aria-hidden>
                        <span className="cal-overlay-label">
                          {n > 1 ? `${firstNameOf(x.person)} · ` : ""}{x.block.label}
                          {x.block.soft ? "?" : ""} {spanLabel(x.startMin, x.endMin)}
                        </span>
                      </div>
                    );
                  })}
                  {d === today && <div className="cal-now" style={{ top: (nowMin / 60) * HOUR_PX }} />}
                  {placed.map(({ e, top, bottom, lane }) => {
                    const dragging = drag?.id === e.id;
                    const leaveMin = e.leave_at && localDate(tz, new Date(e.leave_at)) === d ? minutesOf(tz, e.leave_at) : null;
                    const width = 100 / count;
                    return (
                      <div key={e.id}>
                        {leaveMin !== null && !dragging && (
                          <div className="cal-travel" title={`Leave ${clock(e.leave_at!, tz)}`}
                            style={{ top: (leaveMin / 60) * HOUR_PX, height: ((top - leaveMin) / 60) * HOUR_PX, left: `${lane * width}%`, width: `${width}%` }} />
                        )}
                        <div
                          className={`cal-event${e.commitment_id ? " commit" : ""}${eventColor(goals, e.goal_id) ? " area" : ""}${dragging ? " dragging" : ""}`}
                          style={{
                            ...areaStyle(goals, e),
                            top: (top / 60) * HOUR_PX,
                            height: Math.max(((bottom - top) / 60) * HOUR_PX - 2, 18),
                            left: `calc(${lane * width}% + 1px)`,
                            width: `calc(${width}% - 3px)`,
                            transform: dragging ? `translate(${drag!.dx}px, ${drag!.dy}px)` : undefined,
                          }}
                          onClick={(ev) => ev.stopPropagation()}
                          onPointerDown={(ev) => down(ev, e)}
                          onPointerMove={move}
                          onPointerUp={up}
                          onPointerCancel={() => { start.current = null; setDrag(null); }}
                        >
                          <div className="cal-event-title">{e.display_title}</div>
                          <div className="cal-event-time">
                            {clock(e.starts_at, tz)}{leaveMin !== null ? ` · leave ${clock(e.leave_at!, tz)}` : ""}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Month
// ---------------------------------------------------------------------------

export function MonthView({ events, overlay, goals, tz, today, anchor, onAdd, onOpen, onMove }: ViewProps) {
  const first = `${anchor.slice(0, 7)}-01`;
  const gridStart = mondayOf(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const month = anchor.slice(0, 7);
  const [dragging, setDragging] = useState<{ id: string; over: string | null } | null>(null);
  const start = useRef<{ x: number; y: number; e: CalendarEvent; moved: boolean } | null>(null);

  const cellAt = (x: number, y: number) =>
    (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-date]")?.dataset.date ?? null;

  function down(ev: React.PointerEvent, e: CalendarEvent) {
    ev.stopPropagation();
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    start.current = { x: ev.clientX, y: ev.clientY, e, moved: false };
  }
  function moveP(ev: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    if (!s.moved && Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < 6) return;
    s.moved = true;
    setDragging({ id: s.e.id, over: cellAt(ev.clientX, ev.clientY) });
  }
  function up(ev: React.PointerEvent) {
    const s = start.current;
    start.current = null;
    setDragging(null);
    if (!s) return;
    if (!s.moved) {
      onOpen(s.e);
      return;
    }
    const target = cellAt(ev.clientX, ev.clientY);
    const from = localDate(tz, new Date(s.e.starts_at));
    if (!target || target === from) return;
    onMove(moved(s.e, tz, target, s.e.all_day ? 0 : minutesOf(tz, s.e.starts_at)));
  }

  return (
    <div className="cal">
      <div className="cal-head" style={{ gridTemplateColumns: "repeat(7, 1fr)" }}>
        {DAY_NAMES.map((n) => <span key={n} className="tiny quiet" style={{ textAlign: "center", padding: 4 }}>{n}</span>)}
      </div>
      <div className="cal-month">
        {cells.map((d) => {
          const list = events.filter((e) => localDate(tz, new Date(e.starts_at)) === d);
          return (
            <div
              key={d}
              data-date={d}
              className={`cal-cell${d.slice(0, 7) !== month ? " other" : ""}${d === today ? " today" : ""}${dragging?.over === d ? " over" : ""}`}
              onClick={() => onAdd(d, "09:00")}
            >
              <span className="cal-daynum small">{dayNum(d)}</span>
              {overlay.filter((x) => x.date === d && !x.block.soft).map((x) => (
                <span key={`${x.person.id}-${x.startMin}`} className="cal-overlay-chip"
                  style={{ "--who": x.color } as React.CSSProperties}
                  title={`${x.person.name} · ${x.block.label} ${spanLabel(x.startMin, x.endMin)}`}>
                  {x.block.label} {spanLabel(x.startMin, x.endMin)}
                </span>
              ))}
              {list.slice(0, 3).map((e) => (
                <div
                  key={e.id}
                  className={`cal-chip${e.commitment_id ? " commit" : ""}${eventColor(goals, e.goal_id) ? " area" : ""}${dragging?.id === e.id ? " dragging" : ""}`}
                  style={areaStyle(goals, e)}
                  onClick={(ev) => ev.stopPropagation()}
                  onPointerDown={(ev) => down(ev, e)}
                  onPointerMove={moveP}
                  onPointerUp={up}
                  onPointerCancel={() => { start.current = null; setDragging(null); }}
                >
                  {e.all_day ? "" : `${clock(e.starts_at, tz).replace(":00", "")} `}{e.display_title}
                </div>
              ))}
              {list.length > 3 && <span className="tiny quiet">+{list.length - 3} more</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
