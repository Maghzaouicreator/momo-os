// Types for inbox_core.mjs, so the Deno functions type-check against it.
export type InboxRow = Record<string, unknown>;
export interface OpenQuestion {
  id: unknown;
  note: unknown;
  question: string;
  created_at: unknown;
}
export function splitInbox<T extends InboxRow>(rows: T[] | null | undefined): { to_sort: T[]; open_questions: OpenQuestion[] };
export function cleanQuestion(raw: unknown): string;
export function noteLabel(text: unknown): string;
export function captureReply(count: number | null | undefined): { message: string; waiting: number; footer: string };
