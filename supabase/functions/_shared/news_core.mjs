// Daily AI news: the rules save_ai_news applies before anything is written.
// Plain JS so Node can test it (scripts/test-news.mjs) and the connector can use it.

export const NEWS_MAX = 5;
export const REPEAT_DAYS = 14;
const HEADLINE_MAX = 160;
const WHY_MAX = 400;
const SOURCE_MAX = 60;

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The first day of the repeat window: two weeks before the day being written. */
export const repeatSince = (day) => addDays(day, -REPEAT_DAYS);

/** One story, one key: the same link with tracking tags, "www." or a trailing slash is still a repeat. */
export function urlKey(url) {
  let u;
  try { u = new URL(String(url).trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !/^(utm_|ref$|ref_|source$|fbclid$|gclid$|mc_|cmpid$|smid$)/i.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${new URLSearchParams(params)}` : "";
  return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${query}`;
}

const oneLine = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** What was shown on the days before, flat, for the repeat check and for Claude to read. */
export function recentItems(rows, day) {
  const out = [];
  for (const r of rows ?? []) {
    if (r.day === day) continue; // the day being rewritten doesn't count against itself
    for (const i of Array.isArray(r.items) ? r.items : []) {
      out.push({ day: r.day, headline: i.headline, url: i.url, source: i.source });
    }
  }
  return out.sort((a, b) => String(b.day).localeCompare(String(a.day)));
}

/**
 * Checks one morning's list. Throws when the call itself is wrong (more than five, an item
 * missing a part, a quiet day sent with items). Otherwise returns what to save, in the order
 * given, and what was left out because they already saw it in the last two weeks.
 */
export function planNews(args, recent) {
  const quiet = args.quiet === true;
  const raw = args.items ?? [];
  if (!Array.isArray(raw)) throw new Error("items must be a list");
  if (quiet && raw.length > 0) throw new Error("A quiet day has no items: send quiet: true alone, or items alone");
  if (!quiet && raw.length === 0) throw new Error("Send 1 to 5 items, or quiet: true when nothing passed the filter");
  if (raw.length > NEWS_MAX) {
    throw new Error(`At most ${NEWS_MAX} items a day (got ${raw.length}): keep the most important ${NEWS_MAX} and send again`);
  }

  const seen = new Map((recent ?? []).map((r) => [urlKey(r.url), r.day]));
  const items = [];
  const skipped = [];
  raw.forEach((r, n) => {
    const item = { headline: oneLine(r?.headline), why: oneLine(r?.why), url: oneLine(r?.url), source: oneLine(r?.source) };
    for (const k of ["headline", "why", "url", "source"]) {
      if (!item[k]) throw new Error(`Item ${n + 1} is missing its ${k}`);
    }
    const key = urlKey(item.url);
    if (!key || !item.url.startsWith("https://")) throw new Error(`Item ${n + 1}: url must be an https link to the source`);
    if (item.headline.length > HEADLINE_MAX) throw new Error(`Item ${n + 1}: headline over ${HEADLINE_MAX} characters`);
    if (item.why.length > WHY_MAX) throw new Error(`Item ${n + 1}: why over ${WHY_MAX} characters (two short lines)`);
    if (item.source.length > SOURCE_MAX) throw new Error(`Item ${n + 1}: source is a name, not a sentence`);
    if (seen.has(key)) {
      const on = seen.get(key);
      skipped.push({ headline: item.headline, url: item.url, reason: on ? `already shown on ${on}` : "twice in this list" });
      return;
    }
    seen.set(key, null);
    items.push(item);
  });
  return { quiet, items, skipped };
}

/** The one line the change is logged under. */
export function newsSummary(day, items) {
  return items.length === 0
    ? `AI news for ${day}: nothing major`
    : `AI news for ${day}: ${items.length} ${items.length === 1 ? "item" : "items"}`;
}
