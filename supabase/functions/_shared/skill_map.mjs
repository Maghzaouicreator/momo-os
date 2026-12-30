// A skill map for any goal: 6 to 20 topics grouped in areas, with prerequisites.
// Claude writes one from what the person says they want to learn; this file is the
// gate in front of the database. It rejects maps that would break the Growth screen
// and says why in words Claude can act on.

export const LIMITS = { minTopics: 6, maxTopics: 20, maxAreas: 8 };

const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** Checks and normalises a proposed map. Throws one message that lists every problem. */
export function cleanSkillMap(topics) {
  if (!Array.isArray(topics)) throw new Error("topics must be a list");
  const problems = [];
  if (topics.length < LIMITS.minTopics || topics.length > LIMITS.maxTopics) {
    problems.push(`use ${LIMITS.minTopics} to ${LIMITS.maxTopics} topics (got ${topics.length})`);
  }

  const out = topics.map((t, i) => {
    const name = String(t?.name ?? "").trim();
    const area = String(t?.area ?? "").trim();
    if (!name) problems.push(`topic ${i + 1} has no name`);
    if (!area) problems.push(`"${name || i + 1}" has no area`);
    return {
      id: slug(t?.id || name),
      name: name.slice(0, 60),
      area: area.slice(0, 40),
      summary: String(t?.summary ?? "").trim().slice(0, 200),
      subtopics: (t?.subtopics ?? []).map((s) => String(s).trim()).filter(Boolean).slice(0, 8),
      requires: [...new Set((t?.requires ?? []).map(slug))],
      target: Math.min(5, Math.max(1, Math.round(Number(t?.target) || 3))),
    };
  });

  const byId = new Map();
  for (const t of out) {
    if (byId.has(t.id)) problems.push(`two topics share the id "${t.id}"`);
    byId.set(t.id, t);
  }
  const areas = [...new Set(out.map((t) => t.area))];
  if (areas.length > LIMITS.maxAreas) problems.push(`use at most ${LIMITS.maxAreas} areas (got ${areas.length})`);
  for (const t of out) {
    for (const r of t.requires) if (!byId.has(r)) problems.push(`"${t.name}" requires "${r}", which isn't in the map`);
  }
  if (problems.length) throw new Error(`This skill map needs fixing: ${problems.join("; ")}.`);

  // The stage is how deep a topic sits behind its prerequisites, capped at 4.
  const depth = new Map();
  const visit = (id, path) => {
    if (path.includes(id)) throw new Error(`This skill map needs fixing: prerequisites go in a circle (${[...path, id].join(" → ")}).`);
    if (!depth.has(id)) depth.set(id, 1 + Math.max(0, ...byId.get(id).requires.map((r) => visit(r, [...path, id]))));
    return depth.get(id);
  };
  return out.map((t) => ({ ...t, stage: Math.min(4, visit(t.id, [])), area_sort: areas.indexOf(t.area) + 1 }));
}
