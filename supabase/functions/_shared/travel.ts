// Smart travel time: find an event's address and the public transit time from
// home with Google Places (Text Search) and Routes (TRANSIT). Needs
// GOOGLE_MAPS_API_KEY; without it nothing happens and the default estimate
// stays. Each event is looked up once per change of location or start time.

import { check, db, type Row } from "./db.ts";

const KEY = () => Deno.env.get("GOOGLE_MAPS_API_KEY");

export const travelEnabled = () => !!KEY();

/** `near` is their home, so "the dentist" means one in their city. */
async function findPlace(query: string, near?: { lat: number; lng: number }): Promise<{ address: string; lat: number; lng: number } | null> {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Goog-Api-Key": KEY()!,
      "X-Goog-FieldMask": "places.formattedAddress,places.location",
    },
    body: JSON.stringify({
      textQuery: query,
      ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 40000 } } } : {}),
      maxResultCount: 1,
    }),
  });
  if (!res.ok) throw new Error(`Places ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const place = (await res.json()).places?.[0];
  if (!place) return null;
  return { address: place.formattedAddress, lat: place.location.latitude, lng: place.location.longitude };
}

/** Transit minutes from origin to destination, arriving by `arriveBy`. */
async function transitMinutes(origin: string, destination: { lat: number; lng: number }, arriveBy: Date) {
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Goog-Api-Key": KEY()!,
      "X-Goog-FieldMask": "routes.duration",
    },
    body: JSON.stringify({
      origin: { address: origin },
      destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
      travelMode: "TRANSIT",
      // Past times are refused; for an event already under way, ask about now.
      ...(arriveBy.getTime() > Date.now() + 60_000 ? { arrivalTime: arriveBy.toISOString() } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Routes ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const duration = (await res.json()).routes?.[0]?.duration as string | undefined; // "1834s"
  return duration ? Math.ceil(Number(duration.replace("s", "")) / 60) : null;
}

/** Looks up one event; records the result or the reason it failed. */
export async function lookupTravel(eventId: string): Promise<Row | null> {
  if (!travelEnabled()) return null;
  const e = check(await db.from("events").select().eq("id", eventId).maybeSingle()) as Row | null;
  if (!e || !e.location || e.all_day || e.status !== "confirmed") return null;

  // Online meetings and events at a saved place need no lookup (the place wins).
  const schedule = check(await db.from("event_schedule").select("travel_source").eq("id", eventId).maybeSingle()) as Row | null;
  if (/(zoom\.us|meet\.google|teams\.microsoft|webex|https?:\/\/)/i.test(String(e.location)) ||
    ["place", "manual"].includes(String(schedule?.travel_source))) {
    check(await db.from("events").update({ travel_lookup_at: new Date().toISOString() }).eq("id", eventId));
    return null;
  }

  const [homePlace, profile] = await Promise.all([
    db.from("places").select("address").ilike("name", "home").not("address", "is", null).limit(1),
    db.from("profile").select("arrive_early_minutes").eq("id", 1).single(),
  ]);
  const homeAddress = (check(homePlace) as Row[])[0]?.address as string | undefined;
  const update: Row = { travel_lookup_at: new Date().toISOString(), travel_lookup_error: null };
  try {
    if (!homeAddress) throw new Error("No Home place with an address (Settings → Places)");
    const home = await findPlace(homeAddress);
    const place = await findPlace(String(e.location), home ?? undefined);
    if (!place) throw new Error(`Couldn't find "${e.location}"`);
    update.address = place.address;
    const early = Number((check(profile) as Row).arrive_early_minutes ?? 20);
    const arriveBy = new Date(Date.parse(e.starts_at as string) - early * 60_000);
    update.transit_minutes = await transitMinutes(homeAddress, place, arriveBy);
  } catch (err) {
    update.travel_lookup_error = (err as Error).message.slice(0, 300);
  }
  // Only fills lookup columns, so the reset trigger doesn't fire.
  check(await db.from("events").update(update).eq("id", eventId));
  return update;
}

/** Up to `limit` upcoming located events still waiting for a lookup. */
export async function lookupPending(limit = 5): Promise<number> {
  if (!travelEnabled()) return 0;
  const pending = check(
    await db.from("events").select("id").eq("status", "confirmed").eq("all_day", false)
      .not("location", "is", null).is("travel_lookup_at", null)
      .gte("starts_at", new Date(Date.now() - 3600_000).toISOString())
      .lte("starts_at", new Date(Date.now() + 30 * 86_400_000).toISOString())
      .order("starts_at").limit(limit),
  ) as Row[];
  for (const p of pending) await lookupTravel(p.id as string);
  return pending.length;
}
