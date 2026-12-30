// Gifts, one person at a time. A row of faces to pick from (family and friends,
// anyone with ideas, and Other for the house), then that person's gifts as a wishlist
// (after Magic UI's Bento Grid, MIT): a tile per gift with a status chip and a link chip,
// and a quick "+ Add a gift". A gift is an idea, then bought; given gifts drop off.

import { useState } from "react";
import type { TodayData } from "../lib/data";
import { setGiftStatus, undo } from "../lib/data";
import { dayLabel } from "../lib/people";
import { addDays } from "../lib/time";
import type { Gift, Person } from "../lib/types";
import { friendlyError } from "../lib/errors";
import { Avatar, tint } from "./Avatar";
import { AddGiftSheet, host, webLink } from "./Gifts";
import { Sheet, useToast } from "./ui";

const GIFT_ICON = "M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z";
const BAG_ICON = "M6 7h12l1 14H5zM9 7a3 3 0 0 1 6 0M9 13l2 2 4-4";
const OTHER = "other";

export function Wishlist({ data, reload, onOpen }: { data: TodayData; reload: () => void; onOpen: (id: string) => void }) {
  const toast = useToast();
  const [picked, setPicked] = useState<Gift | null>(null);
  const [adding, setAdding] = useState(false);
  const open = data.gifts.filter((g) => g.status !== "given");
  const ideasFor = (id: string | null) => open.filter((g) => g.person_id === id);
  const bday = (p: Person) => data.status[p.id]?.birthday_in_days ?? null;

  // Who to choose from: family and friends, plus anyone who already has an idea.
  // Soonest birthday (within 60 days) first, then whoever has ideas, then by name.
  const people = data.everyone
    .filter((p) => p.circle === "family" || p.circle === "friend" || ideasFor(p.id).length > 0)
    .sort((a, b) => {
      const ba = bday(a), bb = bday(b);
      const soonA = ba !== null && ba <= 60 ? ba : 999, soonB = bb !== null && bb <= 60 ? bb : 999;
      if (soonA !== soonB) return soonA - soonB;
      const ia = ideasFor(a.id).length > 0 ? 0 : 1, ib = ideasFor(b.id).length > 0 ? 0 : 1;
      return ia - ib || a.name.localeCompare(b.name);
    });
  const [sel, setSel] = useState<string>(() => people[0]?.id ?? OTHER);
  const person = sel === OTHER ? null : people.find((p) => p.id === sel) ?? null;
  const gifts = ideasFor(person?.id ?? null).sort((a, b) => Number(b.status === "bought") - Number(a.status === "bought"));
  const name = person ? person.name.split(" ")[0] : "Other";
  const days = person ? bday(person) : null;

  async function move(g: Gift, status: Gift["status"]) {
    setPicked(null);
    try {
      const r = await setGiftStatus(g.id, status);
      reload();
      toast(status === "bought" ? "Bought" : "Back to ideas", { label: "Undo", run: () => undo(r.event_id).then(reload) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    }
  }

  return (
    <>
      <h2 className="wish-title">The <span className="serif">wishlist</span></h2>

      <div className="gift-people" role="tablist" aria-label="Whose gifts">
        {people.map((p) => {
          const n = ideasFor(p.id).length;
          return (
            <button key={p.id} role="tab" aria-selected={sel === p.id} className="gift-person" onClick={() => setSel(p.id)}
              aria-label={`${p.name}${n ? `, ${n} ${n === 1 ? "gift" : "gifts"}` : ""}`}>
              <Avatar name={p.name} size={48} />
              <span className="gift-person-name">{p.name.split(" ")[0]}</span>
              {n > 0 && <span className="gift-person-count" aria-hidden>{n}</span>}
            </button>
          );
        })}
        <button role="tab" aria-selected={sel === OTHER} className="gift-person" onClick={() => setSel(OTHER)}>
          <span className="gift-other" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
              strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
          </span>
          <span className="gift-person-name">Other</span>
          {ideasFor(null).length > 0 && <span className="gift-person-count" aria-hidden>{ideasFor(null).length}</span>}
        </button>
      </div>

      <div className="gift-for-head">
        <div>
          <div className="gift-for-name">
            {person ? <>{name}'s <span className="serif">gifts</span></> : <>For the <span className="serif">house</span></>}
          </div>
          <div className="small quiet">
            {person
              ? days !== null && days <= 60
                ? `Birthday ${days === 0 ? "today" : `${dayLabel(addDays(data.today, days), data.today)} · in ${days} ${days === 1 ? "day" : "days"}`}`
                : `${gifts.length || "No"} ${gifts.length === 1 ? "idea" : "ideas"}`
              : "Or for several people"}
          </div>
        </div>
        {person && <button className="btn text tiny" onClick={() => onOpen(person.id)}>Profile</button>}
      </div>

      {gifts.length > 0
        ? (
          <div className="bento">
            {gifts.map((g) => (
              <button key={g.id} className="bento-tile" onClick={() => setPicked(g)}>
                <GiftTile gift={g} person={person} size={40} />
                <span className="bento-tile-title">{g.title}</span>
                {g.notes && <span className="bento-tile-for">{g.notes}</span>}
                <span className="bento-chips">
                  <span className={`bento-chip${g.status === "bought" ? " bought" : ""}`}>{g.status === "bought" ? "Bought" : "Idea"}</span>
                  {g.link && <span className="bento-chip link">{host(g.link)}</span>}
                </span>
              </button>
            ))}
          </div>
        )
        : <p className="small quiet" style={{ margin: "4px 0 0" }}>No ideas for {person ? name : "the house"} yet.</p>}

      <button className="btn block" style={{ marginTop: 14 }} onClick={() => setAdding(true)}>+ Add a gift{person ? ` for ${name}` : ""}</button>

      {adding && (
        <AddGiftSheet personId={person?.id ?? null} name={person ? person.name : "the house"}
          onClose={() => setAdding(false)} onSaved={reload} />
      )}

      {picked && (
        <Sheet label="Gift" onClose={() => setPicked(null)}>
          <h2>{picked.title}</h2>
          <div className="sub">{person ? `For ${name}` : "For the house"}</div>
          {picked.notes && <p className="task-notes">{picked.notes}</p>}
          {picked.link && (
            <p style={{ marginTop: 8 }}><a href={webLink(picked.link)} target="_blank" rel="noreferrer">{host(picked.link)}</a></p>
          )}
          <div className="card-actions" style={{ marginTop: 16 }}>
            {picked.status === "idea"
              ? <button className="btn primary" onClick={() => move(picked, "bought")}>Bought</button>
              : <button className="btn" onClick={() => move(picked, "idea")}>Back to ideas</button>}
          </div>
        </Sheet>
      )}
    </>
  );
}

function GiftTile({ gift, person, size }: { gift: Gift; person: Person | null; size: number }) {
  const [bg, fg] = tint(person?.name ?? "house");
  return (
    <span className="gift-tile" style={{ width: size, height: size, background: bg, color: fg }} aria-hidden="true">
      <svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round"><path d={gift.status === "bought" ? BAG_ICON : GIFT_ICON} /></svg>
    </span>
  );
}
