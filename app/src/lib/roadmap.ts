// The roadmap: skills have prerequisites, so they don't debug before they can code, but
// independent branches run side by side. A skill is open once its prerequisites are
// started seriously (30% progress).

export const OPEN_AT = 30;

export const STAGES = [
  { n: 1, name: "Foundations" },
  { n: 2, name: "Builder" },
  { n: 3, name: "Field-ready" },
  { n: 4, name: "Production-ready" },
] as const;

export interface Topic { id: string; topic: string; stage: number; requires: string[] }
export interface Node {
  id: string;            // roadmap topic id
  skillId: string;
  name: string;
  stage: number;
  percent: number;
  /** done (>= 100), going (started), open (prerequisites met, not started), or locked */
  state: "done" | "going" | "open" | "locked";
  /** Names of the prerequisites still under 30%. */
  waitingOn: string[];
}

/** One node per skill that sits on the roadmap. `percentByTopic` is progress by roadmap topic id. */
export function roadmapNodes(
  topics: Topic[],
  skills: { id: string; name: string; roadmap_id: string | null }[],
  percentByTopic: Map<string, number>,
): Node[] {
  const topicOf = new Map(topics.map((t) => [t.id, t]));
  const nameOf = new Map(skills.filter((s) => s.roadmap_id).map((s) => [s.roadmap_id!, s.name]));
  return skills.flatMap((s) => {
    const t = s.roadmap_id ? topicOf.get(s.roadmap_id) : undefined;
    if (!t) return [];
    const percent = percentByTopic.get(t.id) ?? 0;
    const waitingOn = t.requires.filter((r) => (percentByTopic.get(r) ?? 0) < OPEN_AT).map((r) => nameOf.get(r) ?? r);
    const state: Node["state"] = percent >= 100 ? "done" : percent > 0 ? "going" : waitingOn.length ? "locked" : "open";
    return [{ id: t.id, skillId: s.id, name: s.name, stage: t.stage, percent, state, waitingOn }];
  });
}

/** The skills worth working on now: open or going, fundamentals first, least done first. */
export function workNow(nodes: Node[]): Node[] {
  return nodes.filter((n) => (n.state === "open" || n.state === "going") && n.percent < OPEN_AT + 40)
    .sort((a, b) => a.stage - b.stage || a.percent - b.percent);
}

/** Share of each stage's skills that are past the opening threshold. */
export function stageProgress(nodes: Node[]): { n: number; name: string; skills: number; percent: number }[] {
  return STAGES.map((s) => {
    const list = nodes.filter((n) => n.stage === s.n);
    const avg = list.length ? Math.round(list.reduce((t, n) => t + Math.min(100, n.percent), 0) / list.length) : 0;
    return { n: s.n, name: s.name, skills: list.length, percent: avg };
  });
}
