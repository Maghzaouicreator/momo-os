// Growth: the shape of their skills and the levers to move it.
// - Radar: one axis per roadmap area, their level now (filled) against the target
//   (dashed). After shadcn/ui's radar chart (Recharts, MIT), drawn as plain SVG.
//   Levels are whatever the backend has (rated from evidence); this only draws them.
// - Course cards: what they're learning, as covers (no progress: they don't track it).

import type { Resource, Skill } from "../lib/types";

export function SkillRadar(
  { skills, areas, levels }: { skills: Skill[]; areas: string[]; levels: Map<string, number | null> },
) {
  const axes = areas.map((area) => {
    const list = skills.filter((s) => (s.area ?? "Other") === area);
    const rated = list.filter((s) => levels.get(s.id) != null);
    const now = rated.length ? rated.reduce((t, s) => t + (levels.get(s.id) ?? 0), 0) / rated.length : 0;
    const target = list.length ? list.reduce((t, s) => t + s.target_level, 0) / list.length : 0;
    return { area, now, target, rated: rated.length, total: list.length };
  });
  if (axes.length < 3) return null;

  const W = 320, H = 280, cx = W / 2, cy = H / 2 + 4, R = 96;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
    return [cx + Math.cos(a) * R * (v / 5), cy + Math.sin(a) * R * (v / 5)];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  const gap = [...axes].filter((a) => a.rated).sort((a, b) => (b.target - b.now) - (a.target - a.now))[0];

  return (
    <section className="radar-card" aria-label="Skill shape">
      <div className="heatmap-head">
        <span className="kc-title">Your <span className="serif">shape</span></span>
        <span className="quiet small">Skill map</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="radar" role="img"
        aria-label={axes.map((a) => `${a.area}: ${a.now.toFixed(1)} of target ${a.target.toFixed(1)}`).join(", ")}>
        {[1, 2, 3, 4, 5].map((l) => (
          <polygon key={l} points={poly(axes.map(() => l))} fill="none" className="radar-grid" />
        ))}
        {axes.map((_, i) => {
          const [x, y] = pt(i, 5);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className="radar-grid" />;
        })}
        <polygon points={poly(axes.map((a) => a.target))} fill="none" className="radar-target" />
        <polygon points={poly(axes.map((a) => a.now))} className="radar-now" />
        {axes.map((a, i) => {
          const [x, y] = pt(i, 6.1);
          const anchor = Math.abs(x - cx) < 10 ? "middle" : x > cx ? "start" : "end";
          return <text key={a.area} x={x} y={y + 4} textAnchor={anchor} className="radar-label">{short(a.area)}</text>;
        })}
      </svg>
      <div className="radar-key">
        <span><span className="radar-key-now" />Now</span>
        <span><span className="radar-key-target" />Target</span>
      </div>
      {gap && gap.target > gap.now && (
        <div className="radar-gap">Biggest gap: <b>{gap.area}</b> · {(gap.target - gap.now).toFixed(1)} levels to go</div>
      )}
    </section>
  );
}

const short = (area: string) => (area.length > 16 ? `${area.slice(0, 15)}…` : area);

const COVERS: [string, string][] = [["#e7e7fd", "#2c2ca8"], ["#f4dcc4", "#6b3a12"], ["#dceee3", "#2f6b48"], ["#f2e0e6", "#8a3a57"]];
const SOURCE = { udemy: "Udemy", certification: "Certification", youtube: "YouTube", blog: "Article", university: "University", book: "Book", other: "Course" } as Record<string, string>;

export function CourseCards({ resources }: { resources: Resource[] }) {
  if (resources.length === 0) {
    return <p className="small quiet" style={{ marginTop: 0 }}>Nothing active. Picks arrive at the Sunday review.</p>;
  }
  return (
    <div className="carousel" role="list">
      {resources.map((r, i) => {
        const [bg, ink] = COVERS[i % COVERS.length];
        const inner = (
          <>
            <span className="course-cover" style={{ background: bg, color: ink }}>{r.title}</span>
            <span className="course-body">
              <span className="course-source">{SOURCE[r.source] ?? "Course"}{r.est_hours ? ` · about ${r.est_hours} h` : ""}</span>
              {r.why && <span className="course-why">{r.why}</span>}
            </span>
          </>
        );
        return r.url
          ? <a key={r.id} role="listitem" className="course-card" href={r.url} target="_blank" rel="noreferrer">{inner}</a>
          : <div key={r.id} role="listitem" className="course-card">{inner}</div>;
      })}
    </div>
  );
}
