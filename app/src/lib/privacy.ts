// Discreet mode: private things show as their neutral label in lists,
// cards and the calendar; the real title shows once they tap into them.

export interface Privacy {
  label: string;
  titles: string[]; // real titles of private things, longest first
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces every private title in free text (brief priorities, receipt lines) with the label. */
export function mask(p: Privacy, text: string): string {
  return p.titles.reduce((t, title) => t.replace(new RegExp(escape(title), "gi"), p.label), text);
}
