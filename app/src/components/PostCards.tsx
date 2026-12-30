// LinkedIn posts: the cards. Claude writes ideas and drafts at the check-in; here they
// decide and post. Nothing is ever posted for them: "Open in LinkedIn" opens Safari with the
// post box, they attach a real photo and press Post, then tap Posted here.
// - Idea: Approve · Save for later · Not this one.
// - "Post about …?": Yes · Not this one, then a line to copy for Claude.
// - Draft: the full text, the kind of photo, anything the self-check flagged, names to
//   check with, and Open in LinkedIn · Copy · Posted. Edits happen by talking to Claude.
// - PostPanel: the calm place in People › Networking where the month's post always is.

import { useState } from "react";
import type { TodayData } from "../lib/data";
import { setPostStatus, undo } from "../lib/data";
import type { Draft } from "../lib/types";
import { openInSafari } from "../lib/claude";
import {
  askPrompt, draftNotes, EVENT_POST, eventState, ideaText, lengthOf, nameList, postState, shareUrl, windowLabel,
  type PostDecision,
} from "../lib/posts";
import { localDate } from "../lib/time";
import { friendlyError } from "../lib/errors";
import { useToast } from "./ui";

type Toast = ReturnType<typeof useToast>;

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** A tap, logged, with Undo in the toast. */
async function tap(d: Draft, status: Draft["status"], summary: string, said: string, toast: Toast, reload: () => void) {
  try {
    const r = await setPostStatus(d, status, summary);
    reload();
    toast(said, r.event_id ? { label: "Undo", run: () => undo(r.event_id!).then(reload) } : undefined);
  } catch (e) {
    toast(friendlyError(e, "Couldn't save that"));
  }
}

export function PostCard({ decision, data, reload }: { decision: PostDecision<Draft>; data: TodayData; reload: () => void }) {
  if (decision.kind === "post-idea") return <IdeaCard d={decision.draft} reload={reload} />;
  if (decision.kind === "post-ask") return <AskCard d={decision.draft} reload={reload} />;
  return <DraftCard d={decision.draft} data={data} reload={reload} />;
}

function IdeaCard({ d, reload }: { d: Draft; reload: () => void }) {
  const toast = useToast();
  const { angle, whyNow, from } = ideaText(d.why);
  return (
    <div className="card post-card">
      <div className="card-title"><span>{d.body}</span></div>
      <dl className="post-facts">
        {angle && <><dt>The angle</dt><dd>{angle}</dd></>}
        {whyNow && <><dt>Why now</dt><dd>{whyNow}</dd></>}
        {from && <><dt>Where it came from</dt><dd>{from}</dd></>}
      </dl>
      <div className="card-actions">
        <button className="btn primary" onClick={() =>
          tap(d, "approved", `Post idea approved: ${d.body}`,
            "Approved. Claude writes the draft at your next check-in.", toast, reload)}>Approve</button>
        <button className="btn" onClick={() =>
          tap(d, "saved", `Post idea saved for later: ${d.body}`, "Saved for later", toast, reload)}>Save for later</button>
      </div>
      <button className="btn text post-pass" onClick={() =>
        tap(d, "rejected", `Not this one: ${d.body}`, "Not this one. Claude will suggest fewer like it.", toast, reload)}>
        Not this one
      </button>
    </div>
  );
}

function AskCard({ d, reload }: { d: Draft; reload: () => void }) {
  const toast = useToast();
  const { from, names } = draftNotes(d.why);
  if (d.status === "approved") {
    // They said yes: Claude writes the short post once it hears what they saw.
    return (
      <div className="card post-card">
        <div className="card-title"><span>A short post about {d.body}</span></div>
        <div className="card-line">Tell Claude what you saw or talked about, who you met and one takeaway. The draft lands here.</div>
        <div className="card-actions">
          <button className="btn primary" onClick={async () =>
            toast(await copy(askPrompt(d.body)) ? "Copied. Paste it into Claude and finish the sentence." : "Couldn't copy")}>
            Copy for Claude
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="card post-card">
      <div className="card-title"><span>Post about {d.body}?</span></div>
      <div className="card-line">A short post, 60 to 120 words, with a real photo from it. On top of the month's post.</div>
      {from && <div className="card-line">From: {from}</div>}
      {names.length > 0 && <div className="post-note">If it names {nameList(names)}, check with them first.</div>}
      <div className="card-actions">
        <button className="btn primary" onClick={() =>
          tap(d, "approved", `Yes to a post about ${d.body}`, "Yes. Tell Claude what you saw; the draft lands here.", toast, reload)}>
          Yes
        </button>
        <button className="btn text" onClick={() =>
          tap(d, "rejected", `No post about ${d.body}`, "Not this one", toast, reload)}>Not this one</button>
      </div>
    </div>
  );
}

function DraftCard({ d, data, reload, open = false }: { d: Draft; data: TodayData; reload: () => void; open?: boolean }) {
  const toast = useToast();
  const [full, setFull] = useState(open);
  const notes = draftNotes(d.why);
  const len = lengthOf(d.scope, d.body);
  const isEvent = d.scope === EVENT_POST;
  const month = isEvent ? null : postState(data.posts, ctxOf(data));
  const paras = d.body.trim().split(/\n\s*\n/);

  const openLinkedIn = async () => {
    const { url, prefilled } = shareUrl(d.body);
    // Safari must open on the tap itself (iOS blocks it after a wait), so the copy starts first and is read after.
    const copying = copy(d.body);
    openInSafari(url);
    const copied = await copying;
    toast(prefilled
      ? `Opening LinkedIn with your post in the box${copied ? " (also copied)" : ""}. Add the photo, then Post.`
      : copied ? "Copied. Paste it in the post box, add the photo, then Post." : "Opening LinkedIn. Copy the text from here.");
  };

  return (
    <div className="card post-card">
      <div className="post-meta">
        {(isEvent || !open) && <span className="cpill">{isEvent ? "Short post" : "This month's post"}</span>}
        <span className="cpill">{len.words} words</span>
        {month && <span className="cpill">{windowLabel(month.window, data.today)}</span>}
      </div>
      <div className={`post-text${full ? "" : " clipped"}`}>
        {paras.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      {paras.length > 1 || d.body.length > 280 ? (
        <button className="btn text post-more" aria-expanded={full} onClick={() => setFull(!full)}>
          {full ? "Show less" : "Read it all"}
        </button>
      ) : null}
      <dl className="post-facts">
        <dt>Photo</dt>
        <dd>{notes.photo ?? "A real photo from the work or the day. Never an AI image."}</dd>
        {notes.checks.length > 0 && (
          <>
            <dt>Worth a second look</dt>
            {notes.checks.map((c, i) => <dd key={i}>{c}</dd>)}
          </>
        )}
      </dl>
      {notes.names.length > 0 && <div className="post-note">It names {nameList(notes.names)}. Check with them before you post.</div>}
      <button className="btn primary block" style={{ marginTop: 14 }} onClick={openLinkedIn}>Open in LinkedIn</button>
      <div className="card-actions" style={{ marginTop: 8 }}>
        <button className="btn" onClick={async () => toast(await copy(d.body) ? "Copied" : "Couldn't copy")}>Copy</button>
        <button className="btn" onClick={() =>
          tap(d, "sent", `Posted on LinkedIn: ${d.body.split("\n")[0].slice(0, 60)}`,
            isEvent ? "Posted. Nice one." : "Posted. New ideas come at your Sunday check-in.", toast, reload)}>
          Posted
        </button>
      </div>
      <div className="tiny quiet" style={{ marginTop: 10 }}>To change it, tell Claude, like “make the opening sharper”. This card updates.</div>
    </div>
  );
}

const ctxOf = (data: TodayData) => ({ today: data.today, tz: data.profile.timezone, now: Date.now() });

const shortDay = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

/** People › Networking: where the month's LinkedIn post stands, always findable. */
export function PostPanel({ data, reload }: { data: TodayData; reload: () => void }) {
  const ctx = ctxOf(data);
  const month = postState(data.posts, ctx);
  const event = eventState(data.posts, ctx);
  const when = windowLabel(month.window, data.today);
  const last = month.lastPosted;
  const lastDay = last?.sent_at ? localDate(ctx.tz, new Date(last.sent_at)) : null;

  return (
    <section className="post-panel" aria-label="LinkedIn post">
      <h2 className="post-head">This month's <span className="serif">post</span></h2>
      {month.stage === "draft" && month.draft && <DraftCard d={month.draft} data={data} reload={reload} open />}
      {month.stage === "approved" && month.approvedIdea && (
        <div className="card post-card">
          <div className="card-title"><span>{month.approvedIdea.body}</span></div>
          <div className="card-line">Approved. Claude writes the draft at your next check-in. Post days: {when}.</div>
        </div>
      )}
      {month.stage === "ideas" && (
        <div className="post-quiet">{month.ideas.length} {month.ideas.length === 1 ? "idea is" : "ideas are"} waiting in Decisions on Today. Post days: {when}.</div>
      )}
      {month.stage === "quiet" && (
        <div className="post-quiet">New ideas come at your Sunday check-in. Post days: {when}.</div>
      )}
      {event.draft && <div style={{ marginTop: 12 }}><DraftCard d={event.draft} data={data} reload={reload} /></div>}
      {(month.saved.length > 0 || last) && (
        <dl className="post-facts post-history">
          {month.saved.length > 0 && (
            <>
              <dt>Saved for later</dt>
              {month.saved.slice(0, 5).map((s) => <dd key={s.id}>{s.body}</dd>)}
            </>
          )}
          {last && (
            <>
              <dt>Last posted{lastDay ? ` · ${shortDay(lastDay)}` : ""}</dt>
              <dd>{last.body.trim().split(/\r?\n/)[0]}</dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
