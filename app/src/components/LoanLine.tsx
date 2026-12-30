// the student loan as a goal card, the same as the others, except the bar is orange
// and shrinks toward zero as the debt is paid down (a saving goal's indigo bar grows).

import type { MoneySnapshot } from "../lib/types";
import { dollars, monthYear } from "../lib/money";

export function LoanLine({ money }: { money: MoneySnapshot[] }) {
  const s = money[0].summary;
  if (!s.loan) return null;
  // The full amount: the highest balance on record across payday reviews.
  const start = Math.max(s.loan.balance, ...money.filter((m) => m.summary.loan).map((m) => m.summary.loan.balance));
  const left = start > 0 ? s.loan.balance / start : 0;
  return (
    <div className="card">
      <div className="card-title">
        <span>Student loan</span>
        <span className="small quiet">{Math.round(left * 100)}% left</span>
      </div>
      <div className="money-goal-figure">
        <span>{dollars(s.loan.balance)}</span><span className="quiet"> left of {dollars(start)}</span>
      </div>
      <div className="progress debt"><div style={{ width: `${left * 100}%` }} /></div>
      <div className="small" style={{ marginTop: 8, color: "var(--quiet)" }}>
        {s.loan.payoff ? `Paid off around ${monthYear(s.loan.payoff)}: ` : ""}{dollars(s.loan.payment)} a payday at {(s.loan.rate * 100).toFixed(2)}%.
      </div>
    </div>
  );
}
