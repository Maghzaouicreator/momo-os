// Daily AI news. Pure functions, no I/O.
//
// A cloud routine writes one `ai_news` row each morning (around 6:30 their time): the day's
// short list, most important first, at most five. Today shows it as one quiet row:
// - a row for today with items → "AI news · 4", and a tap opens the list;
// - a row for today with no items → the run looked and found nothing: "Nothing major today";
// - no row for today → the run didn't happen (or hasn't yet): Today shows nothing at all.
// Yesterday's list is never shown as today's.

export const NEWS_MAX = 5;

export interface NewsItem {
  headline: string;
  why: string;
  url: string;
  source: string;
}

/** A day as the routine saved it. `items` is whatever is in the column, so it is checked here. */
export interface NewsRow {
  day: string;
  items: unknown;
}

export type NewsToday = { kind: "items"; items: NewsItem[] } | { kind: "quiet" } | null;

/** The date in their timezone (YYYY-MM-DD): at 11 pm in New York it is still today's news. */
export function newsDay(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
}

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** "www.theverge.com" → "theverge.com": the fallback when an item has no source name. */
export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** The items worth showing, in the order saved: a headline and an https link are the minimum. Never more than five. */
export function cleanItems(raw: unknown): NewsItem[] {
  if (!Array.isArray(raw)) return [];
  const out: NewsItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { headline, why, url, source } = r as Record<string, unknown>;
    const item = { headline: text(headline), why: text(why), url: text(url), source: text(source) };
    if (!item.headline || !item.url.startsWith("https://") || !hostOf(item.url)) continue;
    out.push({ ...item, source: item.source || hostOf(item.url) });
    if (out.length === NEWS_MAX) break;
  }
  return out;
}

/** What Today shows, from the rows loaded and today's date in their timezone. */
export function newsFor(rows: (NewsRow | null | undefined)[], today: string): NewsToday {
  const row = rows.find((r) => r?.day === today);
  if (!row) return null;
  const saved = Array.isArray(row.items) ? row.items : null;
  if (!saved) return null; // not a list: nothing we can stand behind
  if (saved.length === 0) return { kind: "quiet" }; // the run wrote "nothing major"
  const items = cleanItems(saved);
  // Items were saved but none can be shown: say nothing, rather than claim a quiet day.
  return items.length ? { kind: "items", items } : null;
}

/** The row's words: "AI news · 4", or "Nothing major today". */
export function newsLabel(news: NewsToday): string | null {
  if (!news) return null;
  return news.kind === "quiet" ? "Nothing major today" : `AI news · ${news.items.length}`;
}
