// People on Today: only when something applies, 4 rows at most (app_people_today).
// A meeting today, a thread due soon, a birthday with where the gift stands, or
// someone close they haven't talked to in a while. Each row opens their page.

import type { TodayData } from "../lib/data";
import type { PeopleTodayRow } from "../lib/types";
import { agoLabel, dayLabel } from "../lib/people";
import { addDays, clock } from "../lib/time";
import { Icon } from "./ui";
import { Avatar, type Badge } from "./Avatar";

const BADGE_FOR: Record<PeopleTodayRow["kind"], Badge> = { meeting: "calendar", thread: "thread", birthday: "gift", reach_out: "chat" };

const GIFT = { none: "No gift idea yet", idea: "Gift idea saved", bought: "Gift bought", given: "Gift given" };

export function PeopleCard({ data, onOpenPerson }: { data: TodayData; onOpenPerson: (id: string) => void }) {
  if (data.peopleToday.length === 0) return null;
  const tz = data.profile.timezone;
  const first = (name: string) => name.split(" ")[0];

  const line = (r: PeopleTodayRow): { title: string; sub: string } => {
    switch (r.kind) {
      case "meeting":
        return { title: `${r.title} · ${clock(r.starts_at, tz)}`, sub: `Before you meet ${r.names.map(first).join(", ")}` };
      case "thread":
        return { title: r.title, sub: `${r.name} · ${dayLabel(r.due_on, data.today)}` };
      case "birthday":
        return {
          title: r.in_days === 0 ? `${first(r.name)}'s birthday is today` : `${first(r.name)}'s birthday · ${dayLabel(addDays(data.today, r.in_days), data.today)}`,
          sub: GIFT[r.gift],
        };
      case "reach_out":
        return {
          title: `Reach out to ${first(r.name)}`,
          sub: r.last_contact_on ? `Last talked ${agoLabel(r.last_contact_on, data.today)}` : "No catch-up logged yet",
        };
    }
  };

  return (
    <>
      <div className="section-label">People</div>
      <div className="item-list">
        {data.peopleToday.map((r) => {
          const { title, sub } = line(r);
          return (
            <button key={`${r.kind}:${"id" in r ? r.id : r.person_id}`} className="people-row" onClick={() => onOpenPerson(r.person_id)}>
              <Avatar name={"name" in r ? r.name : r.names[0] ?? "?"} badge={BADGE_FOR[r.kind]} />
              <span className="item-main" style={{ padding: "12px 0" }}>
                <span className="item-title">{title}</span>
                <span className="item-line">{sub}</span>
              </span>
              <span className="chev">{Icon.chev}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

