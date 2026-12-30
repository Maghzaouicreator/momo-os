import { useState } from "react";
import { saveNote } from "../lib/data";
import { Sheet, useToast } from "./ui";
import { friendlyError } from "../lib/errors";

/** One line into the inbox. Sorted at tonight's check-in. */
export function CaptureSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    try {
      const r = await saveNote(value);
      onSaved();
      onClose();
      toast(r.message ?? "Saved. I'll sort it at tonight's check-in.");
    } catch (e) {
      toast(friendlyError(e, "Couldn't save, try again"));
      setBusy(false);
    }
  }

  return (
    <Sheet label="Capture" onClose={onClose}>
      <h2>Note for tonight</h2>
      <div className="sub">Sorted at tonight's check-in.</div>
      <textarea
        className="field"
        autoFocus
        placeholder="What's on your mind?"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
        }}
      />
      <button className="btn primary block" style={{ marginTop: 12 }} disabled={busy || !text.trim()} onClick={send}>
        {busy ? "Saving…" : "Save"}
      </button>
      <p className="tiny quiet" style={{ marginTop: 12 }}>
        Want it handled now? Tap + to talk to Claude instead; hold + for a note like this one.
      </p>
    </Sheet>
  );
}
