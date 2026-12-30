// Note sorting rules, shared by the connector and the capture function (and unit-tested
// in scripts/test-inbox.mjs). Plain JS so Node can test it without Deno.

const QUESTION_MAX = 200;

/** Waiting notes split in two: the ones to sort now, and the ones parked with an open
 *  question for the next check-in. A blank question counts as none. */
export function splitInbox(rows) {
  const to_sort = [];
  const open_questions = [];
  for (const r of rows ?? []) {
    const q = typeof r.question === "string" ? r.question.trim() : "";
    if (q) open_questions.push({ id: r.id, note: r.text, question: q, created_at: r.created_at });
    else to_sort.push(r);
  }
  return { to_sort, open_questions };
}

/** One short question, tidied, ending with "?". */
export function cleanQuestion(raw) {
  const q = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!q) throw new Error("An open question needs the question itself");
  if (q.length > QUESTION_MAX) throw new Error(`Keep the question short (${QUESTION_MAX} characters at most)`);
  return /[?？]$/.test(q) ? q : `${q}?`;
}

/** A note as one receipt-sized line. */
export function noteLabel(text) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t.length > 60 ? t.slice(0, 57) + "..." : t;
}

/** What the Shortcut shows after saving. Notes are sorted in any conversation with Claude. */
export function captureReply(count) {
  const waiting = Math.max(1, count ?? 1);
  return {
    message: "Saved. I'll sort it next time we talk.",
    waiting,
    footer: `${waiting} ${waiting === 1 ? "note" : "notes"} waiting`,
  };
}
