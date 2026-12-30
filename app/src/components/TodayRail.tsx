// Desktop right rail for Today: the day as a timeline (appointments, commitment
// blocks, leave-by times), then what's waiting for tonight.

import type { TodayData } from "../lib/data";
import type { CalendarEvent } from "../lib/types";
import { clock, localDate } from "../lib/time";
import { Icon } from "./ui";

export function TodayRail(
  { data, onOpenCalendar, onCapture }: {
    data: TodayData;
    onOpenCalendar: () => void;
    onCapture?: () => void;
  },
) {
  const tz = data.profile.timezone;
  const now = Date.now();
  const today = data.events.filter((e) => localDate(tz, new Date(e.starts_at)) === data.today);
  const upcoming = data.events.filter((e) => Date.parse(e.starts_at) > now && localDate(tz, new Date(e.starts_at)) !== data.today)
    .slice(0, 3);

  const item = (e: CalendarEvent) => {
    const past = Date.parse(e.ends_at ?? e.starts_at) < now && !e.all_day;
    return (
      <div key={e.id} className={`rail-event${e.commitment_id ? " commit" : ""}${past ? " past" : ""}`}>
        <span className="rail-time">{e.all_day ? "All day" : clock(e.starts_at, tz)}</span>
        <span className="rail-title">
          {e.display_title}
          {e.leave_at && <span className="tiny quiet"> · leave {clock(e.leave_at, tz)}</span>}
        </span>
      </div>
    );
  };

  return (
    <aside className="rail">
      <div className="rail-card">
        <div className="rail-head">
          <span className="section-label" style={{ margin: 0 }}>Today's schedule</span>
          <button className="btn text tiny" onClick={onOpenCalendar}>Calendar {Icon.chev}</button>
        </div>
        {today.length === 0 && <p className="small quiet" style={{ margin: "6px 0 0" }}>Nothing on the calendar today.</p>}
        {today.map(item)}
        {upcoming.length > 0 && (
          <>
            <div className="section-label" style={{ margin: "14px 0 4px" }}>Coming up</div>
            {upcoming.map((e) => (
              <div key={e.id} className={`rail-event${e.commitment_id ? " commit" : ""}`}>
                <span className="rail-time">
                  {new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(new Date(e.starts_at))}
                </span>
                <span className="rail-title">{e.display_title} <span className="tiny quiet">{e.all_day ? "" : clock(e.starts_at, tz)}</span></span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="rail-card">
        <span className="section-label" style={{ margin: 0 }}>For tonight's check-in</span>
        <p className="small" style={{ margin: "6px 0 10px" }}>
          {data.notesWaiting
            ? `${data.notesWaiting} ${data.notesWaiting === 1 ? "note" : "notes"} waiting to be sorted.`
            : "No notes waiting."}
        </p>
        {onCapture && <button className="btn block" onClick={onCapture}>{Icon.plus}<span style={{ marginLeft: 6 }}>New note</span></button>}
      </div>
    </aside>
  );
}
