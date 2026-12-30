import { useEffect, useState } from "react";
import { pushState, type PushState } from "../lib/push";

/** First run, folded into Today: shown until the app is installed and
 *  notifications are on, because without them the brief never arrives. */
export function SetupCard({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    pushState().then(setState);
  }, []);
  if (!state || state === "on" || state === "unsupported") return null;

  const copy = state === "needs-install"
    ? { title: "Add Momo OS to your Home Screen", line: "In Safari: Share → Add to Home Screen. Then open it from there." }
    : state === "denied"
    ? {
      title: "Notifications are blocked",
      line: "Your morning brief can't reach you. Allow notifications for Momo OS in your phone's Settings.",
    }
    : { title: "Turn on notifications", line: "So your morning brief and check-in reminder reach you." };

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="card-title"><span>{copy.title}</span></div>
      <div className="card-line">{copy.line}</div>
      {state === "off" && (
        <div className="card-actions">
          <button className="btn primary" onClick={onOpenSettings}>Set up notifications</button>
        </div>
      )}
    </div>
  );
}
