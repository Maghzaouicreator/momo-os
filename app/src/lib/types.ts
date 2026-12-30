export interface Cadence {
  per: "day" | "week" | "month";
  times?: number;
  every?: number;
  days?: string[];
  dates?: number[]; // days of the month, for a monthly reminder: [1] = the 1st
}

export interface Profile {
  name: string;
  timezone: string;
  wake_time: string;
  checkin_time: string;
  nudge_cap: number;
  checkin_url: string | null;
  arrive_early_minutes: number;
  default_travel_minutes: number;
  private_label: string; // what private items show as
  areas: Area[]; // the parts of the app they use; the rest stay hidden
  onboarded_at: string | null; // null: the app opens on the four setup steps
  tips_seen: string[]; // screens that have introduced themselves
}

export type Area = "calendar" | "commitments" | "growth" | "people" | "money";

export const AREAS: { value: Area; label: string; line: string }[] = [
  { value: "calendar", label: "Calendar", line: "Your week, and when to leave" },
  { value: "commitments", label: "Commitments", line: "Habits, without the guilt" },
  { value: "growth", label: "Growth", line: "What you want to learn, as a map" },
  { value: "people", label: "People", line: "Birthdays, gifts, what to ask next" },
  { value: "money", label: "Finance", line: "One calm look every payday" },
];

export interface CommitmentStatus {
  id: string;
  title: string;
  kind: "habit" | "learning" | "reminder"; // routines (work) are filtered out when loading: calendar only
  goal_id: string | null;
  resource_id: string | null;
  cadence: Cadence;
  preferred_time: string | null;
  active: boolean;
  period_start: string;
  target: number;
  done_this_period: number;
  done_today: boolean;
  last_done_on: string | null;
  last_skip_reason: string | null;
  snoozed_until: string | null;
  is_new: boolean;
  // Discreet mode (computed when loading): its own flag or its life area's, and the title to show in lists.
  is_private: boolean;
  display_title: string;
}

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  due_at: string | null;
  priority: number;
  status: "open" | "done" | "skipped" | "dropped";
  snooze_count: number;
  snoozed_until: string | null;
  last_progress_at: string | null;
  completed_at: string | null;
  created_at: string;
  goal_id: string | null;
  private: boolean; // its own flag
  is_private: boolean; // computed: its own flag or its life area's
  display_title: string; // computed: the label when private
  help_level: "you" | "claude_helps" | "claude_does" | null;
  first_step: string | null;
  claude_prompt: string | null;
  claude_steps: string | null;
  blocked_on: string | null;
  blocked_until: string | null;
  hard_deadline: boolean;
  nudge: string | null;
  nudge_at: string | null;
  proposed_slot: string | null;
  proposed_at: string | null;
  placed_at: string | null;
  place_declined_count: number;
  // Labels the LLM gives a to-do once, when it's made; the backlog picker reads them (lib/backlog.ts).
  size_minutes?: number | null; // rough size: 5, 30, 90 or 240
  kind?: TaskKind | null;
  place?: string | null; // where it has to be done, matched against the day's events
  person_id?: string | null; // who it needs
}

export type TaskKind = "call" | "errand" | "online" | "home" | "with_someone";

export interface Brief {
  date: string;
  priorities: string[];
  notes: string | null;
  source: "checkin" | "fallback";
  leave_by: { event: string; leave_at: string; starts_at?: string; place?: string }[];
  suggestion: { task_id: string; title: string; said: string | null } | null; // a someday to-do for a light day
}

export interface LogEvent {
  id: string;
  action: "insert" | "update" | "delete" | "undo";
  table_name: string;
  summary: string;
  source: "agent" | "app" | "system";
  undone_at: string | null;
  created_at: string;
}

export interface Occurrence {
  id: string;
  commitment_id: string;
  occurred_on: string;
  status: "done" | "skipped" | "snoozed";
  skip_reason: string | null;
  progress: number | null;
  note: string | null;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  notes: string | null;
  place_id: string | null;
  place_name: string | null;
  travel_minutes: number | null;
  travel_estimated: boolean;
  leave_at: string | null;
  address: string | null;
  travel_source: "manual" | "place" | "transit" | "default" | null;
  commitment_id: string | null; // a block planned from a commitment's schedule
  goal_id: string | null; // its life area (its own, or its commitment's)
  private: boolean; // its own flag (what the event sheet edits)
  is_private: boolean; // its own flag, its commitment's or its life area's
  display_title: string; // the neutral label when private
  person_ids?: string[]; // who it's with
}

export interface Place {
  id: string;
  name: string;
  address: string | null;
  travel_minutes: number;
}

export interface Goal {
  id: string;
  title: string;
  target: string | null;
  horizon: string | null;
  private: boolean; // a private life area: everything in it shows as the label
}

export interface Skill {
  id: string;
  goal_id: string;
  name: string;
  area: string | null;
  roadmap_id: string | null;
  sort: number | null;
  current_level: number | null; // null = not rated yet
  target_level: number;
  evidence: { date: string; note: string; level?: number }[];
  last_assessed_at: string | null;
  recipe: "learning" | "practice" | "delivery" | "mixed"; // how this skill is learned (see lib/progress.ts)
  weights: Partial<Record<"course" | "practice" | "project" | "outcome", number>> | null;
  targets: Partial<Record<"course" | "practice" | "project" | "outcome", number>> | null;
}

export interface RoadmapTopic {
  id: string;
  area: string;
  area_sort: number;
  topic: string;
  sort: number;
  subtopics: string[];
  summary: string;
  source: string | null;
  requires: string[]; // topic ids to get going on first
  stage: number; // 1 Foundations ... 4 Production-ready
}

export interface Quest {
  id: string;
  skill_id: string;
  title: string;
  why: string | null;
  url: string | null;
  minutes: number;
  week: string;
  status: "proposed" | "done" | "skipped";
}

export interface Resource {
  id: string;
  title: string;
  source: string;
  url: string | null;
  skill_id: string | null;
  why: string | null;
  est_hours: number | null;
  start_date: string | null;
  status: "suggested" | "committed" | "active" | "done" | "rejected";
  progress: number;
  provider: string | null;
  cost: "free" | "included" | "employer" | "paid";
  recognition: "none" | "certificate" | "credential" | "well_known";
  resumed: boolean;
  created_at?: string;
  updated_at?: string;
}

export type Stage = "found" | "drafted" | "sent" | "replied" | "chat_booked" | "followed_up";
export const STAGES: { value: Stage; label: string }[] = [
  { value: "found", label: "Found" },
  { value: "drafted", label: "Drafted" },
  { value: "sent", label: "Sent" },
  { value: "replied", label: "Replied" },
  { value: "chat_booked", label: "Chat booked" },
  { value: "followed_up", label: "Followed up" },
];

export interface Person {
  id: string;
  name: string;
  role: string | null;
  company: string | null;
  profile_url: string | null;
  goal_id: string | null;
  stage: Stage;
  why_relevant: string | null;
  tags: string[];
  notes: string | null;
  last_contact_at: string | null;
  updated_at: string;
  circle: Circle;
  relationship: string | null; // "Mom", "Brother", "Teammate"
  birthday: string | null; // "05-22" (MM-DD)
  closeness: Closeness;
  rhythm_days: number | null; // their own keep-in-touch rhythm; null = the closeness default
  met_on: string | null;
  met_at: string | null; // "DataConf 2026", "through a friend"
  country: string | null;
  email: string | null;
  phone: string | null;
  summary: string | null; // the stable things to know; Claude keeps it
  aliases: string[];
  linkedin_connection_id: string | null;
  last_nudged_on: string | null;
  created_at: string;
  schedule: PersonSchedule | null; // their usual week, for the calendar overlay
}

/** One recurring block in someone's week: "Work, Mon & Tue 12–8". */
export interface ScheduleBlock {
  label: string; // "Work", "School", "Gym"
  kind: "work" | "school" | "gym" | "other";
  days: number[]; // ISO weekdays, 1 = Monday … 7 = Sunday
  start: string; // "12:00", their local time
  end: string; // "20:00"
  every_weeks?: number; // 2 = every other week; needs anchor
  anchor?: string; // a date (YYYY-MM-DD) in a week this block happens
  soft?: boolean; // a preference they'd move ("gym, flexible"), not a hard commitment
  note?: string;
}

export interface PersonSchedule {
  timezone?: string; // defaults to their own
  note?: string; // the free-text context: "will move gym to hang out, not every week"
  updated_on?: string;
  blocks: ScheduleBlock[];
}

export type Circle = "family" | "friend" | "work" | "network";
export type Closeness = "inner" | "close" | "known";

export const CIRCLES: { value: Circle; label: string; plural: string }[] = [
  { value: "family", label: "Family", plural: "Family" },
  { value: "friend", label: "Friend", plural: "Friends" },
  { value: "work", label: "Work", plural: "Work" },
  { value: "network", label: "Network", plural: "Network" },
];

export const CLOSENESS: { value: Closeness; label: string; rhythm: string }[] = [
  { value: "inner", label: "Inner", rhythm: "about every 3 weeks" },
  { value: "close", label: "Close", rhythm: "about every 2 months" },
  { value: "known", label: "Known", rhythm: "no reminders" },
];

/** Keep-in-touch and birthday, from the people_status view. */
export interface PersonStatus {
  id: string;
  rhythm_days: number | null;
  last_contact_on: string | null;
  due_on: string | null;
  overdue_days: number | null; // > 0: past their rhythm
  next_birthday: string | null;
  birthday_in_days: number | null;
}

export interface Thread {
  id: string;
  person_id: string;
  title: string;
  due_on: string | null;
  status: "open" | "done";
  done_at: string | null;
  created_at: string;
}

export interface Interaction {
  id: string;
  occurred_on: string;
  text: string;
  place: string | null;
  source: "claude" | "app" | "event" | "message";
  person_ids: string[];
}

export interface Gift {
  id: string;
  person_id: string | null; // null: Other (the house, several people)
  title: string;
  notes: string | null;
  link: string | null;
  status: "idea" | "bought" | "given";
  bought_at: string | null;
  given_at: string | null;
  created_at: string;
}

export interface Draft {
  id: string;
  scope: string;
  person_id: string | null;
  body: string;
  why: string | null;
  /** "saved" is a post idea kept for later. */
  status: "pending" | "approved" | "sent" | "rejected" | "saved";
  approved_at: string | null;
  sent_at?: string | null;
  release_at: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface WeeklySummary {
  week: string;
  summary: string;
  wins: string[];
  misses: string[];
}

export type SkipReason = "tired" | "busy" | "sick" | "forgot" | "dont_want" | "other";

export const SKIP_REASONS: { value: SkipReason; label: string }[] = [
  { value: "tired", label: "Tired" },
  { value: "busy", label: "Busy" },
  { value: "sick", label: "Sick" },
  { value: "forgot", label: "Forgot" },
  { value: "dont_want", label: "Don't want to" },
  { value: "other", label: "Other" },
];

// An item on Today: a commitment due now or a to-do.
export type Item =
  | { kind: "commitment"; id: string; title: string; c: CommitmentStatus }
  | { kind: "task"; id: string; title: string; t: Task };

// ---- Money (summaries published from their Mac by scripts/finance) ----------

export type FundingStatus = "funded" | "short" | "skipped" | "no_data" | "auto";

export interface MoneyBucket {
  id: string;
  name: string;
  kind: "non_negotiable" | "flexible" | "automatic";
  monthly: number;
  planned_monthly: number;
  adjustment: string | null;
  balance: number | null;
  pace_monthly: number | null;
  last: { payday: string; partial: boolean; expected: number; funded: number | null; status: FundingStatus } | null;
}

export interface MoneyGoal {
  id: string;
  name: string;
  note: string | null;
  target: number;
  saved: number;
  progress: number; // 0..1
  plan_monthly: number;
  pace_monthly: number | null;
  eta_at_plan: string | null;
  eta_at_pace: string | null;
  deadline: string | null;
  paydays_left?: number;
  needed_per_payday?: number;
  status: "on_track" | "behind" | "not_moving" | "not_realistic";
  shortfall: number;
}

export interface MoneyFlag {
  level: "alert" | "watch" | "info";
  title: string;
  detail: string | null;
  bucket?: string;
  goal?: string;
  category?: string;
}

export interface MoneySummary {
  version: number;
  as_of: string;
  next_payday: string;
  period: { from: string; to: string; paydays: string[] };
  net_worth: number;
  cash_on_hand: number;
  investments: number | null;
  debts: { card: number | null; student_loan: number };
  partial: boolean;
  missing: string[];
  buckets: MoneyBucket[];
  goals: MoneyGoal[];
  loan: { balance: number; rate: number; payment: number; payoff: string };
  categories: { id: string; amount: number; avg: number | null; change_pct: number | null }[];
  flags: MoneyFlag[];
  nudges: string[];
}

export interface MoneySnapshot {
  id: string;
  as_of: string;
  published_at: string;
  opened_at: string | null;
  summary: MoneySummary;
}

/** One row of the People card on Today (app_people_today). */
export type PeopleTodayRow =
  | { kind: "meeting"; id: string; title: string; starts_at: string; person_id: string; names: string[] }
  | { kind: "thread"; id: string; title: string; due_on: string; person_id: string; name: string }
  | {
    kind: "birthday";
    person_id: string;
    name: string;
    relationship: string | null;
    in_days: number;
    gift: "none" | "idea" | "bought" | "given";
  }
  | { kind: "reach_out"; person_id: string; name: string; last_contact_on: string | null };

export interface Insight {
  id: string;
  date: string;
  text: string;
  goal_ids: string[];
  hidden_at: string | null;
}
