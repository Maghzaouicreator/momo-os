// How far they are from a target role: each requirement maps to a skill and a minimum
// progress. Years of experience and degrees are not modelled, only skills.

export interface Requirement {
  id: string;
  role_id: string;
  label: string;
  roadmap_id: string;
  min_progress: number;
  weight: "must" | "plus";
}

export interface Role { id: string; company: string; title: string; source: string; checked_on: string; note: string | null }

export interface Gap { label: string; roadmap_id: string; have: number; need: number; weight: "must" | "plus" }

export interface Benchmark {
  role: Role;
  /** 0 to 100: how close, with partial credit for requirements they are partway to. */
  closeness: number;
  /** Requirements fully met, out of all. */
  met: number;
  total: number;
  /** They are applicant-ready at 80% of requirements met. */
  ready: boolean;
  gaps: Gap[];
}

const READY_AT = 0.8;

/** Musts count double. */
const w = (r: Requirement) => (r.weight === "must" ? 2 : 1);

export function benchmark(role: Role, reqs: Requirement[], percentByTopic: Map<string, number>): Benchmark {
  const mine = reqs.filter((r) => r.role_id === role.id);
  let score = 0, max = 0, met = 0;
  const gaps: Gap[] = [];
  for (const r of mine) {
    const have = percentByTopic.get(r.roadmap_id) ?? 0;
    const frac = Math.min(1, have / r.min_progress);
    score += frac * w(r);
    max += w(r);
    if (have >= r.min_progress) met++;
    else gaps.push({ label: r.label, roadmap_id: r.roadmap_id, have, need: r.min_progress, weight: r.weight });
  }
  gaps.sort((a, b) => (a.weight === b.weight ? (b.need - b.have) - (a.need - a.have) : a.weight === "must" ? -1 : 1));
  return {
    role,
    closeness: max ? Math.round((score / max) * 100) : 0,
    met,
    total: mine.length,
    ready: mine.length > 0 && met / mine.length >= READY_AT,
    gaps,
  };
}

/** Roles from closest to furthest. */
export const rankRoles = (all: Benchmark[]) => [...all].sort((a, b) => b.closeness - a.closeness);

/**
 * Readiness, the headline number: half how close they are to their best two roles, half the
 * activity behind their skills (the plain average of skill progress). Target roles are optional.
 */
export function readiness(ranked: Benchmark[], activity: number): number {
  if (!ranked.length) return Math.round(activity); // no target role: only the skills count
  const best = ranked.slice(0, 2);
  const roleHalf = best.reduce((s, b) => s + b.closeness, 0) / best.length;
  return Math.round(0.5 * roleHalf + 0.5 * activity);
}

/** Skills that appear in the most roles' unmet requirements: where one skill helps everywhere. */
export function sharedGaps(all: Benchmark[]): { roadmap_id: string; roles: number }[] {
  const count = new Map<string, number>();
  for (const b of all) for (const g of b.gaps) count.set(g.roadmap_id, (count.get(g.roadmap_id) ?? 0) + 1);
  return [...count.entries()].map(([roadmap_id, roles]) => ({ roadmap_id, roles })).sort((a, b) => b.roles - a.roles);
}
