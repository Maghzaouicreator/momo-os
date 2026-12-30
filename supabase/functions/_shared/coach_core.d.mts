// Types for coach_core.mjs, so the Deno functions type-check against it.
type Row = Record<string, unknown>;
export function coachWindow(today: string): { since: string; calendar_from: string; calendar_to: string };
export function commitmentPatterns(commitments: Row[] | null, occurrences: Row[] | null): Row[];
export function insightHistory(rows: Row[] | null): Row[];
export function insightDate(today: string, given?: string): string;
export function cleanInsight(raw: unknown): string;
export function appUse(use: { visits: Row[] | null; taps: Row[] | null; suggestions: Row[] | null }, timezone: string): Row;
export function cleanLearning(noticed: unknown, change: unknown): { noticed: string; change: string };
