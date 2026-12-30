// Daily AI news. A cloud routine runs every morning, searches the web and writes
// the day's short list here; Today shows one quiet row. Two tools, kept in this file so
// they stand apart from the rest: recent_ai_news (read) and save_ai_news (write).
// tools.ts adds them with `...newsTools`.

import { check, db, insertRow, type Row, updateRow } from "../_shared/db.ts";
import { localDate } from "../_shared/time.ts";
// @ts-types="../_shared/news_core.d.mts"
import { NEWS_MAX, newsSummary, planNews, recentItems, REPEAT_DAYS, repeatSince } from "../_shared/news_core.mjs";

type Args = Record<string, unknown>;

const isoDate = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "YYYY-MM-DD. Defaults to today in their timezone." };

async function profile(): Promise<Row> {
  return check(await db.from("profile").select("timezone, preferences").eq("id", 1).single()) as Row;
}

async function daysSince(since: string): Promise<Row[]> {
  return check(await db.from("ai_news").select("id, day, items").gte("day", since).order("day", { ascending: false })) as Row[];
}

export const newsTools = [
  {
    name: "recent_ai_news",
    description:
      "Read before writing the day's AI news: today's date in their timezone, their own filter if they changed it " +
      "(news_filter, from profile preferences; null means use the default in the routine prompt), and every " +
      `headline and link shown in the last ${REPEAT_DAYS} days, so nothing is repeated.`,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    handler: async (_args: Args) => {
      const p = await profile();
      const today = localDate(p.timezone as string);
      const rows = await daysSince(repeatSince(today));
      return {
        today,
        news_filter: (p.preferences as Row | null)?.news_filter ?? null,
        already_written_today: rows.some((r) => r.day === today),
        recent: recentItems(rows, ""),
      };
    },
  },

  {
    name: "save_ai_news",
    description:
      `Write the day's AI news for Today: 1 to ${NEWS_MAX} items, most important first, each with a headline, two ` +
      "short lines on why it matters to them, the source's name and an https link to it. On a day when nothing passes " +
      "the filter, send quiet: true and no items (Today then says \"Nothing major today\"). Replaces what was saved " +
      `for that day. More than ${NEWS_MAX} items is refused. An item whose link was already shown in the last ` +
      `${REPEAT_DAYS} days is left out and listed under skipped; if every item was a repeat, nothing is written.`,
    inputSchema: {
      type: "object",
      properties: {
        day: isoDate,
        items: {
          type: "array",
          maxItems: NEWS_MAX,
          items: {
            type: "object",
            properties: {
              headline: { type: "string", description: "What happened, in plain words" },
              why: { type: "string", description: "Two short lines on why it matters to them" },
              url: { type: "string", description: "https link to the source page you opened" },
              source: { type: "string", description: "The source's name, e.g. \"Anthropic\", \"Reuters\"" },
            },
            required: ["headline", "why", "url", "source"],
            additionalProperties: false,
          },
        },
        quiet: { type: "boolean", description: "true when nothing major happened; send no items with it" },
      },
      additionalProperties: false,
    },
    handler: async (args: Args) => {
      const day = (args.day as string | undefined) ?? localDate((await profile()).timezone as string);
      const rows = await daysSince(repeatSince(day));
      const { quiet, items, skipped } = planNews(args, recentItems(rows, day));
      if (!quiet && items.length === 0) {
        return {
          saved: 0, skipped,
          note: "Nothing written: every item was already shown. Send other items, or quiet: true if nothing else passes.",
        };
      }
      const summary = newsSummary(day, items);
      const existing = rows.find((r) => r.day === day);
      const result = existing
        ? await updateRow("ai_news", existing.id as string, { items, updated_at: new Date().toISOString() }, summary)
        : await insertRow("ai_news", { day, items }, summary);
      return { saved: items.length, skipped, day, event_id: result.event_id, summary };
    },
  },
];
