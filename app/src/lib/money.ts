// Money formatting and the one-line read of a payday summary.

import type { MoneyBucket, MoneySnapshot, MoneySummary } from "./types";

export const CATEGORY_NAMES: Record<string, string> = {
  groceries: "Groceries",
  eating_out: "Eating out",
  transport: "Transport",
  bills: "Bills & subscriptions",
  shopping: "Shopping",
  health: "Health & personal",
  fun: "Fun & social",
  trips: "Trips",
  gifts: "Gifts",
  other: "Other",
};

/** $4,996 · −$239 · $12.50 only when cents matter (under $100). */
export function dollars(n: number | null | undefined, { sign = false } = {}): string {
  if (n == null) return "—";
  const abs = Math.abs(n);
  const body = abs.toLocaleString("en-CA", { maximumFractionDigits: abs < 100 && abs % 1 ? 2 : 0, minimumFractionDigits: abs < 100 && abs % 1 ? 2 : 0 });
  const s = n < 0 ? "−" : sign && n > 0 ? "+" : "";
  return `${s}$${body}`;
}

const at = (d: string) => new Date(`${d}T12:00:00Z`);
/** "Sep 30" */
export const shortDate = (d: string) => at(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
/** "May 2028" */
export const monthYear = (d: string) => at(d).toLocaleDateString("en-CA", { month: "short", year: "numeric", timeZone: "UTC" });

export const debts = (s: MoneySummary) => (s.debts.card ?? 0) + s.debts.student_loan;

/** Non-negotiables that missed their last payday. */
export const missedNonNegotiables = (s: MoneySummary): MoneyBucket[] =>
  s.buckets.filter((b) => b.kind === "non_negotiable" && (b.last?.status === "skipped" || b.last?.status === "short"));

/** "All non-negotiables funded · 1 flag" */
export function statusLine(s: MoneySummary): { text: string; calm: boolean } {
  const missed = missedNonNegotiables(s);
  const others = s.flags.filter((f) => f.level !== "info" && !missed.some((b) => b.id === f.bucket)).length;
  const head = missed.length === 0
    ? "All non-negotiables funded"
    : missed.length === 1
    ? s.flags.find((f) => f.bucket === missed[0].id)?.title ?? `${missed[0].name} missed a payday`
    : `${missed.length} non-negotiables missed a payday`;
  const tail = others ? ` · ${others} more ${others === 1 ? "flag" : "flags"}` : "";
  return { text: head + tail, calm: missed.length === 0 && others === 0 };
}

/** Change in net worth since the previous summary. */
export function netWorthChange(money: MoneySnapshot[]): { amount: number; since: string } | null {
  const [now, before] = money;
  if (!now || !before) return null;
  return { amount: now.summary.net_worth - before.summary.net_worth, since: before.as_of };
}
