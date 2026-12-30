// Finance, made easier to read:
// - NumberTicker: digits roll up to the figure (Magic UI Number Ticker's idea, MIT).
// - NetWorthChart: an area chart of net worth across reviews with a tooltip you can
//   drag along (after shadcn/ui's area chart, Recharts, MIT), drawn as plain SVG.
// - WorthKnowing: at most three short cards with an icon tile (after Copilot Money).
// - BucketTable: every bucket in one table, planned vs funded this payday
//   (shadcn/ui Table's look, MIT).

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { MoneyBucket, MoneyFlag, MoneySnapshot } from "../lib/types";
import { dollars, shortDate } from "../lib/money";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function NumberTicker({ text, className }: { text: string; className?: string }) {
  const [on, setOn] = useState(reduced());
  useEffect(() => {
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, [text]);
  return (
    <span className={`ticker ${className ?? ""}`} role="text" aria-label={text}>
      {text.split("").map((ch, i) => /\d/.test(ch)
        ? (
          <span key={i} className="ticker-col" aria-hidden="true">
            <span className="ticker-roll" style={{ transform: `translateY(${on ? -Number(ch) * 10 : 0}%)`, transitionDelay: `${i * 40}ms` }}>
              {"0123456789".split("").map((d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        )
        : <span key={i} aria-hidden="true">{ch}</span>)}
    </span>
  );
}

export function NetWorthChart({ money }: { money: MoneySnapshot[] }) {
  const points = [...money].reverse().map((m) => ({ date: m.as_of, value: m.summary.net_worth }));
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  if (points.length < 2) return null;
  const W = 320, H = 120, pad = 6;
  const min = Math.min(...points.map((p) => p.value)), max = Math.max(...points.map((p) => p.value));
  const span = max - min || 1;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => pad + (1 - (v - min) / span) * (H - pad * 2 - 10);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = ref.current!.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / box.width) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };
  const h = hover != null ? points[hover] : null;
  const first = points[0], last = points[points.length - 1];
  return (
    <div className="nw-chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Net worth from ${dollars(first.value)} on ${shortDate(first.date)} to ${dollars(last.value)} on ${shortDate(last.date)}`}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#nw-fill)" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {h && hover != null && (
          <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="var(--text)" strokeOpacity="0.35" strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {h && hover != null && (
        <>
          <span className="nw-dot" style={{ left: `${(hover / (points.length - 1)) * 100}%`, top: `${(y(h.value) / H) * 100}%` }} />
          <span className="nw-tip" style={{ left: `clamp(0px, calc(${(hover / (points.length - 1)) * 100}% - 60px), calc(100% - 120px))` }}>
            {shortDate(h.date)} · {dollars(h.value)}
          </span>
        </>
      )}
      <div className="nw-axis"><span>{shortDate(first.date)}</span><span>{shortDate(last.date)}</span></div>
    </div>
  );
}

const FLAG_ICON = {
  alert: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  watch: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
  nudge: "M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z",
};

export function WorthKnowing({ flags, nudges }: { flags: MoneyFlag[]; nudges: string[] }) {
  const order = { alert: 0, watch: 1, info: 2 };
  const items = [
    ...[...flags].filter((f) => f.level !== "info").sort((a, b) => order[a.level] - order[b.level])
      .map((f) => ({ kind: f.level as keyof typeof FLAG_ICON, title: f.title, body: f.detail })),
    ...nudges.map((n) => ({ kind: "nudge" as const, title: n, body: null as string | null })),
  ].slice(0, 3);
  if (items.length === 0) return null;
  return (
    <>
      <div className="section-label">Worth knowing</div>
      <div className="worth">
        {items.map((it, i) => (
          <div key={i} className="worth-card">
            <span className={`worth-tile worth-${it.kind}`} aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round"><path d={FLAG_ICON[it.kind]} /></svg>
            </span>
            <span className="worth-text">
              <span className={it.kind === "nudge" ? "worth-nudge" : "worth-title"}>{it.title}</span>
              {it.body && <span className="worth-body">{it.body}</span>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

export function BucketTable({ buckets }: { buckets: MoneyBucket[] }) {
  const groups: [string, MoneyBucket[]][] = [
    ["Non-negotiables", buckets.filter((b) => b.kind === "non_negotiable")],
    ["Flexible", buckets.filter((b) => b.kind !== "non_negotiable")],
  ];
  const status = (b: MoneyBucket) => {
    const l = b.last;
    if (!l || l.status === "no_data") return { text: "no data", cls: "quiet" };
    if (l.status === "auto") return { text: "automatic", cls: "quiet" };
    if (l.status === "funded") return { text: dollars(l.funded), cls: "" };
    if (l.status === "skipped") return { text: "missed", cls: "money-missed" };
    return { text: dollars(l.funded), cls: "money-missed" };
  };
  return (
    <div className="bucket-table-wrap">
      <table className="bucket-table">
        <thead>
          <tr><th scope="col">Bucket</th><th scope="col" className="num">Planned</th><th scope="col" className="num">Funded</th></tr>
        </thead>
        {groups.filter(([, list]) => list.length).map(([label, list]) => (
          <tbody key={label}>
            <tr className="bt-group"><th scope="rowgroup" colSpan={3}>{label} · {dollars(list.reduce((t, b) => t + b.monthly, 0))} a month</th></tr>
            {list.map((b) => {
              const s = status(b);
              const fill = b.last?.funded != null && b.last.expected ? Math.max(0, Math.min(1, b.last.funded / b.last.expected)) : 0;
              const short = b.last?.status === "short" || b.last?.status === "skipped";
              return (
                <tr key={b.id}>
                  <th scope="row">
                    <span className="bt-name">{b.name}</span>
                    {b.last && b.last.status !== "auto" && b.last.status !== "no_data" && (
                      <span className="bt-bar"><span style={{ width: `${fill * 100}%`, background: short ? "#f0a43a" : "var(--accent)" }} /></span>
                    )}
                    {b.adjustment && <span className="bt-note">{b.adjustment}</span>}
                  </th>
                  <td className="num quiet">{dollars(b.last?.expected ?? b.monthly / 2)}</td>
                  <td className={`num ${s.cls}`}>{s.text}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
