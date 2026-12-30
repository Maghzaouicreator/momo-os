// Skill progress, computed from evidence. Nothing is self-rated: each skill has a
// recipe (how it is learned) and progress is the weighted share of "enough" they have done.

export type EvidenceKind = "course" | "practice" | "project";
export type Recipe = "learning" | "practice" | "delivery" | "mixed";
export type Part = "course" | "practice" | "project" | "outcome";

export interface Evidence {
  id: string;
  skill_id: string;
  kind: EvidenceKind;
  occurred_on: string;
  title: string;
  hours: number;
  finished: boolean;
  scope: "personal" | "client";
  people_helped: number | null;
  outcome: string | null;
  url: string | null;
}

export type Parts = Record<Part, number>;

export const PRESETS: Record<Recipe, Parts> = {
  learning: { course: 0.5, practice: 0.2, project: 0.2, outcome: 0.1 },
  practice: { course: 0.1, practice: 0.5, project: 0.25, outcome: 0.15 },
  delivery: { course: 0.1, practice: 0.2, project: 0.3, outcome: 0.4 },
  mixed: { course: 0.25, practice: 0.25, project: 0.25, outcome: 0.25 },
};

export const DEFAULT_TARGETS: Parts = { course: 20, practice: 60, project: 2, outcome: 2 };

export const RECIPE_NAMES: Record<Recipe, string> = {
  learning: "Learned mostly by courses",
  practice: "Learned mostly by doing",
  delivery: "Proven mostly by real use",
  mixed: "A bit of everything",
};

export interface SkillRecipe { recipe: Recipe; weights: Partial<Parts> | null; targets: Partial<Parts> | null }

export interface Progress {
  /** 0 to 100 */
  percent: number;
  /** What they have, in the units of each target. */
  done: Parts;
  targets: Parts;
  weights: Parts;
  /** One line of what backs the number; empty when nothing is logged. */
  summary: string;
  last: string | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function progressOf(skill: SkillRecipe, evidence: Evidence[]): Progress {
  const weights = { ...PRESETS[skill.recipe], ...(skill.weights ?? {}) };
  const targets = { ...DEFAULT_TARGETS, ...(skill.targets ?? {}) };
  const done: Parts = { course: 0, practice: 0, project: 0, outcome: 0 };
  for (const e of evidence) {
    if (e.kind === "course") done.course += e.hours;
    else if (e.kind === "practice") done.practice += e.hours;
    else {
      done.project += 1;
      // A project counts as an outcome once it says what changed or for whom.
      if (e.outcome || (e.people_helped ?? 0) > 0) done.outcome += 1;
    }
  }
  done.course = round1(done.course);
  done.practice = round1(done.practice);
  const total = (Object.keys(weights) as Part[]).reduce((s, k) => s + weights[k], 0) || 1;
  const raw = (Object.keys(weights) as Part[]).reduce((s, k) => s + weights[k] * Math.min(1, done[k] / targets[k]), 0);
  const bits = [
    done.course && `${done.course} h of courses`,
    done.practice && `${done.practice} h of practice`,
    done.project && `${done.project} project${done.project === 1 ? "" : "s"}`,
    done.outcome && `${done.outcome} with a result`,
  ].filter(Boolean);
  const last = evidence.map((e) => e.occurred_on).sort().at(-1) ?? null;
  return { percent: Math.round((raw / total) * 100), done, targets, weights, summary: bits.join(", "), last };
}

/** An area's progress: the plain average of its skills, so every skill weighs the same. */
export function areaProgress(percents: number[]): number {
  return percents.length ? Math.round(percents.reduce((s, p) => s + p, 0) / percents.length) : 0;
}

/** Monday of the week a date falls in (YYYY-MM-DD). */
const weekStart = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

/**
 * The weekly minimum: how many weeks in a row (counting back from this one) have at
 * least one session. This week doesn't break the run while it is still open.
 */
export function weeklyRun(dates: string[], today: string): { weeks: number; thisWeek: boolean } {
  const weeks = new Set(dates.map(weekStart));
  const current = weekStart(today);
  const thisWeek = weeks.has(current);
  let cursor = new Date(`${current}T12:00:00Z`);
  if (!thisWeek) cursor.setUTCDate(cursor.getUTCDate() - 7);
  let n = 0;
  while (weeks.has(cursor.toISOString().slice(0, 10))) {
    n++;
    cursor = new Date(cursor.getTime() - 7 * 86_400_000);
  }
  return { weeks: n, thisWeek };
}
