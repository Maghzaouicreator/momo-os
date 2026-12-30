// Packs prompts/ into one module the chat function can import, because an edge function
// only ships files from its own folder. Run after editing a prompt:
//   node scripts/build-prompts.mjs          writes the module
//   node scripts/build-prompts.mjs --check  fails if it is out of date (used by the tests)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const OUT = at("supabase/functions/_shared/prompts.mjs");

// Everything above the first rule is a note to the person pasting it into Claude.
const instructions = readFileSync(at("prompts/project-instructions.md"), "utf8").split(/^---$/m).slice(1).join("---").trim();
const guides = Object.fromEntries(
  readdirSync(at("prompts/sessions/")).filter((f) => f.endsWith(".md")).sort()
    .map((f) => [f, readFileSync(at(`prompts/sessions/${f}`), "utf8").trim()]),
);
const text = `// Built from prompts/ by scripts/build-prompts.mjs. Edit those files, not this one.

export const INSTRUCTIONS = ${JSON.stringify(instructions)};

export const GUIDES = ${JSON.stringify(guides, null, 2)};
`;

if (process.argv.includes("--check")) {
  let current = "";
  try { current = readFileSync(OUT, "utf8"); } catch { /* not built yet */ }
  if (current !== text) {
    console.error("supabase/functions/_shared/prompts.mjs is out of date. Run: node scripts/build-prompts.mjs");
    process.exit(1);
  }
  console.log("prompts are up to date");
} else {
  writeFileSync(OUT, text);
  console.log(`packed the instructions and ${Object.keys(guides).length} guides`);
}
