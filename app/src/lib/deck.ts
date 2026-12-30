// The weekly course deck. Pure functions, no I/O.
//
// Growth opens on a small deck of short technical courses (1 to 4 hours). They pick one
// for the week; it pins on top of Growth and shows as a circle on Today. Everything is
// read from what already exists:
// - a card is a learning resource Claude suggested (status "suggested") that is short
//   and tied to a skill;
// - the pick is that resource once they commit (status "active", start_date = the day);
// - "+12%" is not stored: it is what the course's hours add to the skill's progress;
// - the roles it helps are the target roles that ask for that skill;
// - after a week the pick asks whether it is still the right one. "resumed" on the
//   resource means they kept it one more week. After two weeks it steps aside quietly.

import { progressOf, type Evidence, type SkillRecipe } from "./progress.ts";

export const MIN_HOURS = 1;
export const MAX_HOURS = 4;
export const DECK_SIZE = 6;
export const WEEK_DAYS = 7;

export interface DeckResource {
  id: string;
  title: string;
  skill_id: string | null;
  why: string | null;
  est_hours: number | null;
  start_date: string | null;
  status: "suggested" | "committed" | "active" | "done" | "rejected";
  resumed: boolean;
  updated_at?: string | null;
}

export interface DeckSkill extends SkillRecipe { id: string; name: string; roadmap_id: string | null }
export interface DeckRole { id: string; company: string }
export interface DeckRequirement { role_id: string; roadmap_id: string; min_progress: number; weight: "must" | "plus" }

/** A deck course: short enough to finish in a week and tied to a skill. */
export function isShortCourse(r: Pick<DeckResource, "skill_id" | "est_hours">): boolean {
  return !!r.skill_id && r.est_hours != null && r.est_hours >= MIN_HOURS && r.est_hours <= MAX_HOURS;
}

/**
 * Claude writes a card's text in the resource's `why`: the first line is what they'll
 * learn, the rest is why this one. A single line is just the why.
 */
export function cardText(why: string | null): { learn: string | null; why: string | null } {
  const lines = (why ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const strip = (s: string) => s.replace(/^(you('|’)ll learn|learn|why)\s*:\s*/i, "");
  if (lines.length === 0) return { learn: null, why: null };
  if (lines.length === 1) return { learn: null, why: strip(lines[0]) };
  return { learn: strip(lines[0]), why: strip(lines.slice(1).join(" ")) };
}

/** What finishing a course of `hours` adds to a skill: percent before, after, and the gain. */
export function courseGain(skill: SkillRecipe, evidence: Evidence[], hours: number): { before: number; after: number; gain: number } {
  const before = progressOf(skill, evidence).percent;
  const extra: Evidence = {
    id: "deck", skill_id: "", kind: "course", occurred_on: "", title: "", hours, finished: true,
    scope: "personal", people_helped: null, outcome: null, url: null,
  };
  const after = progressOf(skill, [...evidence, extra]).percent;
  return { before, after, gain: after - before };
}

/** The same gain once part of the course is already logged (progress 0 to 100): only the hours left count. */
export const hoursLeft = (estHours: number, progress: number) =>
  Math.round(estHours * (1 - Math.min(100, Math.max(0, progress)) / 100) * 10) / 10;

export interface DeckCard<R extends DeckResource = DeckResource> {
  resource: R;
  skill: DeckSkill;
  hours: number;
  learn: string | null;
  why: string | null;
  before: number;
  after: number;
  gain: number;
  /** Target roles that ask for this skill, the ones they haven't reached first. */
  roles: string[];
  /** How much closer the course brings them to their target roles, all roles added up. */
  yield: number;
}

export interface DeckInput<R extends DeckResource = DeckResource> {
  resources: R[];
  skills: DeckSkill[];
  evidence: Evidence[];
  roles: DeckRole[];
  requirements: DeckRequirement[];
}

function cardOf<R extends DeckResource>(r: R, d: DeckInput<R>, hours = r.est_hours ?? 0): DeckCard<R> | null {
  const skill = d.skills.find((s) => s.id === r.skill_id);
  if (!skill || !isShortCourse(r)) return null;
  const g = courseGain(skill, d.evidence.filter((e) => e.skill_id === skill.id), hours);
  const reqs = skill.roadmap_id ? d.requirements.filter((q) => q.roadmap_id === skill.roadmap_id) : [];
  // Partial credit toward each requirement, musts counting double: the same rule as the role benchmark.
  const share = (have: number, q: DeckRequirement) => Math.min(1, have / q.min_progress) * (q.weight === "must" ? 2 : 1);
  const lift = reqs.reduce((s, q) => s + share(g.after, q) - share(g.before, q), 0);
  const nameOf = (id: string) => d.roles.find((x) => x.id === id)?.company;
  const unique = (ids: string[]) => [...new Set(ids)].map(nameOf).filter((n): n is string => !!n);
  const open = unique(reqs.filter((q) => g.before < q.min_progress).map((q) => q.role_id));
  const roles = open.length ? open : unique(reqs.map((q) => q.role_id));
  return { resource: r, skill, hours, ...cardText(r.why), ...g, roles, yield: Math.round(lift * 1000) / 1000 };
}

/**
 * The deck: suggested short courses, the ones that bring them closest to their target
 * roles first, then the biggest skill gain, then the shortest. Every card is a good pick.
 */
export function deckCards<R extends DeckResource>(d: DeckInput<R>): DeckCard<R>[] {
  return d.resources
    .filter((r) => r.status === "suggested")
    .flatMap((r) => cardOf(r, d) ?? [])
    .sort((a, b) => b.yield - a.yield || b.gain - a.gain || a.hours - b.hours || a.resource.title.localeCompare(b.resource.title))
    .slice(0, DECK_SIZE);
}

/**
 * The card for the pinned pick. Hours already logged from it (progress 0 to 100) are in
 * the skill's evidence, so only the hours left count toward the gain.
 */
export const pickCard = <R extends DeckResource>(r: R, d: DeckInput<R>, progress = 0) =>
  cardOf(r, d, hoursLeft(r.est_hours ?? 0, progress));

const days = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/**
 * Where a pick stands:
 * - "fresh": inside its first week;
 * - "ask": a week in and not finished, so their brief (and the pinned card) asks if it's still the right one;
 * - "kept": they said yes, it stays one more week;
 * - "over": two weeks in. It steps aside and the deck comes back.
 */
export type PickState = "fresh" | "ask" | "kept" | "over";

export function pickState(r: Pick<DeckResource, "start_date" | "resumed">, today: string): { state: PickState; day: number; daysLeft: number } {
  const day = r.start_date ? Math.max(0, days(r.start_date, today)) : 0;
  const state: PickState = day < WEEK_DAYS ? "fresh" : day >= 2 * WEEK_DAYS ? "over" : r.resumed ? "kept" : "ask";
  const end = state === "fresh" ? WEEK_DAYS : 2 * WEEK_DAYS;
  return { state, day, daysLeft: Math.max(0, end - day) };
}

const isPicked = (r: DeckResource) => (r.status === "active" || r.status === "committed") && isShortCourse(r);

/** This week's course: the short course they committed to most recently that hasn't stepped aside. */
export function currentPick<R extends DeckResource>(resources: R[], today: string): R | null {
  return resources
    .filter((r) => isPicked(r) && pickState(r, today).state !== "over")
    .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""))[0] ?? null;
}

/** Picks whose two weeks are up: tidied away (let go) the next time they pick, hidden meanwhile. */
export function lapsedPicks<R extends DeckResource>(resources: R[], today: string): R[] {
  return resources.filter((r) => isPicked(r) && pickState(r, today).state === "over");
}

/** A short course finished in the last week, so the deck can say so. */
export function justFinished<R extends DeckResource>(resources: R[], today: string): R | null {
  return resources
    .filter((r) => r.status === "done" && isShortCourse(r) && !!r.updated_at && days(r.updated_at.slice(0, 10), today) < WEEK_DAYS)
    .sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))[0] ?? null;
}

/** Sessions a week for a course: about an hour each, one to four. */
export const sessionsFor = (hours: number) => Math.max(1, Math.min(4, Math.ceil(hours)));

/**
 * Whether a learning commitment's circle belongs on Today. A course that stepped aside,
 * was finished or was let go keeps no circle, even before its commitment is paused.
 */
export function circleBelongs(c: { resource_id: string | null }, resources: DeckResource[], today: string): boolean {
  const r = c.resource_id ? resources.find((x) => x.id === c.resource_id) : undefined;
  if (!r || !isShortCourse(r)) return true;
  if (r.status === "done" || r.status === "rejected") return false;
  return pickState(r, today).state !== "over";
}
