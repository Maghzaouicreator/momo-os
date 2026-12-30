// the day's weather in one quiet line at the top of Today: now, feels like, low and high.
// From Open-Meteo (free, no account, CC BY 4.0), at the phone's location. Kept for 30 minutes on the device; shows nothing if it can't load.

import { useEffect, useState } from "react";
import { skyOf, WeatherGlyph } from "./WeatherGlyph";

const KEY = "momo-weather";
const FRESH_MS = 30 * 60_000;

interface Reading { at: number; now: number; feels: number; low: number; high: number; code: number; day?: boolean }

const round = (n: number) => Math.round(n * 100) / 100; // ~1 km: enough for weather, no more

function where(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("no location"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: round(p.coords.latitude), lon: round(p.coords.longitude) }),
      reject,
      { maximumAge: 60 * 60_000, timeout: 6000 },
    );
  });
}

async function fetchReading(): Promise<Reading> {
  const { lat, lon } = await where();
  const url = "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code,is_day` +
    "&daily=temperature_2m_min,temperature_2m_max&timezone=auto&forecast_days=1";
  const r = await fetch(url);
  if (!r.ok) throw new Error("weather");
  const j = await r.json();
  return {
    at: Date.now(),
    now: j.current.temperature_2m,
    feels: j.current.apparent_temperature,
    code: j.current.weather_code,
    day: j.current.is_day === 1,
    low: j.daily.temperature_2m_min[0],
    high: j.daily.temperature_2m_max[0],
  };
}

function cached(): Reading | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as Reading | null;
    return r && Date.now() - r.at < FRESH_MS ? r : null;
  } catch {
    return null;
  }
}

/** WMO weather codes in a word. */
function sky(code: number): string {
  if (code === 0) return "Clear";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Cloudy";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Showers";
  if (code <= 86) return "Snow showers";
  return "Storms";
}

const deg = (n: number) => `${Math.round(n) === 0 ? 0 : Math.round(n)}°`.replace("-", "−");

export function Weather({ compact = false }: { compact?: boolean }) {
  const [r, setR] = useState<Reading | null>(cached);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    let loading = false;
    // Fetch when there is no fresh reading; the old one stays on screen until the new one lands.
    const refresh = () => {
      if (loading || cached()) return;
      loading = true;
      fetchReading()
        .then((x) => {
          if (!live) return;
          setR(x);
          try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* fine without it */ }
        })
        .catch(() => { /* keep what is shown, or no weather line */ })
        .finally(() => { loading = false; });
    };
    refresh();
    // The app stays open for days on the phone: check again each time they come back to it.
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  if (!r) return null;
  const isDay = r.day ?? (new Date().getHours() >= 6 && new Date().getHours() < 18);
  const label = `Weather: ${sky(r.code)}, ${deg(r.now)}, feels like ${deg(r.feels)}. Low ${deg(r.low)}, high ${deg(r.high)}.`;
  // In Today's header: the glyph and the temperature; the rest is one tap away.
  if (compact) {
    return (
      <span className="tool-wrap">
        <button className="tool-chip" aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <WeatherGlyph sky={skyOf(r.code)} day={isDay} size={22} />
          <span>{deg(r.now)}</span>
        </button>
        {open && (
          <span className="tool-pop" role="status">
            {sky(r.code)} · feels like {deg(r.feels)} · low {deg(r.low)}, high {deg(r.high)}
            <a className="weather-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
          </span>
        )}
      </span>
    );
  }
  return (
    <div className="weather-line" aria-label={`Weather: ${sky(r.code)}, ${deg(r.now)}, feels like ${deg(r.feels)}. Low ${deg(r.low)}, high ${deg(r.high)}.`}>
      <WeatherGlyph sky={skyOf(r.code)} day={r.day ?? (new Date().getHours() >= 6 && new Date().getHours() < 18)} />
      <span className="weather-now">{deg(r.now)}</span>
      <span className="weather-rest">
        <span>{sky(r.code)} · feels like {deg(r.feels)}</span>
        <span className="quiet">
          Low {deg(r.low)} · High {deg(r.high)}
          <a className="weather-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
        </span>
      </span>
    </div>
  );
}
