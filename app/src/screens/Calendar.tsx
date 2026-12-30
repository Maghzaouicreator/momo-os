// Calendar: Momo OS's own calendar, in Week, Month or Agenda view. Tap an empty
// slot to add, tap an event to edit, drag to move. Events also arrive from the
// check-in ("dentist Tuesday 9:30"). Every event with a place shows when to leave.

import { useEffect, useState } from "react";
import { EventSheet, travelLabel } from "../components/EventSheet";
import { areaStyle, mondayOf, MonthView, type MoveRequest, WeekView } from "../components/CalendarViews";
import { Collapsible, Icon, useToast } from "../components/ui";
import { loadEvents, saveEvent, undo, type TodayData } from "../lib/data";
import type { CalendarEvent, Goal } from "../lib/types";
import { addDays, clock, localDate } from "../lib/time";
import { friendlyError } from "../lib/errors";
import { expandSchedules, firstNameOf, personColor, scheduledPeople, spanLabel, type ScheduleSpan } from "../lib/schedules";

const DAYS_AHEAD = 21;
type View = "week" | "month" | "agenda";

export function dayHeading(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`));
}

export function eventTime(e: CalendarEvent, tz: string): string {
  if (e.all_day) return "All day";
  return e.ends_at ? `${clock(e.starts_at, tz)} – ${clock(e.ends_at, tz)}` : clock(e.starts_at, tz);
}

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

function rangeOf(view: View, anchor: string, today: string): [string, string] {
  if (view === "week") {
    const m = mondayOf(anchor);
    return [m, addDays(m, 7)];
  }
  if (view === "month") {
    const start = mondayOf(`${anchor.slice(0, 7)}-01`);
    return [start, addDays(start, 42)];
  }
  return [addDays(today, -7), addDays(today, DAYS_AHEAD + 1)];
}

function title(view: View, anchor: string): string {
  if (view === "month") return fmt(anchor, { month: "long", year: "numeric" });
  const m = mondayOf(anchor);
  const s = addDays(m, 6);
  return m.slice(5, 7) === s.slice(5, 7)
    ? `${fmt(m, { month: "short", day: "numeric" })} – ${fmt(s, { day: "numeric" })}`
    : `${fmt(m, { month: "short", day: "numeric" })} – ${fmt(s, { month: "short", day: "numeric" })}`;
}

// Phones open on Agenda: seven columns at phone width shrink events to initials.
const phone = () => typeof matchMedia === "function" && matchMedia("(max-width: 767px)").matches;
const VIEW_KEY = () => (phone() ? "momo-os-calendar-view-phone" : "momo-os-calendar-view");

/** A video-call link reads as "Video call", not a raw URL. */
function placeLabel(location: string | null): string {
  if (!location) return "";
  return /(zoom\.us|meet\.google|teams\.microsoft|webex|https?:\/\/)/i.test(location) ? "Video call" : location;
}

const OVERLAY_KEY = "momo-os-calendar-people";

function rememberedOverlay(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(OVERLAY_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function rememberedView(): View {
  const fallback: View = phone() ? "agenda" : "week";
  try {
    const v = localStorage.getItem(VIEW_KEY());
    return v === "month" || v === "agenda" || v === "week" ? v : fallback;
  } catch {
    return fallback;
  }
}

export function Calendar({ data, reload }: { data: TodayData; reload: () => void }) {
  const tz = data.profile.timezone;
  const toast = useToast();
  const [view, setViewState] = useState<View>(rememberedView);
  const [anchor, setAnchor] = useState(data.today);
  const [events, setEvents] = useState<CalendarEvent[]>(data.events);
  const [editing, setEditing] = useState<{ event: CalendarEvent | null; date: string; time: string; end?: string } | null>(null);

  // People whose usual week is laid over the calendar (toggled per device).
  const withSchedule = scheduledPeople(data.everyone);
  const [shown, setShown] = useState<string[]>(rememberedOverlay);
  const toggle = (id: string) => {
    const next = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id];
    setShown(next);
    try {
      localStorage.setItem(OVERLAY_KEY, JSON.stringify(next));
    } catch {
      // per-device convenience only
    }
  };
  const overlayPeople = withSchedule.filter((p) => shown.includes(p.id));

  const setView = (v: View) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY(), v);
    } catch {
      // per-device convenience only
    }
  };

  // Load the visible range; data.events changing (live updates) triggers a refresh.
  const [from, to] = rangeOf(view, anchor, data.today);
  const refresh = () => loadEvents(tz, from, to).then(setEvents).catch(() => {});
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, data.events]);

  const changed = () => {
    reload();
    refresh();
  };

  async function onMove({ event: e, starts, ends }: MoveRequest) {
    // Show the move right away, then save.
    setEvents((list) => list.map((x) => x.id === e.id
      ? { ...x, starts_at: starts.toISOString(), ends_at: ends?.toISOString() ?? null, leave_at: null }
      : x));
    try {
      const r = await saveEvent(e.id, {
        title: e.title, starts_at: starts, ends_at: ends, all_day: e.all_day, location: e.location ?? "", notes: e.notes ?? "",
        goal_id: e.goal_id, private: e.private,
      });
      changed();
      toast(`Moved to ${new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).format(starts)}`,
        { label: "Undo", run: () => undo(r.event_id).then(changed) });
    } catch (err) {
      toast(friendlyError(err, "Couldn't move it"));
      refresh();
    }
  }

  const step = view === "month" ? 31 : 7;
  const shift = (dir: number) => {
    if (view === "month") {
      const [y, m] = anchor.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchor(d.toISOString().slice(0, 10));
    } else setAnchor(addDays(anchor, dir * step));
  };

  const overlay = expandSchedules(overlayPeople, data.everyone, from, to, tz);

  const viewProps = {
    events,
    overlay,
    overlayIds: overlayPeople.map((p) => p.id),
    goals: data.goals,
    tz,
    today: data.today,
    anchor,
    onAdd: (date: string, time: string, end?: string) => setEditing({ event: null, date, time, end }),
    onOpen: (e: CalendarEvent) => setEditing({ event: e, date: data.today, time: "09:00" }),
    onMove,
  };

  return (
    <>
      <div className="cal-toolbar">
        <div className="segmented" role="tablist">
          {(["week", "month", "agenda"] as View[]).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <button className="btn" onClick={() => setEditing({ event: null, date: data.today, time: "09:00" })}>+ Event</button>
      </div>
      {withSchedule.length > 0 && (
        <div className="cal-people" role="group" aria-label="Show someone's schedule">
          <span className="tiny quiet">Overlay</span>
          {withSchedule.map((p) => {
            const on = shown.includes(p.id);
            const color = personColor(data.everyone, p.id);
            return (
              <button key={p.id} className="cal-person" aria-pressed={on} onClick={() => toggle(p.id)}
                style={{ "--who": color } as React.CSSProperties}>
                <span className="cal-person-dot" aria-hidden />{firstNameOf(p)}
              </button>
            );
          })}
        </div>
      )}
      {view !== "agenda" && (
        <div className="cal-toolbar">
          <button className="btn" aria-label="Previous" onClick={() => shift(-1)}>{Icon.back}</button>
          <button className="btn" onClick={() => setAnchor(data.today)}>Today</button>
          <button className="btn" aria-label="Next" onClick={() => shift(1)}>{Icon.chev}</button>
          <span className="cal-title">{title(view, anchor)}</span>
        </div>
      )}

      {view === "week" && <WeekView {...viewProps} />}
      {view === "month" && <MonthView {...viewProps} />}
      {view === "agenda" && (
        <Agenda events={events} overlay={overlay} goals={data.goals} tz={tz} today={data.today}
          onOpen={(e) => setEditing({ event: e, date: data.today, time: "09:00" })}
          onAdd={(d) => setEditing({ event: null, date: d, time: "09:00" })} />
      )}
      {overlayPeople.filter((p) => p.schedule?.note).map((p) => (
        <p key={p.id} className="tiny quiet" style={{ marginTop: 8 }}>
          <strong>{firstNameOf(p)}:</strong> {p.schedule!.note}
        </p>
      ))}
      {view !== "agenda" && (
        <p className="tiny quiet" style={{ marginTop: 8 }}>
          {matchMedia("(pointer: fine)").matches
            ? "Click or drag on an empty slot to add · click an event to edit · drag to move"
            : "Tap an empty slot to add, or press, hold and drag to size it · tap an event to edit · drag to move"}
        </p>
      )}

      {editing && (
        <EventSheet
          event={editing.event}
          defaultDate={editing.date}
          defaultTime={editing.time}
          defaultEnd={editing.end}
          tz={tz}
          places={data.places}
          goals={data.goals}
          tracked={!!editing.event?.commitment_id && data.commitments.some((c) => c.id === editing.event!.commitment_id)}
          onClose={() => setEditing(null)}
          onSaved={changed}
        />
      )}
    </>
  );
}

/** "Sam · Work 12–8 · Gym 8–9:30 (flexible)" */
function OverlayLine({ spans }: { spans: ScheduleSpan[] }) {
  if (!spans.length) return null;
  const byPerson = new Map<string, ScheduleSpan[]>();
  for (const x of spans) byPerson.set(x.person.id, [...(byPerson.get(x.person.id) ?? []), x]);
  return (
    <>
      {[...byPerson.values()].map((list) => (
        <div key={list[0].person.id} className="agenda-overlay" style={{ "--who": list[0].color } as React.CSSProperties}>
          <span className="cal-person-dot" aria-hidden />
          <span><strong>{firstNameOf(list[0].person)}</strong>{" · "}
            {list.map((x) => `${x.block.label} ${spanLabel(x.startMin, x.endMin)}${x.block.soft ? " (flexible)" : ""}`).join(" · ")}
          </span>
        </div>
      ))}
    </>
  );
}

function Agenda(
  { events, overlay, goals, tz, today, onOpen, onAdd }: {
    events: CalendarEvent[];
    overlay: ScheduleSpan[];
    goals: Goal[];
    tz: string;
    today: string;
    onOpen: (e: CalendarEvent) => void;
    onAdd: (date: string) => void;
  },
) {
  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const d = localDate(tz, new Date(e.starts_at));
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  for (const x of overlay) if (!byDay.has(x.date)) byDay.set(x.date, []);
  const upcoming = [...byDay.keys()].filter((d) => d >= today && d <= addDays(today, DAYS_AHEAD)).sort();
  const past = [...byDay.keys()].filter((d) => d < today && byDay.get(d)!.length).sort().reverse();

  const row = (e: CalendarEvent) => {
    const over = Date.parse(e.ends_at ?? e.starts_at) < Date.now() && !e.all_day;
    return (
      <button key={e.id} className="agenda-event" onClick={() => onOpen(e)}
        style={{ ...areaStyle(goals, e), ...(over ? { opacity: 0.55 } : {}) }}>
        <span className="agenda-bar" aria-hidden />
        <div style={{ width: 84, flex: "none" }} className="small">{eventTime(e, tz)}</div>
        <div className="row-main">
          <div className="row-title">{e.display_title}</div>
          {((e.location && !e.is_private) || e.leave_at) && (
            <div className="row-sub">
              {[e.is_private ? "" : placeLabel(e.location), e.leave_at ? `leave ${clock(e.leave_at, tz)} · ${travelLabel(e)}` : ""]
                .filter(Boolean).join(" · ")}
            </div>
          )}
        </div>
        <span className="chev">{Icon.chev}</span>
      </button>
    );
  };

  return (
    <>
      {upcoming.length === 0 && (
        <div className="empty">Nothing coming up. Add an event, or tell Claude at your check-in.</div>
      )}
      {upcoming.map((d) => (
        <section key={d} className={`agenda-day${d === today ? " today" : ""}`}>
          <header className="agenda-head">
            <span className="agenda-date">
              <span className="agenda-num">{Number(d.slice(8))}</span>
              <span>{dayHeading(d, today)}</span>
            </span>
            <button className="btn text tiny" style={{ minHeight: 0, padding: 0 }} onClick={() => onAdd(d)}>+ add</button>
          </header>
          <OverlayLine spans={overlay.filter((x) => x.date === d)} />
          {byDay.get(d)!.map(row)}
        </section>
      ))}
      {past.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <Collapsible label="Past 7 days">
            {past.map((d) => (
              <section key={d} className="agenda-day">
                <header className="agenda-head"><span className="agenda-date">{dayHeading(d, today)}</span></header>
                {byDay.get(d)!.map(row)}
              </section>
            ))}
          </Collapsible>
        </div>
      )}
    </>
  );
}
