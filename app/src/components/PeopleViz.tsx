// People at a glance, all from data the app already keeps:
// - Keep close: per circle, how many people are within their keep-in-touch rhythm
//   (people_status: their own rhythm, else the closeness default: inner ~3 weeks,
//   close ~2 months, known has no reminders and isn't counted). After shadcn/ui's
//   radial chart (Recharts, MIT), drawn as plain SVG.
// - Coming up: the next birthdays as a swipeable row (shadcn/ui Carousel's idea,
//   Embla, MIT; native scroll-snap here) with where the gift stands.
// - Faces: family and friends as avatars, an amber ring when it's time to reach
//   out, and a line of logged catch-ups per week over the last 12 weeks.

import type { TodayData } from "../lib/data";
import { dayLabel } from "../lib/people";
import { addDays, weekdayIndex } from "../lib/time";
import type { Circle, Person } from "../lib/types";
import { CIRCLES } from "../lib/types";
import { Avatar } from "./Avatar";

const RING_COLORS = ["#4a4af4", "#8e8ef7", "#b9b9fa", "#d6d6fc"];

export function KeepClose({ data }: { data: TodayData }) {
  const rows = CIRCLES.map((c) => {
    const tracked = data.everyone.filter((p) => p.circle === c.value && data.status[p.id]?.rhythm_days != null);
    const inTouch = tracked.filter((p) => (data.status[p.id]?.overdue_days ?? 0) <= 0).length;
    return { circle: c.value, name: c.plural, tracked: tracked.length, inTouch };
  }).filter((r) => r.tracked > 0).slice(0, 4);
  if (rows.length === 0) return null;

  const size = 132, stroke = 10, gap = 4;
  return (
    <section className="keep-close" aria-label="Keeping in touch">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
        aria-label={rows.map((r) => `${r.name}: ${r.inTouch} of ${r.tracked} in touch`).join(", ")}>
        {rows.map((r, i) => {
          const rad = size / 2 - stroke / 2 - i * (stroke + gap);
          const len = 2 * Math.PI * rad;
          return (
            <g key={r.circle}>
              <circle cx={size / 2} cy={size / 2} r={rad} fill="none" className="kc-track" strokeWidth={stroke} />
              <circle cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={RING_COLORS[i]} strokeWidth={stroke}
                strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - r.inTouch / r.tracked)}
                transform={`rotate(-90 ${size / 2} ${size / 2})`} className="kc-arc"
                style={{ opacity: r.inTouch ? 1 : 0 }} />
            </g>
          );
        })}
      </svg>
      <div className="kc-copy">
        <div className="kc-title">Keep <span className="serif">close</span></div>
        <ul className="kc-legend">
          {rows.map((r, i) => (
            <li key={r.circle}>
              <span className="kc-swatch" style={{ background: RING_COLORS[i] }} aria-hidden="true" />
              <span style={{ flex: 1 }}>{r.name}</span>
              <span className="quiet">{r.inTouch}/{r.tracked} in touch</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ComingUp({ data, onOpen }: { data: TodayData; onOpen: (id: string) => void }) {
  const soon = data.everyone
    .map((p) => ({ p, s: data.status[p.id] }))
    .filter(({ s }) => s?.birthday_in_days != null && s.birthday_in_days <= 60)
    .sort((a, b) => a.s.birthday_in_days! - b.s.birthday_in_days!)
    .slice(0, 6);
  if (soon.length === 0) return null;
  const giftLine = (p: Person) => {
    const gifts = data.gifts.filter((g) => g.person_id === p.id && g.status !== "given");
    if (gifts.some((g) => g.status === "bought")) return "Gift bought";
    if (gifts.length) return `Gift idea: ${gifts[0].title}`;
    return "No gift idea yet";
  };
  return (
    <>
      <div className="section-label section-count"><span>Coming up</span><span>{soon.length} birthdays</span></div>
      <div className="carousel" role="list">
        {soon.map(({ p, s }) => (
          <button key={p.id} role="listitem" className="bday-card" onClick={() => onOpen(p.id)}>
            <span className="bday-head">
              <Avatar name={p.name} size={52} badge="gift" />
              <span className="bday-who">
                <span className="bday-name">{p.name.split(" ")[0]}</span>
                <span className="bday-when">
                  {s.birthday_in_days === 0 ? "Today" : dayLabel(addDays(data.today, s.birthday_in_days!), data.today)}
                  {p.relationship ? ` · ${p.relationship}` : ""}
                </span>
              </span>
            </span>
            <span className="bday-gift">{giftLine(p)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Logged catch-ups per week, oldest to newest, for the 12 weeks ending this week. */
export function weeklyContacts(data: TodayData, personId: string): number[] {
  const monday = addDays(data.today, -weekdayIndex(data.today));
  const start = addDays(monday, -77);
  const counts = Array(12).fill(0);
  for (const c of data.contacts12w) {
    if (!c.person_ids.includes(personId) || c.occurred_on < start) continue;
    const week = Math.floor((Date.parse(`${c.occurred_on}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / (7 * 86_400_000));
    if (week >= 0 && week < 12) counts[week]++;
  }
  return counts;
}

function Sparkline({ counts, due }: { counts: number[]; due: boolean }) {
  const w = 72, h = 22;
  const max = Math.max(1, ...counts);
  const total = counts.reduce((a, b) => a + b, 0);
  const pts = counts.map((c, i) => [(i / (counts.length - 1)) * (w - 4) + 2, h - 3 - (c / max) * (h - 6)]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
      aria-label={total ? `${total} catch-ups logged in 12 weeks` : "No catch-ups logged in 12 weeks"}>
      <path d={d} fill="none" stroke={total ? (due ? "#c4742a" : "var(--accent)") : "var(--line)"} strokeWidth="1.6"
        strokeLinejoin="round" strokeLinecap="round" strokeDasharray={total ? undefined : "3 3"} />
    </svg>
  );
}

export function Faces(
  { data, circles, onOpen }: { data: TodayData; circles: Circle[]; onOpen: (id: string) => void },
) {
  const people = data.everyone.filter((p) => circles.includes(p.circle))
    .sort((a, b) => (data.status[b.id]?.overdue_days ?? -999) - (data.status[a.id]?.overdue_days ?? -999)
      || a.name.localeCompare(b.name));
  if (people.length === 0) return null;
  const sub = (p: Person) => {
    const s = data.status[p.id];
    if (s?.overdue_days != null && s.overdue_days > 0) return "Reach out";
    if (!s?.last_contact_on) return "No catch-up yet";
    const days = Math.round((Date.parse(`${data.today}T12:00:00Z`) - Date.parse(`${s.last_contact_on}T12:00:00Z`)) / 86_400_000);
    return days < 7 ? `${days} d ago` : `${Math.round(days / 7)} wk ago`;
  };
  return (
    <div className="faces">
      {people.map((p) => {
        const due = (data.status[p.id]?.overdue_days ?? 0) > 0;
        return (
          <button key={p.id} className="face" onClick={() => onOpen(p.id)}
            aria-label={`${p.name}${due ? ", time to reach out" : ""}`}>
            <Avatar name={p.name} size={64} due={due} />
            <span className="face-name">{p.name.split(" ")[0]}</span>
            <span className={`face-sub${due ? " due" : ""}`}>{sub(p)}</span>
            <Sparkline counts={weeklyContacts(data, p.id)} due={due} />
          </button>
        );
      })}
    </div>
  );
}
