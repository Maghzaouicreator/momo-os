// The skill radar: one axis per area, filled to the average progress of its skills.
// Each area has its own colour, so growth reads at a glance. A text list stays beside
// it for screen readers and for exact numbers.

export const AREA_COLORS = ["#E8743B", "#2E9E83", "#4C7DDB", "#B35DC9", "#D9A21B", "#D8566B", "#3FA7C9", "#7FA13A", "#8A8A8A"];

export interface RadarArea { name: string; percent: number; skills: number }

export function GrowthRadar({ areas, size = 280, labels = true }: { areas: RadarArea[]; size?: number; labels?: boolean }) {
  const n = areas.length;
  if (n < 3) return null;
  const c = size / 2;
  const pad = labels ? 64 : 12;
  const r = c - pad;
  const angle = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
  const pt = (i: number, f: number) => [c + Math.cos(angle(i)) * r * f, c + Math.sin(angle(i)) * r * f] as const;
  const poly = (f: (i: number) => number) => areas.map((_, i) => pt(i, f(i)).join(",")).join(" ");
  // A little floor so an empty area still shows a spoke.
  const level = (i: number) => Math.max(0.03, areas[i].percent / 100);

  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size, display: "block", margin: "0 auto", overflow: "visible" }} role="img"
      aria-label={`Skill progress by area: ${areas.map((a) => `${a.name} ${a.percent}%`).join(", ")}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={poly(() => f)} fill="none" stroke="var(--line)" strokeWidth="1" />
      ))}
      {areas.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" strokeWidth="1" />;
      })}
      {/* One wedge per area in its own colour, then the outline on top. */}
      {areas.map((a, i) => {
        const j = (i + 1) % n;
        const [x1, y1] = pt(i, level(i));
        const [x2, y2] = pt(j, level(j));
        return <polygon key={a.name} points={`${c},${c} ${x1},${y1} ${x2},${y2}`} fill={AREA_COLORS[i % AREA_COLORS.length]} fillOpacity="0.55" />;
      })}
      <polygon points={poly(level)} fill="none" stroke="var(--text)" strokeOpacity="0.5" strokeWidth="1.2" strokeLinejoin="round" />
      {areas.map((a, i) => {
        const [x, y] = pt(i, level(i));
        return <circle key={a.name} cx={x} cy={y} r="3.2" fill={AREA_COLORS[i % AREA_COLORS.length]} stroke="var(--bg)" strokeWidth="1.2" />;
      })}
      {labels && areas.map((a, i) => {
        const [x, y] = pt(i, 1.14);
        const anchor = Math.abs(x - c) < 6 ? "middle" : x > c ? "start" : "end";
        const short = a.name.replace(/ (Skills|Basics|Development)$/, "").split(" & ")[0].split(" ").slice(0, 2).join(" ");
        return <text key={a.name} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontSize="11" fill="var(--text-2, var(--text))">{short}</text>;
      })}
    </svg>
  );
}
