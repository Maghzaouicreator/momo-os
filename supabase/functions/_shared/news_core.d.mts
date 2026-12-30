// Types for news_core.mjs, so the Deno functions type-check against it.
type Row = Record<string, unknown>;
export interface NewsItem { headline: string; why: string; url: string; source: string }
export interface NewsSkipped { headline: string; url: string; reason: string }
export const NEWS_MAX: number;
export const REPEAT_DAYS: number;
export function repeatSince(day: string): string;
export function urlKey(url: unknown): string | null;
export function recentItems(rows: Row[] | null, day: string): { day: string; headline: string; url: string; source: string }[];
export function planNews(args: Row, recent: { url: string; day: string }[]): { quiet: boolean; items: NewsItem[]; skipped: NewsSkipped[] };
export function newsSummary(day: string, items: NewsItem[]): string;
