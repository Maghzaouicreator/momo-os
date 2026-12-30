// A warm initial avatar (shadcn/ui Avatar's fallback idea, MIT), tinted from the
// name so each person keeps their colour, with an optional small badge: a gift
// for a birthday, a speech bubble for "reach out", a calendar for a meeting.
// `due` adds a soft amber ring: time to reach out.

const TINTS: [string, string][] = [
  ["#f4dcc4", "#7a4416"], // ochre
  ["#e7e7fd", "#3b3bd9"], // indigo
  ["#dceee3", "#2f6b48"], // sage
  ["#f2e0e6", "#8a3a57"], // rose
  ["#e6e2da", "#4a4741"], // stone
];

export function tint(name: string): [string, string] {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}

const BADGE = {
  gift: "M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  calendar: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4",
  thread: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
};
export type Badge = keyof typeof BADGE;

export function Avatar(
  { name, size = 40, badge, due = false }: { name: string; size?: number; badge?: Badge; due?: boolean },
) {
  const [bg, fg] = tint(name);
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className={`avatar-face${due ? " due" : ""}`}
      style={{ width: size, height: size, borderRadius: size / 2, background: bg, color: fg, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true">
      {initial}
      {badge && (
        <span className={`avatar-badge badge-${badge}`}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
            strokeLinecap="round" strokeLinejoin="round"><path d={BADGE[badge]} /></svg>
        </span>
      )}
    </span>
  );
}
