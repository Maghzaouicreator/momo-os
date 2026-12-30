// Habits over time. The heatmap is after Kibo UI's Contribution Graph (MIT):
// 12 weeks, Monday to Sunday, darker for days with more habit check-ins.
// Week dots: Monday to Sunday for one habit, filled on the days it was done.

import type { TodayData } from "../lib/data";
import { addDays, weekdayIndex } from "../lib/time";

const SHADES = ["var(--hm-0)", "#c4c4fb", "#8e8ef7", "#4a4af4"];
const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

export function HabitHeatmap({ data }: { data: TodayData }) {
  const monday = addDays(data.today, -weekdayIndex(data.today));
  const start = addDays(monday, -77);
  const perDay = new Map<string, number>();
  for (const o of data.done12w) perDay.set(o.occurred_on, (perDay.get(o.occurred_on) ?? 0) + 1);

  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const date = addDays(start, w * 7 + d);
    const n = perDay.get(date) ?? 0;
    return { date, n, future: date > data.today, today: date === data.today };
  }));
  const total = data.done12w.length;
  const shade = (n: number) => SHADES[Math.min(3, n === 0 ? 0 : n <= 1 ? 1 : n <= 3 ? 2 : 3)];

  return (
    <section className="heatmap-card" aria-label="Habit check-ins, last 12 weeks">
      <div className="heatmap-head">
        <span className="kc-title">Your <span className="serif">rhythm</span></span>
        <span className="quiet small">last 12 weeks</span>
      </div>
      <div className="heatmap" role="img" aria-label={`${total} check-ins in 12 weeks`}>
        {weeks.map((week, w) => (
          <div key={w} className="hm-col">
            {week.map((day) => (
              <span key={day.date} className={`hm-cell${day.today ? " today" : ""}`}
                style={{ background: day.future ? "transparent" : shade(day.n) }}
                title={day.future ? undefined : `${day.date}: ${day.n} check-in${day.n === 1 ? "" : "s"}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="heatmap-foot">
        <span style={{ flex: 1 }}>{total} check-ins</span>
        <span>Less</span>
        {SHADES.map((c) => <span key={c} className="hm-key" style={{ background: c }} />)}
        <span>More</span>
      </div>
    </section>
  );
}

export function WeekDots({ data, commitmentId }: { data: TodayData; commitmentId: string }) {
  const monday = addDays(data.today, -weekdayIndex(data.today));
  const done = new Set(data.occurrencesWeek
    .filter((o) => o.commitment_id === commitmentId && o.status === "done").map((o) => o.occurred_on));
  const days = LETTERS.map((l, i) => {
    const date = addDays(monday, i);
    return { l, date, done: done.has(date), today: date === data.today, future: date > data.today };
  });
  return (
    <span className="week-dots" aria-label={`Done ${days.filter((d) => d.done).length} days this week`}>
      {days.map((d) => (
        <span key={d.date} className="wd">
          <span className="wd-l" aria-hidden="true">{d.l}</span>
          <span className={`wd-dot${d.done ? " on" : ""}${d.today ? " today" : ""}${d.future ? " future" : ""}`} aria-hidden="true" />
        </span>
      ))}
    </span>
  );
}
