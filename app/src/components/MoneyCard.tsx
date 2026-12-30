// Money on Today. Compact every day: net worth, investments, cash on hand and one
// status line. On payday, until they open it, it unfolds into the review: flags
// and the nudges Claude wrote.

import type { MoneySnapshot } from "../lib/types";
import { debts, dollars, netWorthChange, shortDate, statusLine } from "../lib/money";
import { Icon } from "./ui";

export function MoneyCard({ money, onOpen }: { money: MoneySnapshot[]; onOpen: () => void }) {
  const latest = money[0];
  if (!latest) return null;
  const s = latest.summary;
  const change = netWorthChange(money);
  const status = statusLine(s);
  const payday = !latest.opened_at;

  const figures = (
    <>
      <div className="money-figure">
        <span className="money-big">{dollars(s.net_worth)}</span>
        {change && (
          <span className="small quiet">{dollars(change.amount, { sign: true })} since {shortDate(change.since)}</span>
        )}
      </div>
      <div className="money-stats">
        <div><div className="tiny quiet">Investments</div><div>{s.investments == null ? <span className="quiet">not added</span> : dollars(s.investments)}</div></div>
        <div><div className="tiny quiet">Cash on hand</div><div>{dollars(s.cash_on_hand)}</div></div>
        <div><div className="tiny quiet">Debts</div><div>{dollars(debts(s))}</div></div>
      </div>
    </>
  );

  if (!payday) {
    return (
      <button className="money-card" onClick={onOpen}>
        <div className="money-head">
          <span className="card-label" style={{ margin: 0 }}>Net worth</span>
          <span className="tiny quiet">as of {shortDate(s.as_of)}{s.partial ? " · partial" : ""}</span>
        </div>
        {figures}
        <div className="money-status">
          <span className={`money-dot${status.calm ? "" : " alert"}`} aria-hidden />
          <span className="small">{status.text}</span>
          <span className="chev">{Icon.chev}</span>
        </div>
      </button>
    );
  }

  const flags = s.flags.filter((f) => f.level !== "info").slice(0, 3);
  return (
    <div className="money-card payday">
      <div className="money-head">
        <span className="card-label" style={{ margin: 0 }}>Payday review</span>
        <span className="tiny quiet">as of {shortDate(s.as_of)}{s.partial ? " · partial" : ""}</span>
      </div>
      <div className="greet" style={{ marginTop: 6 }}>Here's where you <span className="serif">stand.</span></div>
      {figures}
      {flags.length > 0 && (
        <ul className="money-flags">
          {flags.map((f, i) => (
            <li key={i}>
              <span className={`money-dot ${f.level}`} aria-hidden />
              <span><span className="money-flag-title">{f.title}</span>{f.detail && <span className="quiet"> {f.detail}</span>}</span>
            </li>
          ))}
        </ul>
      )}
      {s.nudges.slice(0, 2).map((n, i) => <p key={i} className="money-nudge">{n}</p>)}
      <button className="btn primary block" style={{ marginTop: 16 }} onClick={onOpen}>Open finance</button>
    </div>
  );
}
