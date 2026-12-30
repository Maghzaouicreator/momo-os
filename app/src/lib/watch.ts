// Suggested watching and reading. Pure functions, no I/O.
//
// Below the week's course, Growth shows a small row of advanced AI talks, articles and
// papers Claude found. Nothing to commit to: they open one, or clear it with "Seen" or
// "Not for me". Everything is read from what already exists, with no new column:
// - an item is a learning resource Claude suggested (status "suggested") whose
//   `est_hours` is under an hour (minutes / 60). That is the marker: a deck course is 1
//   to 4 hours and a longer suggestion is longer still, so the three never mix;
// - `start_date` holds the day it was published, since nothing here is ever started.
//   Older than 90 days and it falls out of the row by itself;
// - `provider` is who made it (Anthropic, AI Engineer, a channel, arXiv);
// - `why` is one line on why it's worth their time, and an optional second line
//   "Image: https://…" with the article's preview image. A YouTube link needs none: the
//   thumbnail comes from the video id;
// - "Seen" is status "done" and "Not for me" is status "rejected", which Claude reads
//   back at the next check-in to steer what it suggests.

export const ROW_SIZE = 6;
export const FRESH_DAYS = 90;

export interface WatchResource {
  id: string;
  title: string;
  source: string;
  url: string | null;
  why: string | null;
  est_hours: number | null;
  start_date: string | null;
  status: "suggested" | "committed" | "active" | "done" | "rejected";
  provider: string | null;
  created_at?: string | null;
}

/** Something to watch or read in one sitting: under an hour. Courses and long picks are not. */
export function isWatchItem(r: Pick<WatchResource, "est_hours">): boolean {
  return r.est_hours != null && r.est_hours > 0 && r.est_hours < 1;
}

/** Minutes to watch or read, from the hours Claude saved. At least one. */
export const minutesOf = (estHours: number) => Math.max(1, Math.round(estHours * 60));

const days = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** The day it was published; if Claude left it out, the day it was added. */
export function publishedOn(r: Pick<WatchResource, "start_date" | "created_at">): string | null {
  return r.start_date ?? r.created_at?.slice(0, 10) ?? null;
}

/** Published in the last 90 days. With no date at all there is nothing to judge by, so it stays. */
export function isFresh(r: Pick<WatchResource, "start_date" | "created_at">, today: string): boolean {
  const on = publishedOn(r);
  return !on || days(on, today) <= FRESH_DAYS;
}

/** The video id of a YouTube link (watch, youtu.be, shorts, live, embed), or null. */
export function youtubeId(url: string | null): string | null {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  const ok = (id: string | null | undefined) => (id && /^[\w-]{6,20}$/.test(id) ? id : null);
  if (host === "youtu.be") return ok(u.pathname.split("/")[1]);
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
  if (u.pathname === "/watch") return ok(u.searchParams.get("v"));
  const m = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/]+)/);
  return ok(m?.[1]);
}

/**
 * Claude writes the card's text in `why`: one line on why it's worth their time, and an
 * optional line "Image: https://…" for the preview. Only https images are kept.
 */
export function watchText(why: string | null): { why: string | null; image: string | null } {
  const lines = (why ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const isImage = (l: string) => /^(image|preview)\s*:/i.test(l);
  const found = lines.find(isImage)?.replace(/^(image|preview)\s*:\s*/i, "") ?? "";
  const text = lines.filter((l) => !isImage(l)).join(" ").replace(/^why\s*:\s*/i, "");
  return { why: text || null, image: /^https:\/\/\S+$/.test(found) ? found : null };
}

export type WatchKind = "Talk" | "Paper" | "Article";

/** What it is, read from where it lives: a video is a talk, arXiv and friends are papers. */
export function kindOf(r: Pick<WatchResource, "url" | "source">): WatchKind {
  if (youtubeId(r.url) || r.source === "youtube") return "Talk";
  if (/arxiv\.org|openreview\.net|aclanthology\.org|\.pdf($|[?#])/i.test(r.url ?? "")) return "Paper";
  return "Article";
}

/** Who made it: the provider Claude saved, else the site's name. */
export function sourceOf(r: Pick<WatchResource, "provider" | "url">): string {
  if (r.provider?.trim()) return r.provider.trim();
  try { return new URL(r.url ?? "").hostname.replace(/^www\./, ""); } catch { return "The web"; }
}

export interface WatchCard<R extends WatchResource = WatchResource> {
  resource: R;
  kind: WatchKind;
  source: string;
  minutes: number;
  /** "watch" for a talk, "read" for the rest: "24 min watch". */
  verb: "watch" | "read";
  why: string | null;
  /** The preview picture, or null: the card then shows a soft tile with the source's initial. */
  image: string | null;
  published: string | null;
}

function cardOf<R extends WatchResource>(r: R): WatchCard<R> {
  const text = watchText(r.why);
  const video = youtubeId(r.url);
  const kind = kindOf(r);
  return {
    resource: r, kind, source: sourceOf(r), minutes: minutesOf(r.est_hours ?? 0), verb: kind === "Talk" ? "watch" : "read",
    why: text.why,
    // The picture Claude saved wins; a video falls back to its own thumbnail.
    image: text.image ?? (video ? `https://i.ytimg.com/vi/${video}/hqdefault.jpg` : null),
    published: publishedOn(r),
  };
}

/**
 * The row: what Claude suggested that they haven't cleared, published in the last 90 days,
 * newest first, at most six. Two in a row from the same source are spread apart when
 * something else is waiting, so the row never reads as one channel's feed.
 */
export function watchRow<R extends WatchResource>(resources: R[], today: string): WatchCard<R>[] {
  const cards = resources
    .filter((r) => r.status === "suggested" && isWatchItem(r) && !!r.url && isFresh(r, today))
    .map(cardOf)
    .sort((a, b) => (b.published ?? "").localeCompare(a.published ?? "") || a.resource.title.localeCompare(b.resource.title))
    .slice(0, ROW_SIZE);
  const out: WatchCard<R>[] = [];
  const rest = [...cards];
  while (rest.length) {
    const last = out.at(-1)?.source;
    const i = rest.findIndex((c) => c.source !== last);
    out.push(...rest.splice(i < 0 ? 0 : i, 1));
  }
  return out;
}

/** The day Claude last added something to the row, or null when it can't tell. */
export function refreshedOn(cards: WatchCard[]): string | null {
  const added = cards.map((c) => c.resource.created_at?.slice(0, 10)).filter((d): d is string => !!d).sort();
  return added.at(-1) ?? null;
}

/** "3 days ago", "2 weeks ago", "last month": how recent it is, in plain words. */
export function agoLabel(published: string | null, today: string): string | null {
  if (!published) return null;
  const d = days(published, today);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 14) return `${d} days ago`;
  if (d < 56) return `${Math.round(d / 7)} weeks ago`;
  return `${Math.round(d / 30)} months ago`;
}
