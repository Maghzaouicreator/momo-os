// Unit test for note sorting rules: which notes are waiting to be sorted, which wait on
// an open question for the check-in, how a question is cleaned, and what the Shortcut says.
//   node scripts/test-inbox.mjs

import assert from "node:assert/strict";
import { captureReply, cleanQuestion, noteLabel, splitInbox } from "../supabase/functions/_shared/inbox_core.mjs";

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

test("notes without a question are waiting to be sorted; notes with one wait for the check-in", () => {
  const rows = [
    { id: "a", text: "call dad", question: null, created_at: "2026-11-07T10:00:00Z" },
    { id: "b", text: "the thing with Jonah", question: "Is this the data meetup or something new?", created_at: "2026-11-07T11:00:00Z" },
    { id: "c", text: "milk", created_at: "2026-11-07T12:00:00Z" },
    { id: "d", text: "x", question: "   ", created_at: "2026-11-07T13:00:00Z" },
  ];
  const { to_sort, open_questions } = splitInbox(rows);
  assert.deepEqual(to_sort.map((r) => r.id), ["a", "c", "d"]);
  assert.deepEqual(open_questions, [
    { id: "b", note: "the thing with Jonah", question: "Is this the data meetup or something new?", created_at: "2026-11-07T11:00:00Z" },
  ]);
});

test("splitInbox copes with nothing waiting", () => {
  assert.deepEqual(splitInbox(null), { to_sort: [], open_questions: [] });
  assert.deepEqual(splitInbox([]), { to_sort: [], open_questions: [] });
});

test("a question is trimmed, single-spaced and gets a question mark", () => {
  assert.equal(cleanQuestion("  Is this  the data\nmeetup  "), "Is this the data meetup?");
  assert.equal(cleanQuestion("Which Sara?"), "Which Sara?");
});

test("an empty or too long question is refused", () => {
  assert.throws(() => cleanQuestion(""), /question/i);
  assert.throws(() => cleanQuestion("   "), /question/i);
  assert.throws(() => cleanQuestion("a".repeat(201)), /short/i);
});

test("note labels are cut to 60 characters for receipts", () => {
  assert.equal(noteLabel("call dad"), "call dad");
  const long = "x".repeat(80);
  assert.equal(noteLabel(long), "x".repeat(57) + "...");
  assert.equal(noteLabel("a  b\nc"), "a b c");
});

test("the Shortcut no longer promises tonight's check-in", () => {
  assert.deepEqual(captureReply(1), {
    message: "Saved. I'll sort it next time we talk.",
    waiting: 1,
    footer: "1 note waiting",
  });
  assert.equal(captureReply(4).footer, "4 notes waiting");
  assert.equal(captureReply(0).footer, "1 note waiting"); // the note just saved is always waiting
  assert.ok(!/tonight/i.test(captureReply(3).message));
});

console.log(`✓ ${passed} inbox tests passed`);
