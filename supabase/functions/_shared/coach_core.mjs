// Momo's rules (ADR 0002): what Momo reads, how commitments are summed up for coaching,
// Momo's own history, and the "Coach honestly" tone guard. Plain JS so Node can test it
// (scripts/test-coach.mjs) and the connector can use it.

const WEEKS_BACK = 6;
const CALENDAR_DAYS = 14;
const INSIGHT_MAX = 1200;
const AHEAD_MAX_DAYS = 7;

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The dates Momo reads: 6 weeks of journal and behaviour, the calendar 2 weeks either side. */
export function coachWindow(today) {
  return {
    since: addDays(today, -WEEKS_BACK * 7),
    calendar_from: addDays(today, -CALENDAR_DAYS),
    calendar_to: addDays(today, CALENDAR_DAYS),
  };
}

/** Each commitment with what happened in the window: counts, last done, and every skip with
 *  its reason and note (dated, oldest first). Commitments with nothing logged are kept. */
export function commitmentPatterns(commitments, occurrences) {
  const byId = new Map();
  for (const c of commitments ?? []) {
    byId.set(c.id, {
      id: c.id, title: c.title, goal_id: c.goal_id ?? null,
      done: 0, skipped: 0, snoozed: 0, last_done: null, skips: [],
    });
  }
  const sorted = [...(occurrences ?? [])].sort((a, b) => String(a.occurred_on).localeCompare(String(b.occurred_on)));
  for (const o of sorted) {
    const c = byId.get(o.commitment_id);
    if (!c) continue;
    if (o.status === "done") {
      c.done++;
      c.last_done = o.occurred_on;
    } else if (o.status === "skipped") {
      c.skipped++;
      c.skips.push({ date: o.occurred_on, reason: o.skip_reason ?? null, note: o.note ?? null });
    } else if (o.status === "snoozed") c.snoozed++;
  }
  return [...byId.values()];
}

/** Every past insight, newest first, with whether they hid it (hiding means "seen", nothing more). */
export function insightHistory(rows) {
  return [...(rows ?? [])]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((r) => ({ id: r.id, date: r.date, text: r.text, goal_ids: r.goal_ids ?? [], hidden: !!r.hidden_at }));
}

/** Insights are written at the check-in for tomorrow; today or up to a week ahead is allowed. */
export function insightDate(today, given) {
  const date = given ?? addDays(today, 1);
  if (date < today) throw new Error("An insight can't be for a past day");
  if (date > addDays(today, AHEAD_MAX_DAYS)) throw new Error("An insight is for tomorrow, at most a week ahead");
  return date;
}

// Life rules: no streaks, no guilt, no labels about who they are, no diagnoses.
const TONE_GUARD = [
  [/\bstreaks?\b/i, "no streaks"],
  [/\byou (failed|missed|blew it|let yourself down)\b/i, "no guilt; name what happened, not a failure"],
  [/\byou(?:'re| are)? (?:being |so )?(lazy|undisciplined|weak|avoiding|a procrastinator)\b/i, "no labels about who they are"],
  [/\b(lazy|undisciplined)\b/i, "no labels about who they are"],
  [/\byou lack\b/i, "no labels about who they are"],
  [/\b(should|ought to) (feel|be) (bad|ashamed|guilty)\b/i, "no shame"],
  [/\b(depression|depressed|adhd|bipolar|ocd|disorder)\b/i, "no diagnosing"],
];

/** Tidy an insight and hold it to the "Coach honestly" rule. */
export function cleanInsight(raw) {
  const text = String(raw ?? "").replace(/[ \t]+\n/g, "\n").trim();
  if (!text) throw new Error("An insight can't be empty");
  if (text.length > INSIGHT_MAX) throw new Error(`Too long for Today: keep it under ${INSIGHT_MAX} characters`);
  for (const [pattern, why] of TONE_GUARD) {
    if (pattern.test(text)) throw new Error(`Coach honestly: ${why}. Rewrite it as what you noticed, with their words and dates.`);
  }
  return text;
}

const SCREENS = ["today", "calendar", "commitments", "growth", "people", "money"];

/** How they use the app: which screens they open or leave alone, at what hours they tap,
 *  and which suggestions they took or passed on. Read overnight, to learn one thing from. */
export function appUse({ visits, taps, suggestions }, timezone) {
  const hour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: timezone });
  const hours = {};
  for (const t of taps ?? []) {
    const h = hour.format(new Date(t.created_at));
    hours[h] = (hours[h] ?? 0) + 1;
  }
  const answered = (status) => (suggestions ?? []).filter((s) => s.status === status)
    .map((s) => ({ title: s.title, from: s.provider ?? null, hours: Number(s.est_hours) || null }));
  return {
    screens: SCREENS.map((screen) => {
      const days = (visits ?? []).filter((v) => v.screen === screen).map((v) => v.day).sort();
      return { screen, days_opened: days.length, last_opened: days.at(-1) ?? null };
    }),
    taps_by_hour: hours,
    suggestions: { passed_on: answered("rejected"), took: [...answered("active"), ...answered("done")] },
  };
}

/** One learning: what was noticed (with a count) and what changes because of it. Same tone rules. */
export function cleanLearning(noticed, change) {
  const [n, c] = [cleanInsight(noticed), cleanInsight(change)];
  if (n.length > 200 || c.length > 200) throw new Error("Keep each part under 200 characters");
  if (!/\d|\b(once|twice|one|two|three|four|five|six|seven|eight|nine|ten|never|every)\b/i.test(n)) {
    throw new Error("Say how often you saw it: a learning needs a count, not a hunch");
  }
  return { noticed: n, change: c };
}
