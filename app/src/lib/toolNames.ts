// What each tool is doing, in the person's words: [while it runs, once it's done].

const NAMES: Record<string, [string, string]> = {
  open_guide: ["Getting ready", "Got ready"],
  get_context: ["Reading your day", "Read your day"],
  search_memory: ["Looking back", "Looked back"],
  get_person: ["Remembering them", "Remembered them"],
  get_receipt: ["Checking what changed", "Checked what changed"],
  get_skill_map: ["Reading your skill map", "Read your skill map"],
  get_stuck_tasks: ["Looking at what's stuck", "Looked at what's stuck"],
  get_voice_examples: ["Reading how you write", "Read how you write"],
  get_coach_context: ["Thinking about your week", "Thought about your week"],
  search_connections: ["Looking through your connections", "Looked through your connections"],
  add_journal_entry: ["Writing your journal", "Wrote your journal"],
  process_inbox: ["Sorting your notes", "Sorted your notes"],
  upsert_commitment: ["Updating a commitment", "Updated a commitment"],
  log_occurrence: ["Logging it", "Logged it"],
  upsert_task: ["Saving a to-do", "Saved a to-do"],
  plan_task: ["Finding a first step", "Found a first step"],
  propose_placement: ["Finding a time", "Found a time"],
  upsert_goal: ["Updating a goal", "Updated a goal"],
  create_skill_map: ["Drawing your skill map", "Drew your skill map"],
  update_skill: ["Updating a skill", "Updated a skill"],
  add_evidence: ["Adding to a skill", "Added to a skill"],
  propose_quest: ["Picking a small quest", "Picked a small quest"],
  upsert_resource: ["Updating a learning pick", "Updated a learning pick"],
  upsert_person: ["Updating a person", "Updated a person"],
  log_interaction: ["Saving the catch-up", "Saved the catch-up"],
  upsert_thread: ["Updating an open thread", "Updated an open thread"],
  upsert_gift: ["Saving a gift idea", "Saved a gift idea"],
  save_draft: ["Drafting a message", "Drafted a message"],
  save_learning: ["Learning something", "Learned something"],
  save_insight: ["Noticing something", "Noticed something"],
  save_brief: ["Writing tomorrow's brief", "Wrote tomorrow's brief"],
  write_weekly_summary: ["Writing up your week", "Wrote up your week"],
  upsert_event: ["Updating your calendar", "Updated your calendar"],
  upsert_place: ["Saving a place", "Saved a place"],
  undo_action: ["Undoing it", "Undid it"],
};

export function toolName(name: string, status: "running" | "done" | "failed"): string {
  const [running, done] = NAMES[name] ?? ["Working on it", "Done"];
  return status === "running" ? running : status === "done" ? done : "Tried again";
}
