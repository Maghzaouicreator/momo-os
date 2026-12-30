import type { Skill } from "../lib/types";
import type { Progress } from "../lib/progress";
import { Icon } from "./ui";

/** Name · bar of progress · "42%", with what backs it underneath. */
export function SkillBar({ skill, progress, color, onOpen }: { skill: Skill; progress: Progress; color?: string; onOpen: () => void }) {
  return (
    <button className="row" onClick={onOpen}>
      <div className="row-main">
        <div className="row-title">{skill.name}</div>
        <div className="progress" style={{ marginTop: 6 }} role="img" aria-label={`${progress.percent}% of the evidence for ${skill.name}`}>
          <div style={{ width: `${Math.max(progress.percent, 2)}%`, background: color }} />
        </div>
        <div className="tiny quiet" style={{ marginTop: 4 }}>{progress.summary || "Nothing logged yet"}</div>
      </div>
      <span className="small" style={{ width: 48, textAlign: "right" }}>{progress.percent}%</span>
      <span className="chev">{Icon.chev}</span>
    </button>
  );
}
