import { useState } from "react";
import { hideInsight } from "../lib/data";
import type { Insight } from "../lib/types";
import { useToast } from "./ui";
import { friendlyError } from "../lib/errors";
import { MomoMark } from "./MomoMark";

/** Momo's insight: at most one a day, written at the check-in. A message from Momo, not a
 *  section of Today: a bubble that stays just above the tab bar while they scroll. The × hides
 *  it ("seen"); on a day with nothing to say there is no bubble at all. */
export function MomoInsight({ insight, reload }: { insight: Insight | null; reload: () => void }) {
  const toast = useToast();
  const [gone, setGone] = useState<string | null>(null);
  if (!insight || gone === insight.id) return null;

  async function hide() {
    if (!insight) return;
    setGone(insight.id);
    try {
      await hideInsight(insight.id);
      reload();
    } catch (e) {
      setGone(null);
      toast(friendlyError(e, "Couldn't hide it, try again"));
    }
  }

  return (
    <aside className="momo-bubble-dock" aria-label="Momo's insight">
      <div className="momo-bubble-row">
        <MomoMark size={40} />
        <div className="momo-bubble">
          <div className="momo-bubble-head">
            <span>Momo</span>
            <button className="momo-insight-x" onClick={hide} aria-label="Hide Momo's insight">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="momo-insight-text">{insight.text}</div>
        </div>
      </div>
    </aside>
  );
}
