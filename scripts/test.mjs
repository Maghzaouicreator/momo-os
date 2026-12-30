// Runs every scripts/test-*.mjs at once. No database or account needed.

import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const files = readdirSync(here).filter((f) => /^test-.+\.mjs$/.test(f)).sort();

const results = await Promise.all(files.map((file) => new Promise((done) => {
  execFile(process.execPath, ["--no-warnings", here + file], (err, out, errOut) => done({ file, ok: !err, text: (err ? errOut || out : "").slice(0, 2000) }));
})));
for (const { file, ok, text } of results) console.log(`${ok ? "✓" : "✗"} ${file}${text ? `\n${text}` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
