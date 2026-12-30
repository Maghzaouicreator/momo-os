// A progress ring that fills on arrival and eases from its last value, and a number
// that counts between values. Ideas from Magic UI's AnimatedCircularProgressBar and
// NumberTicker (MIT, github.com/magicuidesign/magicui), rewritten for plain CSS, no deps.

import { useEffect, useRef, useState, type ReactNode } from "react";

// Reduced motion, or the dev-only ?still flag (screenshots in a background tab never finish an animation).
const reduced = () => (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) ||
  document.documentElement.classList.contains("still");

/** value: 0 to 1. Starts empty, eases to its value; when the value goes up, the ring
 *  gives one small pulse (the moment a box is checked). */
export function Ring(
  { value, size = 120, stroke = 10, children, label, tone = "text" }: {
    value: number;
    size?: number;
    stroke?: number;
    children?: ReactNode;
    label: string;
    tone?: "text" | "accent";
  },
) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  const [bump, setBump] = useState(false);
  const last = useRef<number | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(value));
    let t: number | undefined;
    if (last.current !== null && value > last.current && !reduced()) {
      setBump(true);
      t = window.setTimeout(() => setBump(false), 420);
    }
    last.current = value;
    return () => { cancelAnimationFrame(id); window.clearTimeout(t); };
  }, [value]);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, shown));
  return (
    <div className={`ring ring-${tone}${bump ? " bump" : ""}${value >= 1 ? " full" : ""}`} style={{ width: size, height: size }}
      role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle className="ring-arc" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ opacity: v === 0 ? 0 : 1 }} />
      </svg>
      {children && <div className="ring-center" aria-hidden>{children}</div>}
    </div>
  );
}

/** Counts to `value` from wherever it was (from 0 on first show), easing out. */
export function useCountUp(value: number, ms = 700): number {
  const [n, setN] = useState(reduced() ? value : 0);
  const from = useRef(reduced() ? value : 0);
  useEffect(() => {
    if (reduced()) { from.current = value; return setN(value); }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const cur = Math.round(a + (value - a) * (1 - Math.pow(1 - p, 3)));
      from.current = cur;
      setN(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return n;
}
