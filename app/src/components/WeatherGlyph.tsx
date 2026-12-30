// a small, soft sky for the weather line. A glowing sun by day, a pale moon by night,
// misty clouds drifting over either, and a few fine lines or dots for rain and snow.
// Soft gradients and blur only, no outlines: calm, like light through a window.

import { useId } from "react";

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";

export function skyOf(code: number): Sky {
  if (code === 0) return "clear";
  if (code <= 2) return "partly";
  if (code === 3) return "cloudy";
  if (code <= 48) return "fog";
  if (code <= 67 || (code >= 80 && code <= 82)) return "rain";
  if (code <= 77 || code === 85 || code === 86) return "snow";
  return "storm";
}

export function WeatherGlyph({ sky, day, size = 52 }: { sky: Sky; day: boolean; size?: number }) {
  const id = useId().replace(/:/g, "");
  const showOrb = sky === "clear" || sky === "partly";
  const showCloud = sky !== "clear";
  const cloudOnly = !showOrb;
  return (
    <svg className="weather-glyph" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <radialGradient id={`sun${id}`} cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#fff4d6" />
          <stop offset="55%" stopColor="#ffc98a" />
          <stop offset="100%" stopColor="#f4a76b" />
        </radialGradient>
        <radialGradient id={`halo${id}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={day ? "#ffc98a" : "#b7b9ff"} stopOpacity={day ? 0.6 : 0.75} />
          <stop offset="100%" stopColor={day ? "#ffc98a" : "#c9cbff"} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`moon${id}`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="70%" stopColor="#e4e3f7" />
          <stop offset="100%" stopColor="#b4b4e2" />
        </radialGradient>
        <linearGradient id={`cloud${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--glyph-cloud-top)" />
          <stop offset="100%" stopColor="var(--glyph-cloud-bottom)" />
        </linearGradient>
        <filter id={`soft${id}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.2" />
        </filter>
        <filter id={`glow${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <mask id={`crescent${id}`}>
          <rect width="64" height="64" fill="#fff" />
          <circle cx="39.5" cy="25" r="13" fill="#000" />
        </mask>
      </defs>

      {showOrb && (
        <g className="glyph-orb" transform={showCloud ? "translate(-6 -6)" : undefined}>
          <circle cx="32" cy="32" r="30" fill={`url(#halo${id})`} />
          {day
            ? <circle cx="32" cy="32" r="15" fill={`url(#sun${id})`} filter={`url(#soft${id})`} />
            : <circle cx="32" cy="32" r="15" fill={`url(#moon${id})`} mask={`url(#crescent${id})`} filter={`url(#soft${id})`} />}
        </g>
      )}

      {showCloud && (
        <g className="glyph-cloud" transform={cloudOnly ? "translate(-11.2 -14) scale(1.35)" : "translate(2 3) scale(1.1)"}
          opacity={sky === "fog" ? 0.7 : 1}>
          <g filter={`url(#glow${id})`} opacity="0.5">
            <ellipse cx="32" cy="38" rx="18" ry="8" fill={`url(#cloud${id})`} />
          </g>
          <g filter={`url(#soft${id})`}>
            <circle cx="25" cy="36" r="7" fill={`url(#cloud${id})`} />
            <circle cx="33" cy="31" r="9" fill={`url(#cloud${id})`} />
            <circle cx="41" cy="36" r="6.5" fill={`url(#cloud${id})`} />
            <rect x="19" y="35" width="28" height="8" rx="4" fill={`url(#cloud${id})`} />
          </g>
          {sky === "fog" && (
            <g stroke="var(--glyph-line)" strokeWidth="1.6" strokeLinecap="round" opacity="0.6">
              <line x1="18" y1="49" x2="40" y2="49" />
              <line x1="25" y1="54" x2="46" y2="54" />
            </g>
          )}
        </g>
      )}

      {(sky === "rain" || sky === "storm") && (
        <g className="glyph-fall" stroke="var(--glyph-drop)" strokeWidth="1.6" strokeLinecap="round" opacity="0.85">
          <line x1="25" y1="46" x2="23" y2="52" />
          <line x1="33" y1="47" x2="31" y2="54" />
          <line x1="41" y1="46" x2="39" y2="52" />
        </g>
      )}
      {sky === "snow" && (
        <g className="glyph-fall" fill="var(--glyph-drop)" opacity="0.9">
          <circle cx="24" cy="49" r="1.6" />
          <circle cx="32" cy="53" r="1.6" />
          <circle cx="40" cy="49" r="1.6" />
        </g>
      )}
    </svg>
  );
}
