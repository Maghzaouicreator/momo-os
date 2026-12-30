// Finding the right person from a name, and what to embed for them.
//
// The matching stages, scores and ambiguity rule are translated from
// people-context (src/people_context/app/people/resolve.py), MIT License,
// Copyright (c) 2026 Jinyang Wang. See NOTICES.md.

import { check, db, type Row } from "../_shared/db.ts";

const MIN_SCORE = 0.35;
const AMBIGUOUS_GAP = 0.2;
const MIN_FUZZY_QUERY_LENGTH = 3;
const FUZZY_SCORES: Record<number, number> = { 1: 0.45, 2: 0.38 };
const HINT_BOOST = 0.15;

export interface Candidate {
  id: string;
  name: string;
  score: number;
  match: string; // exact | search | fuzzy, plus +company / +relationship when a hint matched
  circle: string;
  relationship: string | null;
  company: string | null;
  summary: string | null;
}

export interface Resolution {
  query: string;
  candidates: Candidate[];
  ambiguous: boolean;
  /** One clear match that they named (not a spelling guess): safe to act on. */
  match: Candidate | null;
}

/** Case, accents and spacing don't matter: "Zoé  Martin" = "zoe martin". */
export function normalizeName(value: string): string {
  return value.normalize("NFKC").toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "")
    .split(/\s+/).filter(Boolean).join(" ");
}

/** Edit distance up to max, or max + 1 when it's further than that. */
function boundedLevenshtein(left: string, right: string, max: number): number {
  if (Math.abs(left.length - right.length) > max) return max + 1;
  if (left === right) return 0;
  let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= right.length; j++) {
      const v = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
      current.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    previous = current;
  }
  const d = previous[right.length];
  return d <= max ? d : max + 1;
}

/** How well a name contains the query: 1 when every word starts a word of the name ("kar ben" in
 *  "Jonah Reyes"), 0.5 when it only appears inside it, 0 otherwise. */
function searchHit(query: string, name: string): number {
  const words = name.split(" ");
  if (query.split(" ").every((q) => words.some((w) => w.startsWith(q)))) return 1;
  return name.includes(query) ? 0.5 : 0;
}

function contains(hint: string | undefined, value: unknown): boolean {
  if (!hint || typeof value !== "string" || !value) return false;
  const h = normalizeName(hint);
  const v = normalizeName(value);
  return !!h && !!v && (v.includes(h) || h.includes(v));
}

/** Ranks everyone against a name, with optional company or relationship hints ("Jonah from Ledgerly"). */
export async function resolvePerson(
  query: string,
  hints: { company?: string; relationship?: string } = {},
  limit = 5,
): Promise<Resolution> {
  const people = check(
    await db.from("people").select("id, name, aliases, circle, relationship, company, role, summary"),
  ) as Row[];
  const q = normalizeName(query);
  const best = new Map<string, { person: Row; score: number; match: string }>();
  const offer = (person: Row, score: number, match: string) => {
    const seen = best.get(person.id as string);
    if (!seen || score > seen.score) best.set(person.id as string, { person, score, match });
  };
  const names = (p: Row) => [p.name as string, ...((p.aliases as string[]) ?? [])].map(normalizeName);

  let exact = false;
  let strongestSearch = 0;
  for (const p of people) {
    const all = names(p);
    if (all.includes(q)) {
      exact = true;
      offer(p, 1, "exact");
      continue;
    }
    const hit = Math.max(0, ...all.map((n) => searchHit(q, n)));
    if (hit > 0) {
      const score = 0.4 + 0.4 * hit;
      strongestSearch = Math.max(strongestSearch, score);
      offer(p, score, "search");
    }
  }
  // Spelling guesses only when nothing better turned up.
  if (!exact && q.length >= MIN_FUZZY_QUERY_LENGTH && strongestSearch < 0.5) {
    for (const p of people) {
      const distance = Math.min(3, ...names(p).map((n) => boundedLevenshtein(q, n, 2)));
      if (FUZZY_SCORES[distance]) offer(p, FUZZY_SCORES[distance], "fuzzy");
    }
  }

  const candidates: Candidate[] = [...best.values()].map(({ person: p, score, match }) => {
    const matched = [
      contains(hints.company, p.company) ? "company" : "",
      contains(hints.relationship, p.relationship) || contains(hints.relationship, p.role) ? "relationship" : "",
    ].filter(Boolean);
    const boosted = matched.length && score < 1 ? Math.min(0.99, score + HINT_BOOST * matched.length) : score;
    return {
      id: p.id as string,
      name: p.name as string,
      score: Math.round(boosted * 100) / 100,
      match: [match, ...matched].join("+"),
      circle: p.circle as string,
      relationship: (p.relationship as string) ?? null,
      company: (p.company as string) ?? null,
      summary: (p.summary as string) ?? null,
    };
  }).filter((c) => c.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);

  // Compared in hundredths: 1.0 - 0.8 is 0.19999… in floating point, which would call an exact name ambiguous.
  const ambiguous = candidates.length >= 2 &&
    Math.round((candidates[0].score - candidates[1].score) * 100) < Math.round(AMBIGUOUS_GAP * 100);
  const top = candidates[0];
  const match = top && !ambiguous && !top.match.startsWith("fuzzy") ? top : null;
  return { query, candidates, ambiguous, match };
}

/** The text a person is found by in search_memory. */
export function personText(p: Row): string {
  return [
    p.name,
    [p.relationship, p.role, p.company].filter(Boolean).join(", "),
    p.country ? `from ${p.country}` : "",
    p.met_at ? `met at ${p.met_at}` : "",
    p.why_relevant,
    p.summary,
    ((p.tags as string[]) ?? []).join(", "),
  ].filter(Boolean).join(" · ");
}
