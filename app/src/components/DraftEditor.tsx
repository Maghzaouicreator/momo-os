import { useState } from "react";
import { approveDraft, rejectDraft, undo } from "../lib/data";
import type { Draft, Person } from "../lib/types";
import { openLinkedIn } from "../lib/claude";
import { Sheet, useToast } from "./ui";
import { friendlyError } from "../lib/errors";

// Without LinkedIn Premium a new contact is reached through the note on a
// connection request, which LinkedIn caps at 200 characters.
const LINKEDIN_SCOPES = ["coffee_chat", "follow_up", "linkedin_outreach"];
export const NOTE_MAX = 200;
export const isNote = (d: Draft) => LINKEDIN_SCOPES.includes(d.scope);

/** Approve a message: copy it, open LinkedIn, and they send it themselves.
 *  Edits are saved as writing-style examples. */
export async function approveAndOpen(
  draft: Draft, person: Person | undefined, body: string, toast: ReturnType<typeof useToast>, reload: () => void,
) {
  const r = await approveDraft(draft.id, body);
  try {
    await navigator.clipboard.writeText(body);
  } catch {
    // Clipboard can be refused; the message is still in the draft.
  }
  reload();
  const paste = isNote(draft) ? "Connect › Add a note › paste." : "Paste it in LinkedIn.";
  toast(r.edited ? `Copied. ${paste} Your edits teach your writing style.` : `Copied. ${paste}`, {
    label: "Undo", run: () => undo(r.event_id).then(reload),
  });
  openLinkedIn(person?.profile_url ?? null);
}

export function DraftEditor(
  { draft, person, onClose, reload }: { draft: Draft; person: Person | undefined; onClose: () => void; reload: () => void },
) {
  const toast = useToast();
  const [body, setBody] = useState(draft.body);
  const [busy, setBusy] = useState(false);
  const note = isNote(draft);
  const over = note && body.trim().length > NOTE_MAX;
  const who = person ? `${person.name}${person.role || person.company ? ` · ${[person.role, person.company].filter(Boolean).join(", ")}` : ""}` : "";

  return (
    <Sheet tall label="Message draft" onClose={onClose}>
      <h2>{note ? "Connection note" : "Message draft"}</h2>
      {who && <div style={{ fontWeight: 550 }}>To {who}</div>}
      {draft.why && <div className="sub">Why: {draft.why}</div>}
      <textarea className="field" style={{ minHeight: note ? 140 : 220 }} value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="tiny quiet" style={{ margin: "8px 0 0", display: "flex", justifyContent: "space-between", gap: 12 }}>
        <span>{note ? "On their profile: Connect › Add a note › paste. " : ""}Your edits teach your writing style.</span>
        {note && (
          <span style={{ color: over ? "var(--accent)" : undefined, fontWeight: over ? 600 : undefined, whiteSpace: "nowrap" }}>
            {body.trim().length}/{NOTE_MAX}
          </span>
        )}
      </div>
      <button
        className="btn primary block"
        style={{ marginTop: 16 }}
        disabled={busy || !body.trim() || over}
        onClick={async () => {
          setBusy(true);
          try {
            await approveAndOpen(draft, person, body.trim(), toast, reload);
            onClose();
          } catch (e) {
            toast(friendlyError(e, "Couldn't save"));
            setBusy(false);
          }
        }}
      >
        {over ? `Shorten to ${NOTE_MAX} characters` : note ? "Copy note & open profile" : "Copy & open LinkedIn"}
      </button>
      <button
        className="btn text block"
        style={{ marginTop: 8 }}
        onClick={async () => {
          const r = await rejectDraft(draft.id);
          reload();
          onClose();
          toast("Not sending this one", { label: "Undo", run: () => undo(r.event_id).then(reload) });
        }}
      >
        Not sending this
      </button>
    </Sheet>
  );
}
