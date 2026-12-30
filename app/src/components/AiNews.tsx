// the day's AI news, one quiet row on Today. A cloud routine writes the list every
// morning; a tap opens it. Nothing here asks anything of them: no count to clear, no "read".

import { useState } from "react";
import { openInSafari } from "../lib/claude";
import { newsLabel, type NewsToday } from "../lib/news";
import { Icon, Sheet } from "./ui";

export function AiNews({ news, compact = false }: { news: NewsToday; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!news) return null;
  // In Today's header: a small chip; on a quiet day there's nothing to open, so no chip.
  if (compact && news.kind === "quiet") return null;
  // A quiet day is a line of text, not a button: there is nothing to open.
  if (news.kind === "quiet") {
    return <p className="news-row">AI news · <span className="news-row-rest">{newsLabel(news)}</span></p>;
  }
  const n = news.items.length;
  return (
    <>
      {compact
        ? (
          <button className="tool-chip tool-icon" onClick={() => setOpen(true)} aria-haspopup="dialog"
            title="AI news" aria-label={`AI news: ${n} ${n === 1 ? "item" : "items"} today`}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M16 6h3a1 1 0 0 1 1 1v11a2 2 0 0 1-4 0V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v12a3 3 0 0 0 3 3h11" />
              <path d="M8 8h4M8 12h4M8 16h4" />
            </svg>
          </button>
        )
        : (
          <button className="news-row" onClick={() => setOpen(true)} aria-haspopup="dialog"
            aria-label={`AI news: ${n} ${n === 1 ? "item" : "items"} today`}>
            <span>{newsLabel(news)}</span>
            <span className="news-row-rest">{news.items[0].headline}</span>
            <span className="chev" aria-hidden>{Icon.chev}</span>
          </button>
        )}
      {open && (
        <Sheet label="AI news" onClose={() => setOpen(false)}>
          <h2>Today's <span className="serif">AI news.</span></h2>
          <div className="sub">{n === 1 ? "One thing" : `${n} things`} worth knowing, most important first.</div>
          <ol className="news-list">
            {news.items.map((item, i) => (
              <li key={item.url}>
                <button className="news-item" onClick={() => openInSafari(item.url)}>
                  <span className="news-rank" aria-hidden>{i + 1}</span>
                  <span className="news-body">
                    <span className="news-headline">{item.headline}</span>
                    {item.why && <span className="news-why">{item.why}</span>}
                    <span className="news-source">{item.source}{Icon.external}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Sheet>
      )}
    </>
  );
}
