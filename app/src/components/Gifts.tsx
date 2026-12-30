// A person's gifts (or Other's): an idea, then bought. Given gifts are no longer shown.
// Gift ideas come from their check-ins and notes; here they look them up and tap.

import { useState } from "react";
import { Icon, Sheet, useToast } from "./ui";
import { addGift, deleteGift, setGiftStatus, undo } from "../lib/data";
import type { Gift } from "../lib/types";
import { friendlyError } from "../lib/errors";

export function GiftList(
  { gifts, reload, empty = "No gift ideas yet.", addFor }: {
    gifts: Gift[];
    reload: () => void;
    empty?: string;
    /** Shows "+ Add a gift" for this person (null id = Other). */
    addFor?: { personId: string | null; name: string };
  },
) {
  const toast = useToast();
  const [picked, setPicked] = useState<Gift | null>(null);
  const [adding, setAdding] = useState(false);
  const ideas = gifts.filter((g) => g.status === "idea");
  const bought = gifts.filter((g) => g.status === "bought");

  async function move(g: Gift, status: Gift["status"]) {
    setPicked(null);
    try {
      const r = await setGiftStatus(g.id, status);
      reload();
      toast(status === "bought" ? "Bought" : "Back to ideas",
        { label: "Undo", run: () => undo(r.event_id).then(reload) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    }
  }

  const row = (g: Gift) => (
    <button key={g.id} className="row" onClick={() => setPicked(g)}>
      <div className="row-main">
        <div className="row-title">{g.title}</div>
        {(g.notes || g.link) && <div className="row-sub one-line">{g.notes ?? host(g.link!)}</div>}
      </div>
      {g.status === "bought" && <span className="small quiet">Bought</span>}
      <span className="chev">{Icon.chev}</span>
    </button>
  );

  return (
    <>
      {ideas.length + bought.length === 0 && <p className="small quiet" style={{ marginTop: 0 }}>{empty}</p>}
      {bought.map(row)}
      {ideas.map(row)}
      {addFor && (
        <button className="btn text" style={{ paddingLeft: 0, marginTop: 4 }} onClick={() => setAdding(true)}>+ Add a gift</button>
      )}
      {adding && addFor && <AddGiftSheet {...addFor} onClose={() => setAdding(false)} onSaved={reload} />}

      {picked && (
        <Sheet label="Gift" onClose={() => setPicked(null)}>
          <h2>{picked.title}</h2>
          {picked.notes && <p className="task-notes">{picked.notes}</p>}
          {picked.link && (
            <p style={{ marginTop: 8 }}>
              <a href={webLink(picked.link)} target="_blank" rel="noreferrer">{host(picked.link)}</a>
            </p>
          )}
          <div className="card-actions" style={{ marginTop: 16 }}>
            {picked.status === "idea" && <button className="btn primary" onClick={() => move(picked, "bought")}>Bought</button>}
            {picked.status === "bought" && <button className="btn" onClick={() => move(picked, "idea")}>Back to ideas</button>}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** A gift idea in one field, with an optional link and note. */
export function AddGiftSheet(
  { personId, name, onClose, onSaved }: { personId: string | null; name: string; onClose: () => void; onSaved: () => void },
) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const id = await addGift(personId, title.trim(), link.trim() ? webLink(link) : null, notes.trim() || null);
      onSaved();
      onClose();
      toast("Gift idea added", { label: "Undo", run: () => deleteGift(id).then(onSaved) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet label={`Gift for ${name}`} onClose={onClose}>
      <h2>Gift for {name.split(" ")[0]}</h2>
      <input className="field" autoFocus value={title} onChange={(e) => setTitle(e.target.value)}
        aria-label="Gift" placeholder="Goyard bag, a cooking class…"
        onKeyDown={(e) => { if (e.key === "Enter" && title.trim() && !busy) save(); }} />
      <label className="lbl" htmlFor="g-link">Link (optional)</label>
      <input id="g-link" className="field" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)}
        placeholder="https://" />
      <label className="lbl" htmlFor="g-notes">Note (optional)</label>
      <input id="g-notes" className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Size M, the green one" />
      <button className="btn primary block" style={{ marginTop: 16 }} disabled={busy || !title.trim()} onClick={save}>
        {busy ? "Saving…" : "Add gift"}
      </button>
    </Sheet>
  );
}

/** "2 ideas · 1 bought" */
export function giftCount(gifts: Gift[]): string {
  const ideas = gifts.filter((g) => g.status === "idea").length;
  const bought = gifts.filter((g) => g.status === "bought").length;
  return [ideas && `${ideas} ${ideas === 1 ? "idea" : "ideas"}`, bought && `${bought} bought`].filter(Boolean).join(" · ");
}

/** A link as typed, made into a real one: "example.com/bag" → "https://example.com/bag". */
export function webLink(link: string): string {
  const l = link.trim();
  return /^https?:\/\//i.test(l) ? l : `https://${l.replace(/^\/+/, "")}`;
}

/** A link shown as its site: "example.com" */
export function host(link: string): string {
  try {
    return new URL(webLink(link)).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
}
