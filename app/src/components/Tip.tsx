import { useState } from "react";
import { tipSeen } from "../lib/data";
import type { Area, Profile } from "../lib/types";

/** Each screen introduces itself once, the first time it's opened. */
const TIPS: Record<Area | "today", { title: string; line: string }> = {
  today: { title: "This is Today", line: "Only what needs you now. In the evening it turns into your check-in." },
  calendar: { title: "Your week, with leave-by times", line: "Add a place to an event and Momo works out when to leave. Say “keep it private” and it shows as a neutral label." },
  commitments: { title: "Promises, not streaks", line: "A missed day is a reason, never a scolding. Tap one to see its rhythm." },
  growth: { title: "Your skill map", line: "Progress comes only from what you did: courses, practice and projects. Nothing is self-rated." },
  people: { title: "The people you care about", line: "What you last talked about, what to ask next, birthdays and gift ideas. Momo drafts; you send." },
  money: { title: "One look per payday", line: "Summaries only. Transactions are counted on your computer and never stored here." },
};

export function Tip({ screen, profile, onSeen }: { screen: keyof typeof TIPS; profile: Profile; onSeen: () => void }) {
  const [gone, setGone] = useState(false);
  if (gone || profile.tips_seen.includes(screen)) return null;
  const { title, line } = TIPS[screen];
  return (
    <aside className="tip" aria-label={title}>
      <div>
        <div className="tip-title">{title}</div>
        <div className="tip-line">{line}</div>
      </div>
      <button className="btn" onClick={() => { setGone(true); tipSeen(screen).then(onSeen).catch(() => {}); }}>Got it</button>
    </aside>
  );
}
