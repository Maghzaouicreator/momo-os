import { useState } from "react";
import { check, supabase } from "../lib/supabase";
import type { Place, Profile } from "../lib/types";
import { Icon, Sheet, useToast } from "./ui";
import { friendlyError } from "../lib/errors";

/** Places (minutes from home) and how early to arrive: the inputs to every leave-by time. */
export function PlacesSettings(
  { places, profile, onSaved }: { places: Place[]; profile: Profile; onSaved: () => void },
) {
  const toast = useToast();
  const [editing, setEditing] = useState<Place | "new" | null>(null);
  const [early, setEarly] = useState(String(profile.arrive_early_minutes));
  const [fallback, setFallback] = useState(String(profile.default_travel_minutes));

  async function saveProfile(field: "arrive_early_minutes" | "default_travel_minutes", value: string) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n === profile[field]) return;
    try {
      check(await supabase.from("profile").update({ [field]: Math.round(n) }).eq("id", 1));
      onSaved();
      toast("Saved");
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    }
  }

  return (
    <>
      <div className="section-label">Places</div>
      <p className="small quiet" style={{ marginTop: 0 }}>
        Minutes from home to each place. Events at a saved place get a leave-by time.
      </p>
      {places.map((p) => (
        <button key={p.id} className="row" onClick={() => setEditing(p)}>
          <div className="row-main">
            <div className="row-title">{p.name}</div>
            {p.address && <div className="row-sub">{p.address}</div>}
          </div>
          <span className="small">{p.travel_minutes === 0 ? "home" : `${p.travel_minutes} min`}</span>
          <span className="chev">{Icon.chev}</span>
        </button>
      ))}
      <button className="btn block" style={{ marginTop: 8 }} onClick={() => setEditing("new")}>+ Add a place</button>

      <div style={{ display: "flex", gap: 8 }}>
        <div style={{ flex: 1 }}>
          <label className="lbl" htmlFor="early">Arrive early by (min)</label>
          <input id="early" className="field" type="number" min={0} max={60} inputMode="numeric" value={early}
            onChange={(e) => setEarly(e.target.value)} onBlur={() => saveProfile("arrive_early_minutes", early)} />
        </div>
        <div style={{ flex: 1 }}>
          <label className="lbl" htmlFor="fallback">Unknown places (min)</label>
          <input id="fallback" className="field" type="number" min={0} max={240} inputMode="numeric" value={fallback}
            onChange={(e) => setFallback(e.target.value)} onBlur={() => saveProfile("default_travel_minutes", fallback)} />
        </div>
      </div>

      {editing && (
        <PlaceSheet place={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={onSaved} />
      )}
    </>
  );
}

function PlaceSheet({ place, onClose, onSaved }: { place: Place | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(place?.name ?? "");
  const [address, setAddress] = useState(place?.address ?? "");
  const [minutes, setMinutes] = useState(place ? String(place.travel_minutes) : "");
  const valid = name.trim() && minutes !== "" && Number(minutes) >= 0;

  async function save() {
    const row = { name: name.trim(), address: address.trim() || null, travel_minutes: Math.round(Number(minutes)) };
    try {
      check(place
        ? await supabase.from("places").update(row).eq("id", place.id)
        : await supabase.from("places").insert(row));
      onSaved();
      onClose();
      toast(place ? "Place updated" : "Place added");
    } catch (e) {
      toast(e instanceof Error && /duplicate/.test(e.message) ? "You already have a place with that name" : "Couldn't save");
    }
  }

  async function remove() {
    if (!place) return;
    check(await supabase.from("places").delete().eq("id", place.id));
    onSaved();
    onClose();
    toast(`Removed ${place.name}`);
  }

  return (
    <Sheet label={place ? "Edit place" : "New place"} onClose={onClose}>
      <h2>{place ? place.name : "New place"}</h2>
      <label className="lbl" htmlFor="pl-name">Name</label>
      <input id="pl-name" className="field" value={name} placeholder="Office" onChange={(e) => setName(e.target.value)} />
      <label className="lbl" htmlFor="pl-address">Address (optional, helps matching)</label>
      <input id="pl-address" className="field" value={address} onChange={(e) => setAddress(e.target.value)} />
      <label className="lbl" htmlFor="pl-min">Minutes from home (0 for home)</label>
      <input id="pl-min" className="field" type="number" min={0} inputMode="numeric" value={minutes}
        onChange={(e) => setMinutes(e.target.value)} />
      <button className="btn primary block" style={{ marginTop: 16 }} disabled={!valid} onClick={save}>Save</button>
      {place && <button className="btn text block" style={{ marginTop: 8 }} onClick={remove}>Remove this place</button>}
    </Sheet>
  );
}
