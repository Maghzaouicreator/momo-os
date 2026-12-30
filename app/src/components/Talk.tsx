// "Talk to Momo", from anywhere in the app. With an API key it happens right here; without one,
// the same tap opens their Claude project, where the connector has the same tools.

import { MomoMark } from "./MomoMark";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { chatStatus, OPENERS, SAMPLE, sendChat, type ChatEvent, type ChatStatus } from "../lib/chat";
import { openClaude } from "../lib/claude";
import { friendlyError } from "../lib/errors";
import { toolName } from "../lib/toolNames";
import { Icon, Sheet, useToast } from "./ui";

interface Talk {
  status: ChatStatus | null;
  /** True when talking happens inside the app. */
  here: boolean;
  /** Open the conversation, with their question ready to send if there is one. */
  talk: (question?: string) => void;
  recheck: () => Promise<ChatStatus>;
}

const TalkCtx = createContext<Talk>(null!);
export const useTalk = () => useContext(TalkCtx);

export function TalkProvider({ claudeUrl, onChanged, children }: {
  claudeUrl: string | null | undefined;
  onChanged: () => void;
  children: ReactNode;
}) {
  const toast = useToast();
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  // Kept here, not in the sheet, so closing it doesn't lose the conversation.
  const chat = useConversation(onChanged);

  const recheck = useCallback(async () => {
    const s = await chatStatus();
    setStatus(s);
    return s;
  }, []);
  useEffect(() => { recheck(); }, [recheck]);

  const here = !!status?.ready;
  const talk = useCallback((q?: string) => {
    if (here) {
      setQuestion(q ?? "");
      setOpen(true);
      return;
    }
    if (q) {
      navigator.clipboard?.writeText(q).then(() => toast("Question copied. Paste it in Claude"), () => toast(`Ask Claude: “${q}”`));
    }
    openClaude(claudeUrl);
  }, [here, claudeUrl, toast]);

  const value = useMemo(() => ({ status, here, talk, recheck }), [status, here, talk, recheck]);
  return (
    <TalkCtx.Provider value={value}>
      {children}
      {open && (
        <Sheet tall className="chat-sheet" label="Talk to Momo" onClose={() => setOpen(false)}>
          <Conversation chat={chat} question={question} onClose={() => setOpen(false)} />
        </Sheet>
      )}
    </TalkCtx.Provider>
  );
}

interface Turn {
  you?: string;
  text: string;
  steps: { name: string; status: "running" | "done" | "failed" }[];
  textAt?: number; // how many steps had run when the last words arrived
  error?: string;
}

const STOPPED: Record<string, string> = {
  refused: "Claude didn't answer that one. Nothing was changed.",
  cut_off: "That got too long and stopped early. What was saved is on Today.",
  too_many_steps: "That took more steps than I allow in one go. Say \"continue\" to go on.",
};

export function useConversation(onChanged: () => void) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const id = useRef<string | null>(null);

  const edit = (change: (t: Turn) => Turn) => setTurns((all) => [...all.slice(0, -1), change(all[all.length - 1])]);

  const onEvent = (e: ChatEvent) => {
    if (e.type === "chat") id.current = e.id;
    if (e.type === "text") {
      // A new thought after some work starts its own paragraph.
      edit((t) => {
        const gap = t.text && t.textAt !== t.steps.length ? "\n\n" : "";
        return { ...t, text: t.text + gap + e.delta, textAt: t.steps.length };
      });
    }
    if (e.type === "tool") {
      edit((t) => ({
        ...t,
        steps: e.status === "running"
          ? [...t.steps, { name: e.name, status: "running" }]
          : t.steps.map((s, i) => (i === t.steps.length - 1 ? { ...s, status: e.status } : s)),
      }));
      if (e.status === "done") onChanged();
    }
    if (e.type === "done" && STOPPED[e.stopped]) edit((t) => ({ ...t, error: STOPPED[e.stopped] }));
    if (e.type === "error") edit((t) => ({ ...t, error: e.message }));
  };

  async function send(text: string) {
    if (busy || !text.trim()) return;
    setBusy(true);
    setTurns((all) => [...all, { you: text.trim(), text: "", steps: [] }]);
    try {
      await sendChat(text.trim(), id.current, onEvent);
    } catch (e) {
      edit((t) => ({ ...t, error: friendlyError(e, "Couldn't reach Claude. Try again.") }));
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  const restart = () => { id.current = null; setTurns([]); };
  return { turns, busy, send, restart };
}

function Conversation({ chat, question, onClose }: {
  chat: ReturnType<typeof useConversation>;
  question: string;
  onClose: () => void;
}) {
  const { turns, busy, send, restart } = chat;
  const [text, setText] = useState(SAMPLE ? "" : question);
  const end = useRef<HTMLDivElement>(null);
  const last = turns[turns.length - 1];
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [last?.text, last?.steps.length, last?.error]);

  const used = new Set(turns.map((t) => t.you));
  const openers = OPENERS.filter((o) => !used.has(o)).sort((a, b) => Number(b === question) - Number(a === question));
  const showOpeners = !busy && (SAMPLE ? openers.length > 0 : turns.length === 0);

  function submit() {
    send(text);
    setText("");
  }

  return (
    <div className="chat">
      <div className="chat-head">
        <MomoMark />
        <h2>Talk to <span className="serif">Momo</span></h2>
        {turns.length > 0 && !busy && <button className="btn text" onClick={restart}>Start over</button>}
        <button className="btn text" onClick={onClose}>Close</button>
      </div>
      {SAMPLE && (
        <p className="chat-sample">
          Sample conversations, replayed. The changes are real in this page: close this and look at Today.
        </p>
      )}
      <div className="chat-log" aria-live="polite">
        {turns.length === 0 && !SAMPLE && (
          <p className="quiet">Say it the way you'd say it to a friend. I sort it into the right places and show you what I changed.</p>
        )}
        {turns.map((t, i) => <TurnView key={i} turn={t} busy={busy && i === turns.length - 1} />)}
        {showOpeners && (
          <div className="chat-openers">
            {openers.map((o) => <button key={o} className="chat-opener" onClick={() => send(o)}>{o}</button>)}
          </div>
        )}
        <div ref={end} />
      </div>
      {!SAMPLE && (
        <div className="chat-compose">
          <textarea className="field" rows={1} autoFocus placeholder="What's on your mind?" aria-label="Message" value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
            }} />
          <button className="chat-send" aria-label="Send" disabled={busy || !text.trim()} onClick={submit}>{Icon.up}</button>
        </div>
      )}
    </div>
  );
}

export function TurnView({ turn, busy }: { turn: Turn; busy: boolean }) {
  const working = busy && !turn.error && turn.steps.at(-1)?.status !== "running" && !turn.text;
  return (
    <>
      {turn.you && <div className="chat-you">{turn.you}</div>}
      <div className="chat-momo">
        {turn.steps.length > 0 && (
          <ul className="chat-steps">
            {turn.steps.filter((s, i) => s.name !== turn.steps[i + 1]?.name).map((s, i) => (
              <li key={i} className={s.status}>{s.status === "done" ? Icon.check : <i aria-hidden />}{toolName(s.name, s.status)}</li>
            ))}
          </ul>
        )}
        {working && <div className="chat-thinking" role="status">Thinking<i /><i /><i /></div>}
        {turn.text && <div className="chat-text">{bold(turn.text)}</div>}
        {turn.error && <div className="banner">{turn.error}</div>}
      </div>
    </>
  );
}

/** Replies are plain text; the one mark Claude still likes is **bold**. */
const bold = (text: string) => text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
