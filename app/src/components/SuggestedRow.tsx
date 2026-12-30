// Suggested: a row of advanced AI talks, articles and papers under the week's
// course. Nothing to commit to: a tap opens one in Safari, "Seen" and "Not for me" clear
// it. Claude refreshes the row at each check-in and reads back what they cleared.
// Swiping is the browser's own scrolling (scroll snap), so the arrows, the keyboard and a
// screen reader work too. A card with no picture shows a soft tile with the source's initial.

import { useRef, useState } from "react";
import { openInSafari } from "../lib/claude";
import { markSeen, notForMe, putSuggestionBack, undo } from "../lib/data";
import { friendlyError } from "../lib/errors";
import type { Resource } from "../lib/types";
import { agoLabel, refreshedOn, type WatchCard } from "../lib/watch";
import { useToast } from "./ui";

type Card = WatchCard<Resource>;

function Preview({ card }: { card: Card }) {
  const [broken, setBroken] = useState(false);
  const picture = card.image && !broken;
  return (
    <div className={`sug-thumb${picture ? "" : " tile"}`} aria-hidden>
      {picture
        ? (
          <img
            src={card.image!} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            // YouTube answers a missing thumbnail with a small grey placeholder (120 px wide), not an error.
            // A cached picture can be loaded before React listens, so it is checked on mount as well.
            ref={(el) => { if (el?.complete && el.naturalWidth <= 120) setBroken(true); }}
            onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) setBroken(true); }}
          />
        )
        : <span className="sug-initial serif">{card.source.trim().charAt(0).toUpperCase()}</span>}
      {card.kind === "Talk" && (
        <span className="sug-play">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>
        </span>
      )}
    </div>
  );
}

export function SuggestedRow({ cards, today, reload }: { cards: Card[]; today: string; reload: () => void }) {
  const toast = useToast();
  const rail = useRef<HTMLDivElement>(null);
  const aim = useRef<number | null>(null);
  const settle = useRef<number | undefined>(undefined);
  // Cleared cards leave at once; the saved change catches up behind.
  const [gone, setGone] = useState<Set<string>>(new Set());
  const shown = cards.filter((c) => !gone.has(c.resource.id));
  if (shown.length === 0) return null;
  const updated = agoLabel(refreshedOn(cards), today);

  const hide = (id: string, on: boolean) => setGone((s) => {
    const next = new Set(s);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  const step = (dir: 1 | -1) => {
    const el = rail.current;
    const kid = el?.firstElementChild as HTMLElement | null;
    if (!el || !kid) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Two quick taps move two cards: count from where the row is heading, not where it is mid-glide.
    const width = kid.offsetWidth + 12;
    const from = aim.current ?? el.scrollLeft;
    const to = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, (Math.round(from / width) + dir) * width));
    aim.current = to;
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => { aim.current = null; }, 600);
    el.scrollTo({ left: to, behavior: calm ? "auto" : "smooth" });
  };

  async function clear(card: Card, seen: boolean) {
    const r = card.resource;
    hide(r.id, true);
    try {
      const eventId = seen ? (await markSeen(r), null) : (await notForMe(r.id)).event_id;
      reload();
      toast(seen ? "Marked as seen" : "Got it. Fewer like this.", {
        label: "Undo",
        run: async () => {
          await (eventId ? undo(eventId) : putSuggestionBack(r.id));
          hide(r.id, false);
          reload();
        },
      });
    } catch (e) {
      hide(r.id, false);
      toast(friendlyError(e, "Couldn't save that"));
    }
  }

  return (
    <section className="sug" aria-label="Suggested talks, articles and papers">
      <div className="sug-head">
        <div>
          <div className="section-label">Suggested</div>
          <h2 className="sug-title">Worth a <span className="serif">look</span></h2>
        </div>
        {shown.length > 1 && (
          <div className="sug-nav">
            <button className="deck-btn" aria-label="Previous suggestion" onClick={() => step(-1)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button className="deck-btn" aria-label="Next suggestion" onClick={() => step(1)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        )}
      </div>
      <p className="small sug-sub">
        Recent and advanced. Nothing to commit to.{updated ? ` Updated ${updated}.` : ""}
      </p>

      <div
        className="sug-rail" ref={rail} role="group" aria-roledescription="carousel" aria-label="Suggestions" tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
        }}
      >
        {shown.map((card, i) => {
          const r = card.resource;
          const length = `${card.minutes} min ${card.verb}`;
          const ago = agoLabel(card.published, today);
          return (
            <article key={r.id} className="sug-card" aria-roledescription="slide" aria-label={`${i + 1} of ${shown.length}: ${r.title}`}>
              <button
                className="sug-open" onClick={() => r.url && openInSafari(r.url)}
                aria-label={`Open ${r.title}, ${card.kind.toLowerCase()} from ${card.source}, ${length}`}
              >
                <Preview card={card} />
                <span className="sug-meta">
                  <span className="sug-source">{card.source}</span>
                  <span className="cpill">{length}</span>
                </span>
                <span className="sug-name">{r.title}</span>
                {card.why && <span className="sug-why">{card.why}</span>}
                <span className="sug-when">{[card.kind, ago].filter(Boolean).join(" · ")}</span>
              </button>
              <div className="sug-actions">
                <button className="btn" onClick={() => clear(card, true)}>Seen</button>
                <button className="btn" onClick={() => clear(card, false)}>Not for me</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
