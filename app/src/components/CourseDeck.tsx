// The weekly course deck: a handful of short technical courses, one picked a week.
// - CourseDeck: the cards they swipe through when nothing is picked. Swiping is the
//   browser's own scrolling (scroll snap), so it also works with the arrow buttons, the
//   keyboard and a screen reader. Every card is a good pick; there is no wrong one.
// - PinnedCourse: the week's course on top of Growth: log a session, finish it, or, a
//   week in, say whether it's still the right one.
// Nothing here rates them: the "+12%" is what the course's hours add to the skill.

import { useEffect, useRef, useState } from "react";
import { decideResource, finishCourse, keepCourse, letCourseGo, logOccurrence, putCourseBack, setCommitmentActive, undo, type TodayData } from "../lib/data";
import { sessionsFor, type DeckCard, type PickState } from "../lib/deck";
import { friendlyError } from "../lib/errors";
import type { Resource } from "../lib/types";
import { Sheet, useToast } from "./ui";

type Card = DeckCard<Resource>;

const hoursLabel = (h: number) => `${h} h`;
const list = (names: string[]) =>
  names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The skill's bar: where they are now, and the stretch this course adds. */
function GainBar({ card }: { card: Card }) {
  return (
    <div className="gain">
      <div className="gain-track" aria-hidden>
        <span className="gain-now" style={{ width: `${card.before}%` }} />
        <span className="gain-add" style={{ width: `${Math.max(card.gain, 0)}%` }} />
      </div>
      <div className="gain-line">
        <span>{card.skill.name}</span>
        <span>{card.gain > 0 ? `${card.before}% → ${card.after}%` : `${card.before}% · adds practice time`}</span>
      </div>
    </div>
  );
}

export function CourseDeck(
  { cards, lapsed, finished, data, reload, onLater }: {
    cards: Card[];
    /** Earlier picks whose two weeks are up: let go quietly when they pick a new one. */
    lapsed: Resource[];
    finished: Resource | null;
    data: TodayData;
    reload: () => void;
    onLater: () => void;
  },
) {
  const toast = useToast();
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);

  // Which card is in view, from the scroll position.
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const onScroll = () => {
      const kids = [...el.children] as HTMLElement[];
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      kids.forEach((k, i) => {
        if (Math.abs(k.offsetLeft + k.offsetWidth / 2 - mid) < Math.abs(kids[best].offsetLeft + kids[best].offsetWidth / 2 - mid)) best = i;
      });
      setAt(best);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [cards.length]);

  const go = (i: number) => {
    const el = rail.current;
    const kid = el?.children[Math.max(0, Math.min(cards.length - 1, i))] as HTMLElement | undefined;
    if (!el || !kid) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: kid.offsetLeft - (el.clientWidth - kid.offsetWidth) / 2, behavior: calm ? "auto" : "smooth" });
  };

  async function pick(card: Card) {
    setBusy(true);
    try {
      for (const old of lapsed) {
        const c = data.commitments.find((x) => x.resource_id === old.id);
        await letCourseGo(old.id, c?.id ?? null);
      }
      const times = sessionsFor(card.hours);
      const r = await decideResource(card.resource.id, true, times) as { event_id: string; commitment_id?: string };
      reload();
      toast("Picked for the week. It's on Today too.", {
        label: "Undo",
        run: async () => {
          if (r.commitment_id) await setCommitmentActive(r.commitment_id, false);
          await undo(r.event_id);
          reload();
        },
      });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save that"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cdeck" aria-label="This week's course">
      <div className="cdeck-head">
        <h2 className="kc-title">Pick this week's <span className="serif">course</span></h2>
        <p className="small quiet">
          {finished
            ? `You finished ${finished.title}. Pick the next one whenever you like.`
            : cards.length === 1 ? "One short course, ready when you are."
            : "Each one is short and each one is a good pick. Take the one you feel like."}
        </p>
      </div>

      <div
        className="cdeck-rail" ref={rail} role="group" aria-roledescription="carousel" aria-label="Courses to choose from" tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "ArrowRight") { e.preventDefault(); go(at + 1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); go(at - 1); }
        }}
      >
        {cards.map((card, i) => (
          <article key={card.resource.id} className="cdeck-card" aria-roledescription="slide" aria-label={`${i + 1} of ${cards.length}: ${card.resource.title}`}>
            <div className="cdeck-pills">
              <span className="cpill">{hoursLabel(card.hours)}</span>
              <span className="cpill gain-pill">{card.skill.name} +{card.gain}%</span>
            </div>
            <h3 className="cdeck-title">{card.resource.title}</h3>
            {card.resource.provider && <div className="tiny quiet">{card.resource.provider}</div>}
            <dl className="cdeck-facts">
              {card.learn && (<><dt>You'll learn</dt><dd>{card.learn}</dd></>)}
              {card.why && (<><dt>Why this one</dt><dd>{card.why}</dd></>)}
              {card.roles.length > 0 && (<><dt>Helps for</dt><dd>{list(card.roles)}</dd></>)}
            </dl>
            <GainBar card={card} />
            <div className="card-actions">
              <button className="btn primary" disabled={busy} onClick={() => pick(card)}>Pick this one</button>
              {card.resource.url && (
                <a className="btn" href={card.resource.url} target="_blank" rel="noreferrer" style={{ display: "grid", placeItems: "center", textDecoration: "none", flex: "0 0 auto" }}>
                  Look
                </a>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="cdeck-nav">
        <button className="deck-btn" aria-label="Previous course" disabled={at === 0} onClick={() => go(at - 1)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <span className="small quiet" aria-live="polite">{at + 1} of {cards.length}</span>
        <button className="deck-btn" aria-label="Next course" disabled={at >= cards.length - 1} onClick={() => go(at + 1)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      <button className="btn cdeck-later" onClick={onLater}>Not now, show me Growth</button>
    </section>
  );
}

/** The deck, folded away: one line that brings it back. */
export function DeckLater({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <div className="card week-course">
      <div className="card-label">This week's course</div>
      <p className="small quiet" style={{ margin: "0 0 4px" }}>
        {count === 1 ? "One short course is waiting." : `${count} short courses are waiting. Any of them is a good pick.`}
      </p>
      <div className="card-actions">
        <button className="btn primary" onClick={onOpen}>See the courses</button>
      </div>
    </div>
  );
}

/** Nothing picked and nothing to pick from yet. */
export function DeckEmpty({ finished }: { finished: Resource | null }) {
  return (
    <div className="card week-course">
      <div className="card-label">This week's course</div>
      <p className="small quiet" style={{ margin: 0 }}>
        {finished ? `You finished ${finished.title}. ` : ""}A fresh set of short courses arrives at your next check-in.
      </p>
    </div>
  );
}

const WHEN: Record<PickState, (left: number) => string> = {
  fresh: (n) => (n === 1 ? "last day of its week" : `${n} days left this week`),
  ask: () => "a week in",
  kept: (n) => (n === 1 ? "kept one more week · last day" : `kept one more week · ${n} days left`),
  over: () => "",
};

export function PinnedCourse(
  { card, state, daysLeft, data, reload }: { card: Card; state: PickState; daysLeft: number; data: TodayData; reload: () => void },
) {
  const toast = useToast();
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const r = card.resource;
  const commitment = data.commitments.find((c) => c.resource_id === r.id && c.active) ?? null;
  const sessions = commitment
    ? data.done12w.filter((o) => o.commitment_id === commitment.id && (!r.start_date || o.occurred_on >= r.start_date)).length
    : 0;
  const left = card.hours; // hours not logged yet
  const fail = (e: unknown) => toast(friendlyError(e, "Couldn't save that"));
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const letGo = () => run(async () => {
    const events = await letCourseGo(r.id, commitment?.id ?? null);
    reload();
    toast("Let go. The other courses are back.", {
      label: "Undo", run: async () => { for (const ev of events.reverse()) await undo(ev); reload(); },
    });
  });

  return (
    <div className="card week-course pinned-course">
      <div className="card-label">This week's course</div>
      <div className="card-title"><span>{r.title}</span></div>
      <div className="card-line">
        {[r.provider, `about ${hoursLabel(r.est_hours ?? card.hours)}`, WHEN[state](daysLeft)].filter(Boolean).join(" · ")}
      </div>
      <GainBar card={card} />
      <div className="card-line">
        {sessions === 0 ? "No session logged yet" : `${sessions} session${sessions === 1 ? "" : "s"} logged`}
        {commitment?.done_today ? " · one today" : ""}
      </div>

      {state === "ask" && (
        <div className="pinned-ask">
          <p className="small" style={{ margin: "0 0 10px" }}>It's been a week. Is this still the right one?</p>
          <div className="card-actions" style={{ marginTop: 0 }}>
            <button className="btn" disabled={busy} onClick={() => run(async () => {
              await keepCourse(r.id);
              // Keeping it brings its circle back to Today if the commitment was paused.
              const paused = data.commitments.find((c) => c.resource_id === r.id && !c.active);
              if (!commitment && paused) await setCommitmentActive(paused.id, true);
              reload();
              toast("Kept for one more week");
            })}>Yes, one more week</button>
            <button className="btn" disabled={busy} onClick={letGo}>Let it go</button>
          </div>
        </div>
      )}

      <div className="card-actions">
        {commitment && (
          <button className="btn primary" disabled={busy} onClick={() => run(async () => {
            const res = await logOccurrence(commitment.id, "done");
            reload();
            toast("Session logged", { label: "Undo", run: () => undo(res.event_id).then(reload) });
          })}>Log a session</button>
        )}
        <button className={`btn${commitment ? "" : " primary"}`} disabled={busy} onClick={() => setFinishing(true)}>I finished it</button>
      </div>
      <div className="pinned-links">
        {r.url && <a className="btn text" href={r.url} target="_blank" rel="noreferrer">Open the course</a>}
        {state !== "ask" && (
          <button className="btn text" disabled={busy} onClick={() => run(async () => {
            await putCourseBack(r.id, commitment?.id ?? null);
            reload();
            toast("Back in the deck. Pick whichever you like.");
          })}>Choose another</button>
        )}
      </div>

      {finishing && (
        <Sheet label="Finish the course" onClose={() => setFinishing(false)}>
          <h2>Finished <span className="serif">{r.title}</span>?</h2>
          <div className="sub">
            {left > 0 ? `It adds ${hoursLabel(left)} of course time to ${card.skill.name}` : `It counts toward ${card.skill.name}`}
            {card.gain > 0 ? `, from ${card.before}% to ${card.after}%.` : "."} Your next pick opens right away.
          </div>
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => run(async () => {
              await finishCourse(r, commitment?.id ?? null);
              setFinishing(false);
              reload();
              toast(card.gain > 0 ? `Done. ${card.skill.name} is at ${card.after}%.` : "Done. Nicely finished.");
            })}>Yes, finished</button>
            <button className="btn" onClick={() => setFinishing(false)}>Not yet</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
