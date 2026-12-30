// Decision cards: the system prepared it, they decide. Every one carries a
// "Why:" line. Approve · Edit · Reject for drafts; Commit · Pass for learning
// picks; Yes · Not yet for "Did you send it?"; Schedule today · Not now for a
// someday to-do on a light day. LinkedIn post ideas, "Post about …?" and post drafts
// are in PostCards.

import { useState } from "react";
import type { TodayData } from "../lib/data";
import { acceptPlacement, confirmSent, confirmSentText, declinePlacement, decideResource, rejectDraft, scheduleTask, undo, updateTask } from "../lib/data";
import type { Draft, Resource, Task } from "../lib/types";
import { addDays, atLocal, dueLabel } from "../lib/time";
import { firstStepOf, hasHelp, liveProposal, nudgeOf } from "../lib/stuck";
import { promptFor } from "./StuckCard";
import { approveAndOpen, DraftEditor, isNote, NOTE_MAX } from "./DraftEditor";
import { Sheet, useToast } from "./ui";
import { mask } from "../lib/privacy";
import { isWatchItem } from "../lib/watch";
import { friendlyError } from "../lib/errors";
import { postDecisions, type PostDecision } from "../lib/posts";
import { PostCard } from "./PostCards";

export type Decision =
  | { kind: "draft"; id: string; draft: Draft }
  | { kind: "sent-check"; id: string; draft: Draft }
  | { kind: "resource"; id: string; resource: Resource }
  | { kind: "someday"; id: string; task: Task; said: string | null }
  | { kind: "placement"; id: string; task: Task }
  | PostDecision<Draft>;

/** Decisions waiting, oldest first: send checks, then drafts, then learning picks. */
export function pendingDecisions(data: TodayData): Decision[] {
  const s = data.briefToday?.suggestion;
  const task = s && data.tasks.find((t) => t.id === s.task_id);
  const snoozed = task?.snoozed_until && Date.parse(task.snoozed_until) > Date.now();
  const someday: Decision[] = task && task.status === "open" && !task.due_at && !snoozed
    ? [{ kind: "someday", id: task.id, task, said: s!.said }]
    : [];
  return [
    ...someday,
    ...data.drafts.filter((d) => d.status === "approved").map((d): Decision => ({ kind: "sent-check", id: d.id, draft: d })),
    // A weekly batch is released about one a day.
    ...data.drafts.filter((d) => d.status === "pending" && (!d.release_at || Date.parse(d.release_at) <= Date.now()))
      .map((d): Decision => ({ kind: "draft", id: d.id, draft: d })),
    // Placements Claude proposed for a free slot: they accept, move or say not now.
    ...data.tasks.filter((t) => liveProposal(t)).map((t): Decision => ({ kind: "placement", id: t.id, task: t })),
    // LinkedIn posts: "Post about …?", a draft that's new or near its post days, then the week's ideas.
    ...postDecisions(data.posts, { today: data.today, tz: data.profile.timezone, now: Date.now() }),
    // Talks and articles to look at are not decisions: they live in Growth's Suggested row.
    ...data.resources.filter((r) => r.status === "suggested" && !isWatchItem(r)).map((r): Decision => ({ kind: "resource", id: r.id, resource: r })),
  ];
}

const COST: Record<string, string> = {
  free: "Free",
  included: "Included in your plan",
  employer: "Your employer may pay: ask first",
  paid: "Paid",
};
const RECOGNITION: Record<string, string> = {
  certificate: "Certificate",
  credential: "Recognised credential",
  well_known: "Well known on a resume",
  none: "",
};

export function DecisionCard({ decision, data, reload }: { decision: Decision; data: TodayData; reload: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [pasting, setPasting] = useState<string | null>(null); // final text they sent, when it changed
  const fail = (e: unknown) => toast(friendlyError(e, "Something went wrong"));

  if (decision.kind === "post-idea" || decision.kind === "post-ask" || decision.kind === "post-draft") {
    return <PostCard decision={decision} data={data} reload={reload} />;
  }

  if (decision.kind === "placement") {
    const t = decision.task;
    const tz = data.profile.timezone;
    const hidden = t.is_private; // a private to-do shows only its neutral label
    const nudge = hidden ? null : nudgeOf(t);
    return (
      <div className="card">
        <div className="card-label">Placed for you · {dueLabel(t.proposed_slot!, tz)}</div>
        <div className="card-title"><span>{t.display_title}</span></div>
        {nudge && <div className="card-line">{nudge}</div>}
        {!hidden && <div className="card-line"><b>First step:</b> {firstStepOf(t)}</div>}
        {!hidden && hasHelp(t) && <div className="card-line quiet">Claude can help with this one.</div>}
        <div className="card-actions">
          <button className="btn primary" onClick={async () => {
            try {
              const r = await acceptPlacement(t.id);
              reload();
              toast("On your list", { label: "Undo", run: () => undo(r.event_id).then(reload) });
            } catch (e) { fail(e); }
          }}>Accept</button>
          {!hidden && hasHelp(t) && (
            <button className="btn" onClick={async () => {
              try { await navigator.clipboard.writeText(promptFor(t)); toast("Copied. Paste it into Claude."); }
              catch { toast("Couldn't copy"); }
            }}>Copy for Claude</button>
          )}
          <button className="btn text" onClick={async () => {
            try {
              const r = await declinePlacement(t.id);
              reload();
              toast("Not now", { label: "Undo", run: () => undo(r.event_id).then(reload) });
            } catch (e) { fail(e); }
          }}>Not now</button>
        </div>
      </div>
    );
  }

  if (decision.kind === "draft" || decision.kind === "sent-check") {
    const d = decision.draft;
    const person = data.everyone.find((p) => p.id === d.person_id);
    const who = person ? person.name : "someone";

    if (decision.kind === "sent-check") {
      return (
        <div className="card">
          <div className="card-title"><span>Did you send it to {who}?</span></div>
          <div className="card-actions">
            <button className="btn primary" onClick={async () => {
              try {
                const r = await confirmSent(d.id, true);
                reload();
                toast(`${who} moved to Sent`, { label: "Undo", run: () => undo(r.event_id).then(reload) });
              } catch (e) { fail(e); }
            }}>Yes, sent</button>
            <button className="btn" onClick={async () => {
              try {
                await confirmSent(d.id, false);
                reload();
                toast("Kept the draft for later");
              } catch (e) { fail(e); }
            }}>Not yet</button>
          </div>
          <button className="btn text tiny" style={{ marginTop: 6, paddingLeft: 0 }} onClick={() => setPasting(d.body)}>
            Sent, but I changed it
          </button>
          {pasting !== null && (
            <Sheet label="What you sent" onClose={() => setPasting(null)}>
              <h2>What did you send?</h2>
              <div className="sub">Paste the message as you sent it. Momo OS learns your writing style from the difference.</div>
              <textarea className="field" style={{ minHeight: 140 }} value={pasting} onChange={(e) => setPasting(e.target.value)} />
              {isNote(d) && (
                <div className="tiny quiet" style={{ marginTop: 6, textAlign: "right" }}>{pasting.trim().length}/{NOTE_MAX}</div>
              )}
              <button className="btn primary block" style={{ marginTop: 12 }}
                disabled={!pasting.trim() || (isNote(d) && pasting.trim().length > NOTE_MAX)}
                onClick={async () => {
                  try {
                    const r = await confirmSentText(d.id, pasting);
                    setPasting(null);
                    reload();
                    toast(r.learned ? `${who} moved to Sent · writing style updated` : `${who} moved to Sent`,
                      { label: "Undo", run: () => undo(r.event_id).then(reload) });
                  } catch (e) { fail(e); }
                }}>
                Save and mark sent
              </button>
            </Sheet>
          )}
        </div>
      );
    }

    const role = person ? [person.role, person.company].filter(Boolean).join(", ") : "";
    return (
      <div className="card">
        <div className="card-title"><span>{isNote(d) ? "Connection note" : "Message"} to {who}{role ? ` · ${role}` : ""}</span></div>
        {d.why && <div className="card-line">Why: {d.why}</div>}
        <div className="small" style={{ marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          “{d.body}”
        </div>
        <div className="card-actions">
          <button
            className="btn primary"
            onClick={() =>
              // A note over LinkedIn's limit can't be sent as is: open the editor to shorten it.
              isNote(d) && d.body.trim().length > NOTE_MAX
                ? setEditing(true)
                : approveAndOpen(d, person, d.body, toast, reload).catch(fail)}
          >
            Approve
          </button>
          <button className="btn" onClick={() => setEditing(true)}>Edit</button>
          <button className="btn text" onClick={async () => {
            try {
              const r = await rejectDraft(d.id);
              reload();
              toast("Not sending this one", { label: "Undo", run: () => undo(r.event_id).then(reload) });
            } catch (e) { fail(e); }
          }}>Not sending this</button>
        </div>
        {isNote(d) && <div className="tiny quiet" style={{ marginTop: 8 }}>Approve copies the note and opens their LinkedIn profile.</div>}
        {editing && <DraftEditor draft={d} person={person} onClose={() => setEditing(false)} reload={reload} />}
      </div>
    );
  }

  if (decision.kind === "someday") {
    const t = decision.task;
    const tz = data.profile.timezone;
    return (
      <div className="card">
        <div className="card-title"><span>Schedule {mask(data.privacy, t.title)} today?</span></div>
        {decision.said && <div className="card-line">You said: “{decision.said}”</div>}
        <div className="card-actions">
          <button className="btn primary" onClick={async () => {
            try {
              const r = await scheduleTask(t.id, atLocal(tz, data.today, "18:00"));
              reload();
              toast("On today's list", { label: "Undo", run: () => undo(r.event_id).then(reload) });
            } catch (e) { fail(e); }
          }}>Schedule today</button>
          <button className="btn" onClick={async () => {
            try {
              const r = await updateTask(t.id, "snooze", { until: atLocal(tz, addDays(data.today, 1), "06:00") });
              reload();
              toast("It'll wait", { label: "Undo", run: () => undo(r.event_id).then(reload) });
            } catch (e) { fail(e); }
          }}>Not now</button>
        </div>
      </div>
    );
  }

  const r = decision.resource;
  const skill = data.skills.find((s) => s.id === r.skill_id);
  return (
    <div className="card">
      <div className="card-title"><span>{r.title}</span></div>
      <div className="card-line">
        {["Learning pick", r.resumed ? "Pick it back up" : "", r.provider ?? (r.source === "udemy" ? "Udemy" : r.source), r.est_hours ? `${r.est_hours} h` : "", skill ? skill.name : ""].filter(Boolean).join(" · ")}
      </div>
      <div className="card-line quiet">
        {[COST[r.cost], RECOGNITION[r.recognition]].filter(Boolean).join(" · ")}
      </div>
      {r.why && <div className="card-line">Why: {r.why}</div>}
      <div className="card-actions">
        <button className="btn primary" onClick={() => setCommitting(true)}>Commit</button>
        {r.url && <a className="btn" href={r.url} target="_blank" rel="noreferrer" style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>Look</a>}
        <button className="btn text" onClick={async () => {
          try {
            const res = await decideResource(r.id, false);
            reload();
            toast("Passed", { label: "Undo", run: () => undo(res.event_id).then(reload) });
          } catch (e) { fail(e); }
        }}>Pass</button>
      </div>
      {committing && (
        <Sheet label="Commit" onClose={() => setCommitting(false)}>
          <h2>Commit to {r.title}</h2>
          <div className="sub">How many sessions a week? It becomes a learning commitment from today.</div>
          <div className="chips">
            {[1, 2, 3, 4].map((n) => (
              <button key={n} className="chip" onClick={async () => {
                setCommitting(false);
                try {
                  await decideResource(r.id, true, n);
                  reload();
                  toast(`Committed · ${n}× a week`);
                } catch (e) { fail(e); }
              }}>{n}× a week</button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
