// Decisions as a deck: one card at a time, swipe right to say yes, left to set it
// aside for now, with story-style bars for how far through the pile they are, and
// the whole pile one tap away as a list (new ones slide in on top, after Magic UI's
// Animated List, MIT). Works for every kind of decision: drafts, "did you send
// it?", learning picks, placements and someday to-dos. Swiping right presses the
// card's own main button, so each kind keeps exactly the action it already has.

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { TodayData } from "../lib/data";
import { DecisionCard, type Decision } from "./DecisionCards";

const keyOf = (d: Decision) => `${d.kind}:${d.id}`;
const KIND: Record<Decision["kind"], string> = {
  draft: "Draft",
  "sent-check": "Did you send it?",
  resource: "Learning pick",
  someday: "Someday",
  placement: "Placed for you",
  "post-idea": "Post idea",
  "post-ask": "Event post",
  "post-draft": "LinkedIn post",
};

export function DecisionDeck(
  { decisions, data, reload }: { decisions: Decision[]; data: TodayData; reload: () => void },
) {
  const [aside, setAside] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Bars: everything seen since the page opened, filled for the ones handled.
  const seen = useRef(new Set<string>());
  for (const d of decisions) seen.current.add(keyOf(d));
  const total = seen.current.size;
  const handled = total - decisions.length;

  const ordered = [
    ...decisions.filter((d) => !aside.includes(keyOf(d))),
    ...decisions.filter((d) => aside.includes(keyOf(d))),
  ];
  const current = ordered[0];
  const behind = ordered.slice(1, 3);
  useEffect(() => { setDx(0); setLeaving(0); }, [current && keyOf(current)]);

  if (!current) return null;

  const setAsideNow = () => {
    setLeaving(-1);
    window.setTimeout(() => {
      setAside((a) => [...a.filter((k) => k !== keyOf(current)), keyOf(current)]);
      setLeaving(0);
      setDx(0);
    }, 220);
  };
  // Yes: press the card's own primary button (Approve, Commit, Accept, Schedule today, Yes sent).
  const sayYes = () => {
    const primary = cardRef.current?.querySelector<HTMLButtonElement>(".btn.primary");
    if (!primary) return setDx(0);
    setLeaving(1);
    window.setTimeout(() => { primary.click(); setDx(0); setLeaving(0); }, 200);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, textarea, input")) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current || start.current.id !== e.pointerId) return;
    const mx = e.clientX - start.current.x;
    if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(e.clientY - start.current.y)) setDx(mx);
  };
  const onUp = () => {
    if (!start.current) return;
    start.current = null;
    if (dx > 110) sayYes();
    else if (dx < -110) setAsideNow();
    else setDx(0);
  };

  const shift = leaving === 1 ? 420 : leaving === -1 ? -420 : dx;
  const stamp = dx > 40 ? "yes" : dx < -40 ? "later" : "";

  return (
    <section className="deck" aria-label="Decisions">
      <div className="section-label section-count">
        <span>Decisions</span>
        <span>{handled + 1} of {total}</span>
      </div>
      <div className="deck-bars" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={i < handled ? "done" : i === handled ? "now" : ""} />
        ))}
      </div>

      <div className="deck-stack">
        {behind.map((d, i) => <div key={keyOf(d)} className={`deck-ghost g${i + 1}`} aria-hidden="true" />)}
        <div
          ref={cardRef}
          className={`deck-card${dx || leaving ? " moving" : ""}`}
          style={{ transform: `translateX(${shift}px) rotate(${shift / 24}deg)`, opacity: leaving ? 0 : 1 }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        >
          <div className="deck-kind">{KIND[current.kind]}</div>
          {stamp && <span className={`deck-stamp ${stamp}`} aria-hidden="true">{stamp === "yes" ? "Yes" : "Later"}</span>}
          <DecisionCard decision={current} data={data} reload={reload} />
        </div>
      </div>

      <div className="deck-actions">
        <button className="deck-btn" aria-label="Set aside for now" onClick={setAsideNow}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <button className="btn text" onClick={() => setShowAll(!showAll)}>{showAll ? "Hide the list" : `See all ${decisions.length}`}</button>
        <button className="deck-btn yes" aria-label="Yes" onClick={sayYes}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </button>
      </div>
      <p className="deck-hint">Swipe right for yes · left to set it aside</p>

      {showAll && (
        <div className="deck-list">
          {decisions.map((d) => (
            <div key={keyOf(d)} className="deck-list-item">
              <span className={`deck-pill k-${d.kind}`}>{KIND[d.kind]}</span>
              <DecisionCard decision={d} data={data} reload={reload} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
