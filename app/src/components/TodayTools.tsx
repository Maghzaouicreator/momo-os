// The right side of Today's header, next to the date: the weather, the day's AI news and
// what's waiting for their yes. Small chips, so the page under them can breathe. Each one opens
// its own sheet; none of them is a section of the page (Today redesign, 2026-11-27).

import { useState } from "react";
import type { TodayData } from "../lib/data";
import { isShortCourse } from "../lib/deck";
import { pendingDecisions, type Decision } from "./DecisionCards";
import { DecisionDeck } from "./DecisionDeck";
import { AiNews } from "./AiNews";
import { Weather } from "./Weather";
import { Sheet } from "./ui";

/** What waits for their yes today. Learning picks only on Sundays and Wednesdays (when they're
 *  made); short courses are picked in Growth, from the deck, never here. */
export function todayDecisions(data: TodayData): Decision[] {
  const weekday = new Date(`${data.today}T12:00:00Z`).getUTCDay();
  const pickDay = weekday === 0 || weekday === 3;
  return pendingDecisions(data).filter((d) => d.kind !== "resource" || (pickDay && !isShortCourse(d.resource)));
}

export function TodayTools({ data, reload }: { data: TodayData; reload: () => void }) {
  const [deck, setDeck] = useState(false);
  const decisions = todayDecisions(data);
  const n = decisions.length;
  return (
    <div className="today-tools">
      <Weather compact />
      <AiNews news={data.news} compact />
      {n > 0 && (
        <button className="tool-chip tool-approve" onClick={() => setDeck(true)} aria-haspopup="dialog"
          aria-label={`${n} to approve`}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 13h4l1.5 3h5L16 13h4" /><path d="M5.5 6h13L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5z" />
          </svg>
          <span>{n}</span>
        </button>
      )}
      {deck && (
        <Sheet label="To approve" tall onClose={() => { setDeck(false); reload(); }}>
          <h2>Waiting for your <span className="serif">yes.</span></h2>
          {n > 0
            ? <DecisionDeck decisions={decisions} data={data} reload={reload} />
            : <p className="quiet">Nothing left to approve.</p>}
        </Sheet>
      )}
    </div>
  );
}
