// Finance: the latest payday summary in full. Net worth and its trend, what
// needs a look, every bucket against the split, goals with finish dates, the
// student loan and spending by category. Read-only: the numbers come from the
// payday review on their computer, and the transactions never leave it.

import { useEffect } from "react";
import { openMoneySnapshot, type TodayData } from "../lib/data";
import type { MoneyGoal, MoneySnapshot } from "../lib/types";
import {
  CATEGORY_NAMES, debts, dollars, monthYear, netWorthChange, shortDate,
} from "../lib/money";
import { Icon } from "../components/ui";
import { BucketTable, NetWorthChart, NumberTicker, WorthKnowing } from "../components/MoneyViz";
import { LoanLine } from "../components/LoanLine";

export function Money(
  { data, reload, wide, onBack }: { data: TodayData; reload: () => void; wide: boolean; onBack?: () => void },
) {
  const latest = data.money[0];

  // Seeing the review folds the payday card on Today.
  useEffect(() => {
    if (latest && !latest.opened_at) openMoneySnapshot(latest.id).then(reload).catch(() => {});
  }, [latest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = onBack && (
    <button className="btn text" style={{ paddingLeft: 0 }} onClick={onBack}>{Icon.back}Today</button>
  );

  if (!latest) {
    return (
      <>
        {back}
        <div className="card empty">
          No payday review yet. Drop your bank exports in <code>finance/inbox</code> and tell Claude "payday review".
        </div>
      </>
    );
  }

  const s = latest.summary;
  const toSort = s.flags.find((f) => f.level === "info");

  const left = (
    <>
      <Hero money={data.money} />

      <WorthKnowing flags={s.flags} nudges={s.nudges} />

      <div className="section-label section-count">
        <span>By bucket</span>
        <span>this payday</span>
      </div>
      <BucketTable buckets={s.buckets} />
    </>
  );

  const right = (
    <>
      <div className="section-label" style={wide ? { marginTop: 0 } : undefined}>Goals</div>
      <div className="stack">
        <LoanLine money={data.money} />
        {s.goals.map((g) => <GoalCard key={g.id} g={g} />)}
      </div>

      <div className="section-label">Spending this month</div>
      {s.categories.length === 0
        ? <div className="card empty">Your bank exports fill this in.</div>
        : (
          <div className="item-list">
            {s.categories.map((c) => (
              <div key={c.id} className="money-row">
                <span className="row-title" style={{ flex: 1 }}>{CATEGORY_NAMES[c.id] ?? c.id}</span>
                {c.change_pct != null && (
                  <span className="tiny quiet">{c.change_pct > 0 ? "+" : ""}{c.change_pct}% vs avg</span>
                )}
                <span className="money-amount">{dollars(c.amount)}</span>
              </div>
            ))}
          </div>
        )}

      <div className="money-foot tiny quiet">
        {toSort && <p>{toSort.title} at your next review: {toSort.detail}.</p>}
        {s.missing.length > 0 && <p>Not counted yet: {s.missing.join(" · ")}.</p>}
        <p>Next review on payday, {shortDate(s.next_payday)}. Summaries only: transactions are counted, never stored.</p>
      </div>
    </>
  );

  if (!wide) return <>{back}{left}{right}</>;
  return (
    <div className="today-grid money-grid">
      <div style={{ minWidth: 0 }}>{left}</div>
      <div style={{ minWidth: 0 }}>{right}</div>
    </div>
  );
}

function Hero({ money }: { money: MoneySnapshot[] }) {
  const s = money[0].summary;
  const change = netWorthChange(money);
  return (
    <div className="money-hero">
      <div className="money-head">
        <span className="card-label" style={{ margin: 0 }}>Net worth</span>
        <span className="tiny quiet">as of {shortDate(s.as_of)}</span>
      </div>
      <div className="money-figure">
        <NumberTicker className="money-big hero" text={dollars(s.net_worth)} />
        {change && <span className="small quiet">{dollars(change.amount, { sign: true })} since {shortDate(change.since)}</span>}
      </div>
      {s.partial && <div className="tiny quiet">Partial: some balances aren't in yet.</div>}
      <NetWorthChart money={money} />
      <div className="money-stats">
        <div><div className="tiny quiet">Cash on hand</div><div className="money-stat">{dollars(s.cash_on_hand)}</div></div>
        <div><div className="tiny quiet">Investments</div><div className="money-stat">{s.investments == null ? <span className="quiet">not added</span> : dollars(s.investments)}</div></div>
        <div><div className="tiny quiet">Debts</div><div className="money-stat">{dollars(debts(s))}</div></div>
      </div>
    </div>
  );
}

function GoalCard({ g }: { g: MoneyGoal }) {
  let line: string;
  if (g.saved >= g.target) line = "Reached.";
  else if (g.deadline) {
    line = g.status === "not_realistic"
      ? `${dollars(g.shortfall)} short at the plan by ${shortDate(g.deadline)}. It needs ${dollars(g.needed_per_payday)} a payday.`
      : `On track for ${shortDate(g.deadline)}: ${dollars(g.needed_per_payday)} a payday.`;
  } else if (g.status === "not_moving") line = "Not growing right now.";
  else {
    const plan = g.eta_at_plan ? monthYear(g.eta_at_plan) : null;
    const pace = g.eta_at_pace ? monthYear(g.eta_at_pace) : null;
    line = plan ? `Around ${pace && pace !== plan ? `${pace} at your pace (${plan} at the plan)` : plan}.` : "";
  }
  return (
    <div className="card">
      <div className="card-title">
        <span>{g.name}</span>
        <span className="small quiet">{Math.round(g.progress * 100)}%</span>
      </div>
      {g.note && <div className="card-line">{g.note}</div>}
      <div className="money-goal-figure">
        <span>{dollars(g.saved)}</span><span className="quiet"> of {dollars(g.target)}</span>
      </div>
      <div className="progress"><div style={{ width: `${g.progress * 100}%` }} /></div>
      <div className="small" style={{ marginTop: 8, color: g.status === "on_track" ? "var(--quiet)" : "var(--text)" }}>{line}</div>
    </div>
  );
}
