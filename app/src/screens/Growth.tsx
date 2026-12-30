// Growth: where they're going and the one or two things that move them there.
// It opens on the week's course: a deck of short courses to pick one from, with
// the rest of Growth blurred behind it, or the picked course pinned on top. Right under
// it, Suggested: recent talks, articles and papers, nothing to commit to. Below: goal,
// biggest gaps, the full skill map, learning now and longer picks. The networking
// pipeline lives in People.

import { useState, type ReactNode } from "react";
import { CourseDeck, DeckEmpty, DeckLater, PinnedCourse } from "../components/CourseDeck";
import { DecisionCard, pendingDecisions } from "../components/DecisionCards";
import { AREA_COLORS, GrowthRadar } from "../components/GrowthRadar";
import { SkillBar } from "../components/SkillBar";
import { SkillSheet } from "../components/SkillSheet";
import { SuggestedRow } from "../components/SuggestedRow";
import { QuestCard, RoleBenchmark, Roadmap } from "../components/GrowthPlan";
import { Collapsible } from "../components/ui";
import { CourseCards } from "../components/GrowthViz";
import type { TodayData } from "../lib/data";
import type { Skill } from "../lib/types";
import { currentPick, deckCards, justFinished, lapsedPicks, pickCard, pickState } from "../lib/deck";
import { areaProgress, progressOf, weeklyRun } from "../lib/progress";
import { isWatchItem, watchRow } from "../lib/watch";
import { roadmapNodes } from "../lib/roadmap";
import { benchmark, rankRoles, readiness as readinessOf } from "../lib/roles";

export function Growth(
  { data, reload, wide = false }: {
    data: TodayData;
    reload: () => void;
    wide?: boolean;
  },
) {
  const [openSkill, setOpenSkill] = useState<Skill | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [later, setLater] = useState(false); // they folded the deck away to look at Growth

  // The goal with a skill map (their career goal); other goals live in Claude.
  const counts = new Map<string, number>();
  for (const s of data.skills) counts.set(s.goal_id, (counts.get(s.goal_id) ?? 0) + 1);
  const goal = [...data.goals].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))[0];
  const skills = data.skills.filter((s) => s.goal_id === goal?.id);
  // Progress comes from the evidence logged for each skill; nothing is self-rated.
  const progress = new Map(skills.map((s) => [s.id, progressOf(s, data.evidence.filter((e) => e.skill_id === s.id))]));
  const pct = (s: Skill) => progress.get(s.id)!.percent;
  const overall = areaProgress(skills.map(pct));
  const gaps = [...skills].filter((s) => pct(s) < 100).sort((a, b) => pct(a) - pct(b)).slice(0, 4);
  const started = skills.filter((s) => pct(s) > 0).length;
  const run = weeklyRun(data.evidence.map((e) => e.occurred_on), data.today);

  // The roadmap (prerequisites and stages) and the target roles, if any, both read from progress.
  const percentByTopic = new Map(skills.flatMap((s) => (s.roadmap_id ? [[s.roadmap_id, pct(s)] as const] : [])));
  const nodes = roadmapNodes(data.roadmap, skills, percentByTopic);
  const ranked = rankRoles(data.roles.map((r) => benchmark(r, data.requirements, percentByTopic)));
  const readiness = readinessOf(ranked, overall);
  const nameOfTopic = (id: string) => skills.find((s) => s.roadmap_id === id)?.name ?? data.roadmap.find((t) => t.id === id)?.topic ?? id;
  const openByTopic = (skillId: string) => setOpenSkill(skills.find((s) => s.id === skillId) ?? null);

  // The full map, grouped by area in roadmap order.
  const areaOrder = (area: string | null) => {
    const r = data.roadmap.find((t) => t.area === area);
    return r ? r.area_sort : 99;
  };
  const areas = [...new Set(skills.map((s) => s.area ?? "Other"))].sort((a, b) => areaOrder(a) - areaOrder(b));
  const radarAreas = areas.map((name) => {
    const list = skills.filter((s) => (s.area ?? "Other") === name);
    return { name, percent: areaProgress(list.map(pct)), skills: list.length };
  });
  const colorOf = (area: string | null) => AREA_COLORS[Math.max(0, areas.indexOf(area ?? "Other")) % AREA_COLORS.length];
  const weekLine = run.weeks
    ? `${run.weeks} week${run.weeks === 1 ? "" : "s"} in a row${run.thisWeek ? "" : " · log one this week to keep it"}`
    : "Log one session this week to start";

  // This week's course: the pick pinned on top, or the deck to pick from.
  const deckInput = { resources: data.resources, skills, evidence: data.evidence, roles: data.roles, requirements: data.requirements };
  const pick = currentPick(data.resources, data.today);
  const pinned = pick ? pickCard(pick, deckInput, pick.progress) : null;
  const allCards = deckCards(deckInput);
  const cards = pick ? [] : allCards;
  const lapsed = lapsedPicks(data.resources, data.today);
  const finished = justFinished(data.resources, data.today);
  const showDeck = cards.length > 0 && !later;
  const aside = new Set([...allCards.map((c) => c.resource.id), ...lapsed.map((r) => r.id), ...(pinned ? [pinned.resource.id] : [])]);

  // Suggested: things to watch or read, under the week's course.
  const watch = <SuggestedRow cards={watchRow(data.resources, data.today)} today={data.today} reload={reload} />;

  const learning = data.resources.filter((r) => (r.status === "active" || r.status === "committed") && !aside.has(r.id) && !isWatchItem(r));
  const suggestions = pendingDecisions(data).filter((d) => d.kind === "resource" && !aside.has(d.id));

  const top = pinned
    ? <PinnedCourse card={pinned} {...pickState(pinned.resource, data.today)} data={data} reload={reload} />
    : pick ? null
    : cards.length ? <DeckLater count={cards.length} onOpen={() => { setLater(false); window.scrollTo(0, 0); }} />
    : <DeckEmpty finished={finished} />;
  // With nothing picked, the deck sits in front and the rest of Growth waits, blurred, behind it.
  const frame = (body: ReactNode) => showDeck
    ? (
      <>
        <div className={`cdeck-stage${wide ? " wide" : ""}`}>
          <div className="cdeck-behind" inert aria-hidden>{body}</div>
          <CourseDeck cards={cards} lapsed={lapsed} finished={finished} data={data} reload={reload} onLater={() => { setLater(true); window.scrollTo(0, 0); }} />
        </div>
        {watch}
      </>
    )
    : <>{top}{watch}{body}</>;

  if (!goal) {
    return <div className="empty">Tell Momo what you want to learn and your skill map appears here.</div>;
  }

  if (wide) {
    // Desktop dashboard: where they're going, the whole map at once, and the pipeline as a board.
    const horizon = goal.horizon
      ? new Date(`${goal.horizon}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      : null;
    return frame(
      <div className="dash">
        <div className="dash-row">
          <div className="card dash-goal">
            <div className="card-title"><span>{goal.title}</span></div>
            {goal.target && <p className="small" style={{ margin: "6px 0 0" }}>{goal.target}</p>}
            <div className="dash-stats">
              <div><b>{readiness}</b><span>readiness</span></div>
              <div><b>{started}/{skills.length}</b><span>skills started</span></div>
              <div><b>{horizon ?? "–"}</b><span>horizon</span></div>
            </div>
            <p className="tiny quiet" style={{ margin: "12px 0 0" }}>{weekLine}</p>
          </div>
          <QuestCard data={data} reload={reload} />
          <div className="card">
            <div className="card-label">Progress by area</div>
            <GrowthRadar areas={radarAreas} size={300} />
          </div>
          <div className="card">
            <div className="card-label">Roadmap</div>
            <Roadmap nodes={nodes} onOpen={openByTopic} />
          </div>
          {ranked.length > 0 && (
            <div className="card">
              <div className="card-label">Distance from target roles</div>
              <RoleBenchmark ranked={ranked} nameOf={nameOfTopic} />
            </div>
          )}
          <div className="card">
            <div className="card-label">Furthest to go</div>
            {gaps.map((s) => <SkillBar key={s.id} skill={s} progress={progress.get(s.id)!} color={colorOf(s.area)} onOpen={() => setOpenSkill(s)} />)}
          </div>
          <div className="card">
            <div className="card-label">Learning now</div>
            <CourseCards resources={learning} />
            {suggestions.length > 0 && (
              <div className="stack" style={{ marginTop: 12 }}>
                {suggestions.map((d) => <DecisionCard key={d.id} decision={d} data={data} reload={reload} />)}
              </div>
            )}
          </div>
        </div>

        <div className="section-label">Skill map</div>
        <div className="area-grid">
          {areas.map((area) => {
            const list = skills.filter((s) => (s.area ?? "Other") === area);
            return (
              <div key={area} className="card area-card">
                <div className="area-head">
                  <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <i className="cat-dot" style={{ background: colorOf(area) }} aria-hidden />{area}
                  </span>
                  <span className="tiny quiet">{areaProgress(list.map(pct))}%</span>
                </div>
                {list.map((s) => <SkillBar key={s.id} skill={s} progress={progress.get(s.id)!} color={colorOf(s.area)} onOpen={() => setOpenSkill(s)} />)}
              </div>
            );
          })}
        </div>

        {openSkill && <SkillSheet skill={openSkill} data={data} reload={reload} onClose={() => setOpenSkill(null)} />}
      </div>,
    );
  }

  return frame(
    <>
      <div className="card">
        <div className="card-title"><span>{goal.title}</span></div>
        <div className="card-line">
          {goal.horizon ? `by ${new Date(`${goal.horizon}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric" })} · ` : ""}
          Readiness {readiness} · {started} of {skills.length} skills started
        </div>
        <div style={{ marginTop: 12 }}><GrowthRadar areas={radarAreas} size={240} labels={false} /></div>
        <p className="tiny quiet" style={{ margin: "10px 0 0" }}>{weekLine}</p>
      </div>

      <QuestCard data={data} reload={reload} />

      {gaps.length > 0 && (
        <>
          <div className="section-label">Furthest to go</div>
          {gaps.map((s) => <SkillBar key={s.id} skill={s} progress={progress.get(s.id)!} color={colorOf(s.area)} onOpen={() => setOpenSkill(s)} />)}
        </>
      )}
      <Collapsible label="Roadmap">
        <Roadmap nodes={nodes} onOpen={openByTopic} />
      </Collapsible>
      <button className="collapse" onClick={() => setShowMap(!showMap)}>
        {showMap ? "▾ Hide the skills" : `▸ All skills · ${skills.length} in ${areas.length} areas`}
      </button>
      {showMap && areas.map((area) => {
        const list = skills.filter((s) => (s.area ?? "Other") === area);
        return (
          <Collapsible key={area} label={`${area} · ${areaProgress(list.map(pct))}%`}>
            {list.map((s) => <SkillBar key={s.id} skill={s} progress={progress.get(s.id)!} color={colorOf(s.area)} onOpen={() => setOpenSkill(s)} />)}
          </Collapsible>
        );
      })}

      <div className="section-label">Learning now</div>
      <CourseCards resources={learning} />

      {suggestions.length > 0 && (
        <>
          <div className="section-label">Longer picks</div>
          <div className="stack">
            {suggestions.map((d) => <DecisionCard key={d.id} decision={d} data={data} reload={reload} />)}
          </div>
        </>
      )}

      {openSkill && <SkillSheet skill={openSkill} data={data} reload={reload} onClose={() => setOpenSkill(null)} />}
    </>,
  );
}

