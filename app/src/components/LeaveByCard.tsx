import { useEffect, useRef, useState } from "react";
import type { TodayData } from "../lib/data";
import type { CalendarEvent } from "../lib/types";
import { clock, localDate } from "../lib/time";

const WINDOW_MS = 3 * 3600_000;

/** The next located event whose leave-by time is within 3 hours (or just passed). */
export function nextLeave(events: CalendarEvent[]): CalendarEvent | null {
  const now = Date.now();
  return events.find((e) =>
    e.leave_at && Date.parse(e.starts_at) > now && Date.parse(e.leave_at) - now < WINDOW_MS
  ) ?? null;
}

/** Leave by: a big, light time with the day's one warm glow, the event, travel, and "Alarm set". */
export function LeaveByCard(
  { event, data, highlight, onOpen }: { event: CalendarEvent; data: TodayData; highlight: boolean; onOpen: () => void },
) {
  const tz = data.profile.timezone;
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight]);

  // Live countdown (Kibo UI's Relative Time idea, MIT): "Leave in 1 h 40 min", refreshed every 30 s.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const late = Date.parse(event.leave_at!) <= now;
  const mins = Math.max(0, Math.round((Date.parse(event.leave_at!) - now) / 60_000));
  const countdown = late ? "Time to go" : mins < 60 ? `Leave in ${mins} min` : `Leave in ${Math.floor(mins / 60)} h ${mins % 60} min`;
  const alarmSet = data.alarmsToday?.some((a) => a.event_id === event.id) ?? false;
  const isToday = localDate(tz, new Date(event.leave_at!)) === data.today;
  // Arriving early is the point: say when, not how far.
  const arrive = event.travel_minutes
    ? `${event.travel_minutes} min${event.travel_estimated ? " (estimate)" : ""} · arrive ${clock(
      new Date(Math.max(Date.parse(event.leave_at!), Date.now()) + event.travel_minutes * 60_000).toISOString(), tz)}`
    : "";

  return (
    <button ref={ref} className={`leave-card${highlight ? " highlight" : ""}`} onClick={onOpen}>
      <div className="leave-time">
        {clock(event.leave_at!, tz).split(" ")[0]}
        <span className="leave-ampm">{clock(event.leave_at!, tz).split(" ")[1]}</span>
      </div>
      <div style={{ color: "var(--text-2)" }}>
        {late ? "Leave now" : "Leave"} for {event.display_title} at {clock(event.starts_at, tz)}{where(event)}
      </div>
      {arrive && <div className="small quiet" style={{ marginTop: 2 }}>{arrive}</div>}
      <span className={`pill-tag countdown${late || mins <= 15 ? " soon" : ""}`} role="timer" aria-live="off">
        <span className="countdown-dot" aria-hidden />{countdown}
      </span>
      {isToday && alarmSet && (
        <span className="pill-tag">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="13" r="7" /><path d="M12 10v3l2 2M5 4 2.5 6.5M19 4l2.5 2.5" />
          </svg>
          Alarm set
        </span>
      )}
    </button>
  );
}

/** " · Office", unless the title already says where (or it's private: its place would give it away). */
function where(e: CalendarEvent): string {
  const place = e.is_private ? null : e.place_name ?? e.location;
  if (!place || e.title.toLowerCase().includes(place.toLowerCase())) return "";
  return ` · ${place}`;
}
