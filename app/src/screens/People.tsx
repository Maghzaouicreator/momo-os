// People: everyone they know in one place. Everyone, with
// search and circles; Networking, the outreach pipeline (moved from Growth);
// Gifts, ideas across people. Each person opens on one page.

import { useState } from "react";
import { Collapsible, Icon } from "../components/ui";
import { GiftList } from "../components/Gifts";
import { NetworkBoard } from "../components/NetworkBoard";
import { PostPanel } from "../components/PostCards";
import { PersonSheet } from "../components/PersonSheets";
import { Wishlist } from "../components/Wishlist";
import { CommandBar } from "../components/CommandBar";
import { Avatar } from "../components/Avatar";
import { ComingUp, Faces, KeepClose } from "../components/PeopleViz";
import type { TodayData } from "../lib/data";
import type { Circle, Person } from "../lib/types";
import { CIRCLES } from "../lib/types";
import { birthdaySoon, dayLabel, matchesSearch, personLine } from "../lib/people";
import { addDays } from "../lib/time";

type View = "everyone" | "networking" | "gifts";
const CLOSENESS_ORDER = { inner: 0, close: 1, known: 2 };

export function People(
  { data, reload, onOpenPerson }: {
    data: TodayData;
    reload: () => void;
    onOpenPerson: (id: string) => void;
    wide?: boolean;
  },
) {
  const [view, setView] = useState<View>("everyone");
  const [query, setQuery] = useState("");
  const [circle, setCircle] = useState<Circle | null>(null);
  const [adding, setAdding] = useState(false);
  const [other, setOther] = useState(false);

  if (other) {
    return (
      <>
        <button className="btn text" style={{ paddingLeft: 0 }} onClick={() => setOther(false)}>{Icon.back}Gifts</button>
        <h2 className="person-name">Other</h2>
        <div className="quiet" style={{ marginBottom: 12 }}>For the house, or for several people</div>
        <GiftList gifts={data.gifts.filter((g) => g.person_id === null)} reload={reload} />
      </>
    );
  }

  return (
    <>
      <div className="segmented" role="tablist" aria-label="People view">
        <button role="tab" aria-selected={view === "everyone"} onClick={() => setView("everyone")}>Everyone</button>
        <button role="tab" aria-selected={view === "networking"} onClick={() => setView("networking")}>Networking</button>
        <button role="tab" aria-selected={view === "gifts"} onClick={() => setView("gifts")}>Gifts</button>
      </div>

      {view === "everyone" && (
        <Everyone data={data} reload={reload} query={query} setQuery={setQuery} circle={circle} setCircle={setCircle}
          onOpen={onOpenPerson} onAdd={() => setAdding(true)} />
      )}
      {view === "networking" && (
        <>
          <NetworkBoard data={data} reload={reload} onOpen={onOpenPerson} />
          {/* LinkedIn posts: the month's post always lives here, after the pipeline. */}
          <PostPanel data={data} reload={reload} />
        </>
      )}
      {view === "gifts" && <Wishlist data={data} reload={reload} onOpen={onOpenPerson} />}

      {adding && (
        <PersonSheet person={null} onClose={() => setAdding(false)} onSaved={reload}
          onCreated={(id) => onOpenPerson(id)} />
      )}
    </>
  );
}

function Everyone(
  { data, reload, query, circle, setCircle, onOpen, onAdd }: {
    data: TodayData;
    reload: () => void;
    query: string;
    setQuery: (q: string) => void;
    circle: Circle | null;
    setCircle: (c: Circle | null) => void;
    onOpen: (id: string) => void;
    onAdd: () => void;
  },
) {
  if (data.everyone.length === 0) {
    return (
      <div className="empty">
        No one yet. Tell Claude about the people in your life, or add someone here.
        <div><button className="btn" style={{ marginTop: 12 }} onClick={onAdd}>Add someone</button></div>
      </div>
    );
  }

  const byCloseness = (a: Person, b: Person) =>
    CLOSENESS_ORDER[a.closeness] - CLOSENESS_ORDER[b.closeness] || a.name.localeCompare(b.name);
  const found = data.everyone.filter((p) => (!circle || p.circle === circle) && matchesSearch(p, query));

  // A birthday close by, else the next dated thread, else when they last talked.
  const meta = (p: Person) => {
    const b = birthdaySoon(p, data);
    if (b !== null && b <= 7) return `Birthday ${b === 0 ? "today" : dayLabel(data.status[p.id].next_birthday!, data.today)}`;
    const week = addDays(data.today, 7);
    const t = data.threads.find((x) => x.person_id === p.id && x.due_on && x.due_on >= data.today && x.due_on <= week);
    if (t) return dayLabel(t.due_on!, data.today);
    return "";
  };
  const row = (p: Person) => (
    <button key={p.id} className="row" onClick={() => onOpen(p.id)}>
      <Avatar name={p.name} size={36} due={(data.status[p.id]?.overdue_days ?? 0) > 0} />
      <div className="row-main">
        <div className="row-title">{p.name}</div>
        <div className="row-sub one-line">{personLine(p)}</div>
      </div>
      <span className="small quiet">{meta(p)}</span>
      <span className="chev">{Icon.chev}</span>
    </button>
  );

  return (
    <>
      {!query.trim() && !circle && <KeepClose data={data} />}
      <div className="search-row">
        <div style={{ flex: 1, minWidth: 0 }}>
          <CommandBar data={data} reload={reload} onOpenPerson={onOpen} placeholder="Find, or log a catch-up" />
        </div>
        <button className="btn" style={{ marginBottom: 12 }} onClick={onAdd}>Add</button>
      </div>
      <div className="chips" style={{ margin: "8px 0 4px" }}>
        <button className="chip" aria-pressed={circle === null} onClick={() => setCircle(null)}>All {data.everyone.length}</button>
        {CIRCLES.map((c) => {
          const n = data.everyone.filter((p) => p.circle === c.value).length;
          if (!n) return null;
          return (
            <button key={c.value} className="chip" aria-pressed={circle === c.value}
              onClick={() => setCircle(circle === c.value ? null : c.value)}>{c.plural} {n}</button>
          );
        })}
      </div>

      {found.length === 0 && <div className="empty">No one matches “{query}”. Claude can search what you've told it too.</div>}

      {/* A search or a circle: one list. Otherwise grouped by circle, closest first. */}
      {!query.trim() && !circle && (
        <>
          <ComingUp data={data} onOpen={onOpen} />
          {data.everyone.some((p) => p.circle === "family" || p.circle === "friend") && (
            <>
              <div className="section-label section-count"><span>Family &amp; friends</span><span>ring: time to reach out</span></div>
              <Faces data={data} circles={["family", "friend"]} onOpen={onOpen} />
            </>
          )}
        </>
      )}
      {(query.trim() || circle) ? [...found].sort(byCloseness).map(row) : CIRCLES.filter((c) => c.value !== "family" && c.value !== "friend").map((c) => {
        const list = found.filter((p) => p.circle === c.value).sort(byCloseness);
        if (!list.length) return null;
        // The pipeline can be long: the first few, the rest folded.
        const cut = c.value === "network" ? 5 : list.length;
        return (
          <div key={c.value}>
            <div className="section-label">{c.plural}</div>
            {list.slice(0, cut).map(row)}
            {list.length > cut && <Collapsible label={`All ${list.length}`}>{list.slice(cut).map(row)}</Collapsible>}
          </div>
        );
      })}
    </>
  );
}

