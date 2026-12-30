// One page per person, whatever the circle: Before you meet (on a day you're
// seeing them), who they are, open threads, gifts and the networking stage for
// people in the pipeline. Claude writes most of it
// from their check-ins; here they read, tick a thread, add a note or fix a field.

import { useEffect, useState } from "react";
import { DecisionCard } from "../components/DecisionCards";
import { GiftList } from "../components/Gifts";
import { NoteSheet, PersonSheet, ThreadSheet } from "../components/PersonSheets";
import { Collapsible, Icon, useToast } from "../components/ui";
import {
  addNote, loadPersonHistory, setPersonStage, setThreadDone, undo, type PersonHistory, type TodayData,
} from "../lib/data";
import { CLOSENESS, STAGES, type Thread } from "../lib/types";
import { Avatar } from "../components/Avatar";
import { useTalk } from "../components/Talk";
import { openLinkedIn } from "../lib/claude";
import { friendlyError } from "../lib/errors";
import {
  agoLabel, birthdayLabel, birthdaySoon, circleLabel, dayLabel, firstName, keepInTouchLine, meetingsToday, personLine,
} from "../lib/people";
import { clock } from "../lib/time";

export function PersonDetail(
  { id, data, reload, onBack, backLabel = "People" }: {
    id: string;
    data: TodayData;
    reload: () => void;
    onBack: () => void;
    backLabel?: string;
  },
) {
  const toast = useToast();
  const { here, talk } = useTalk();
  const [history, setHistory] = useState<PersonHistory | null>(null);
  const [sheet, setSheet] = useState<"edit" | "note" | "thread" | null>(null);
  const [editing, setEditing] = useState<Thread | null>(null);
  const [busy, setBusy] = useState(false);
  const p = data.everyone.find((x) => x.id === id);

  // The timeline reloads whenever the day's data does (a check-in, a tap, a live update).
  useEffect(() => {
    loadPersonHistory(id).then(setHistory).catch(() => setHistory({ interactions: [], closedThreads: [] }));
  }, [id, data]);

  if (!p) return <div className="empty">This person is gone. <button className="btn text" onClick={onBack}>Back</button></div>;

  const tz = data.profile.timezone;
  const meetings = meetingsToday(p, data);
  const threads = data.threads.filter((t) => t.person_id === p.id);
  const gifts = data.gifts.filter((g) => g.person_id === p.id);
  const drafts = data.drafts.filter((d) => d.person_id === p.id);
  const goal = data.goals.find((g) => g.id === p.goal_id);
  const bday = birthdaySoon(p, data);
  const interactions = history?.interactions ?? [];

  async function run(action: () => Promise<{ event_id: string }>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await action();
      reload();
      toast(done, { label: "Undo", run: () => undo(r.event_id).then(reload) });
    } catch (e) {
      toast(friendlyError(e, "Couldn't save"));
    } finally {
      setBusy(false);
    }
  }

  const askMomo = () => talk(`What should I know about ${p!.name.split(" ")[0]} before we meet?`);

  const threadRow = (t: Thread) => (
    <div key={t.id} className="item-row">
      <button className="item-check" aria-label={`Done: ${t.title}`} disabled={busy}
        onClick={() => run(() => setThreadDone(t.id, true), "Done")}>
        <span>{Icon.check}</span>
      </button>
      <button className="item-main" onClick={() => { setEditing(t); setSheet("thread"); }}>
        <span className="item-title">{t.title}</span>
        {t.due_on && <span className="item-line">{dayLabel(t.due_on, data.today)}</span>}
      </button>
    </div>
  );

  return (
    <>
      <button className="btn text" style={{ paddingLeft: 0 }} onClick={onBack}>{Icon.back}{backLabel}</button>
      <div className="person-head">
        <Avatar name={p.name} size={64} />
        <div style={{ minWidth: 0 }}>
          <h2 className="person-name">{p.name}</h2>
          {personLine(p) !== p.name && <div className="quiet">{personLine(p)}</div>}
          <div className="tiny quiet" style={{ marginTop: 2 }}>
            {[circleLabel(p), p.circle !== "family" && CLOSENESS.find((c) => c.value === p.closeness)?.label, p.country]
              .filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>

      {meetings.length > 0 && (
        <div className="mode-card meet-card">
          <div className="card-label">Before you meet</div>
          {meetings.map((e) => (
            <div key={e.id} className="card-title"><span>{e.display_title}</span><span className="small quiet">{clock(e.starts_at, tz)}</span></div>
          ))}
          {p.summary && <p className="small" style={{ margin: "8px 0 0" }}>{p.summary}</p>}
          {threads.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div className="tiny quiet">Ask about</div>
              <ul className="meet-list">{threads.slice(0, 3).map((t) => <li key={t.id}>{t.title}</li>)}</ul>
            </div>
          )}
          {interactions.slice(0, 2).map((x) => (
            <div key={x.id} className="small" style={{ marginTop: 8 }}>
              <span className="quiet">{agoLabel(x.occurred_on, data.today)}: </span>{x.text}
            </div>
          ))}
          {bday !== null && (
            <div className="small" style={{ marginTop: 8 }}>
              Birthday {bday === 0 ? "today" : `in ${bday} ${bday === 1 ? "day" : "days"}`}
            </div>
          )}
          <button className="btn" style={{ marginTop: 12 }} onClick={askMomo}>{here ? `Ask Momo about ${firstName(p)}` : <>Ask Claude about {firstName(p)}{Icon.external}</>}</button>
        </div>
      )}

      <div className="card-actions">
        <button className="btn" disabled={busy}
          onClick={() => run(() => addNote(p.id, "Talked today"), `Talked with ${firstName(p)} today`)}>Talked today</button>
        <button className="btn" onClick={() => setSheet("note")}>Add note</button>
        <button className="btn text" onClick={() => setSheet("edit")}>Edit</button>
      </div>

      <div className="section-label">Things to know</div>
      {p.summary
        ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{p.summary}</p>
        : <p className="small quiet" style={{ margin: 0 }}>Nothing yet. Tell Momo about {firstName(p)} and it fills this in.</p>}
      <dl className="facts">
        {(p.met_at || p.met_on) && <Fact label="How you met" value={[p.met_at, p.met_on && dayLabel(p.met_on, data.today)].filter(Boolean).join(" · ")} />}
        {p.birthday && (
          <Fact label="Birthday" value={`${birthdayLabel(p.birthday)}${bday !== null ? ` · ${bday === 0 ? "today" : `in ${bday} ${bday === 1 ? "day" : "days"}`}` : ""}`} />
        )}
        {p.circle !== "family" && <Fact label="Keep in touch" value={keepInTouchLine(p, data)} />}
        {p.email && <Fact label="Email" value={<a href={`mailto:${p.email}`}>{p.email}</a>} />}
        {p.phone && <Fact label="Phone" value={<a href={`tel:${p.phone}`}>{p.phone}</a>} />}
      </dl>
      {p.profile_url && (
        <button className="btn text" style={{ paddingLeft: 0 }} onClick={() => openLinkedIn(p.profile_url)}>Profile on LinkedIn ↗</button>
      )}

      <div className="section-label">Threads</div>
      {threads.length > 0 && <div className="item-list">{threads.map(threadRow)}</div>}
      {threads.length === 0 && <p className="small quiet" style={{ margin: 0 }}>Nothing open. Things they mention land here.</p>}
      <button className="btn text" style={{ paddingLeft: 0, marginTop: 4 }} onClick={() => { setEditing(null); setSheet("thread"); }}>
        + Add a thread
      </button>
      {history && history.closedThreads.length > 0 && (
        <Collapsible label={`Done · ${history.closedThreads.length}`}>
          {history.closedThreads.map((t) => (
            <button key={t.id} className="row" onClick={() => run(() => setThreadDone(t.id, false), "Reopened")}>
              <div className="row-main"><div className="row-title quiet">{t.title}</div></div>
              <span className="tiny quiet">Reopen</span>
            </button>
          ))}
        </Collapsible>
      )}

      {p.circle === "network" && (
        <>
          {p.why_relevant && (
            <>
              <div className="section-label">Why reach out</div>
              <div>{p.why_relevant}</div>
              {goal && <div className="small quiet" style={{ marginTop: 4 }}>Serves: {goal.title}</div>}
            </>
          )}
          <div className="section-label">Stage</div>
          <div className="stack" role="radiogroup" aria-label="Stage">
            {STAGES.map((s, i) => (
              <button key={s.value} role="radio" aria-checked={p.stage === s.value} className="row" disabled={busy}
                onClick={() => s.value !== p.stage && run(() => setPersonStage(p.id, s.value), "Stage updated")}
                style={{ padding: "8px 0", marginTop: 0 }}>
                <span className="stage-dot" data-on={i <= STAGES.findIndex((x) => x.value === p.stage) || undefined} />
                <span className="row-main" style={{ fontWeight: p.stage === s.value ? 650 : 400 }}>{s.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {drafts.length > 0 && (
        <>
          <div className="section-label">Draft</div>
          <div className="stack">
            {drafts.map((d) => (
              <DecisionCard key={d.id}
                decision={d.status === "approved" ? { kind: "sent-check", id: d.id, draft: d } : { kind: "draft", id: d.id, draft: d }}
                data={data} reload={reload} />
            ))}
          </div>
        </>
      )}

      <div className="section-label">Gifts</div>
      <GiftList gifts={gifts} reload={reload} addFor={{ personId: p.id, name: p.name }}
        empty="No gift ideas yet. Add one here, or mention it at your check-in." />


      {sheet === "edit" && <PersonSheet person={p} onClose={() => setSheet(null)} onSaved={reload} />}
      {sheet === "note" && <NoteSheet person={p} today={data.today} onClose={() => setSheet(null)} onSaved={reload} />}
      {sheet === "thread" && (
        <ThreadSheet person={p} thread={editing} onClose={() => { setSheet(null); setEditing(null); }} onSaved={reload} />
      )}
    </>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
