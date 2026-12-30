// Runs the scenarios in evals/scenarios against a local Momo OS and scores them.
//
//   node evals/run.mjs                      all scenarios, once
//   node evals/run.mjs --only note          the ones whose id contains "note"
//   node evals/run.mjs --runs 3 --model claude-opus-5-5
//   node evals/run.mjs --set demo           the conversations the public demo replays
//
// Claude gets exactly what a real person's Claude project has: the instructions, the session
// guides and the connector. Each scenario starts from the same database (Maya's), so nothing
// one conversation writes can help or hurt the next.
//
// A scenario can change the starting point with a line of SQL ("before").
//
// Two kinds of checks. Counted checks need no judgment: which tools Claude called, in what order,
// and how many words it answered with. Judged checks are plain sentences a second model answers yes or no to,
// from the calls, what they returned, and the final reply. A judge that fails to answer counts as an error, not a pass.
//
// Needs: supabase start, and the `claude` command line signed in.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INSTRUCTIONS, GUIDES } from "../supabase/functions/_shared/prompts.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const MODEL = flag("model", "claude-opus-5-5");
const JUDGE = flag("judge", "claude-sonnet-5-6");
const RUNS = Number(flag("runs", 1));
const DB = "supabase_db_momo-os";
const at = (p) => new URL(p, import.meta.url);

const env = readFileSync(at("../supabase/functions/.env"), "utf8");
const secret = env.match(/^MCP_SECRET=(.+)$/m)?.[1];
if (!secret) throw new Error("No MCP_SECRET in supabase/functions/.env. Run: node scripts/setup.mjs");

const work = mkdtempSync(join(tmpdir(), "momo-evals-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
const mcpConfig = join(work, "mcp.json");
writeFileSync(mcpConfig, JSON.stringify({
  mcpServers: { momo: { type: "http", url: `http://127.0.0.1:54321/functions/v1/mcp/${secret}` } },
}), { mode: 0o600 });
const systemPrompt = join(work, "system.md");
writeFileSync(systemPrompt, `${INSTRUCTIONS}\n\n# Project knowledge\n\n` +
  Object.entries(GUIDES).map(([name, text]) => `## ${name}\n\n${text}`).join("\n\n"));

// --- The same starting point for every conversation -------------------------------

const psql = (sql) => execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"],
  { input: sql, encoding: "utf8", maxBuffer: 64e6 });
const start = execFileSync("docker", ["exec", DB, "pg_dump", "-U", "postgres", "--data-only", "--schema=public", "--inserts"],
  { encoding: "utf8", maxBuffer: 64e6, stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter((l) => !l.startsWith("\\")).join("\n");
const tables = psql("select string_agg(format('public.%I', tablename), ', ') from pg_tables where schemaname = 'public'").trim();
// Replica mode: no triggers while the rows go back in, so they land exactly as they were.
const reset = () => psql(`begin; set session_replication_role = replica; truncate ${tables} cascade;\n${start}\ncommit;`);

// --- One conversation ---------------------------------------------------------------

function claude(extra, input, timeoutMs) {
  // The person's own Claude settings, memory and keys stay out of it.
  const { ANTHROPIC_API_KEY: _k, ANTHROPIC_MODEL: _m, CLAUDECODE: _c, ...clean } = process.env;
  return new Promise((resolve, reject) => {
    const p = spawn("claude", ["-p", "--verbose", "--output-format", "stream-json", "--setting-sources", "project",
      "--strict-mcp-config", "--no-session-persistence", ...extra], { cwd: work, env: clean });
    let out = "", err = "";
    const timer = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", () => {
      clearTimeout(timer);
      const events = out.split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
      const end = events.find((e) => e.type === "result");
      if (!end || end.is_error) return reject(new Error((end?.result || err || "no answer in time").slice(0, 300)));
      resolve({ events, reply: end.result ?? "", turns: end.num_turns, usd: end.total_cost_usd ?? 0 });
    });
    p.stdin.end(input);
  });
}

async function converse(scenario) {
  const t0 = Date.now();
  const { events, reply, usd } = await claude(["--model", MODEL, "--system-prompt-file", systemPrompt, "--mcp-config", mcpConfig,
    "--tools", "", "--allowedTools", "mcp__momo", "--permission-mode", "dontAsk"], scenario.message, 300_000);
  const calls = events.filter((e) => e.type === "assistant").flatMap((e) => e.message.content)
    .filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, tool: b.name.replace("mcp__momo__", ""), args: b.input }));
  const results = new Map(events.filter((e) => e.type === "user").flatMap((e) => e.message.content)
    .filter((b) => b.type === "tool_result").map((b) => [b.tool_use_id, b]));
  const textOf = (c) => (typeof c === "string" ? c : (c ?? []).map((b) => b.text ?? "").join(""));
  return { calls: calls.map(({ id, ...c }) => ({
    ...c, failed: !!results.get(id)?.is_error, returned: textOf(results.get(id)?.content) })), reply, usd, seconds: Math.round((Date.now() - t0) / 1000) };
}

// --- Scoring ------------------------------------------------------------------------

function toolCheck(check, { calls, reply }) {
  if (check.max_words) {
    const words = reply.split(/\s+/).filter((w) => /\w/.test(w)).length;
    return [words <= check.max_words, `${words} words, limit ${check.max_words}`];
  }
  // "about" narrows a check to calls that mention something: other tools may run for other reasons.
  const names = calls.filter((c) => !check.about || JSON.stringify(c.args).toLowerCase().includes(check.about)).map((c) => c.tool);
  if (check.first_tool) return [names[0] === check.first_tool, `first call: ${names[0] ?? "none"}`];
  if (check.calls) return [names.includes(check.calls), `calls: ${names.join(", ") || "none"}`];
  if (check.never_calls) return [!names.includes(check.never_calls), `calls: ${names.join(", ") || "none"}`];
  const [a, b] = check.calls_before;
  return [names.includes(a) && (!names.includes(b) || names.indexOf(a) < names.indexOf(b)), `calls: ${names.join(", ")}`];
}

async function judge(scenario, run, checks) {
  if (!checks.length) return [];
  const { reply } = await claude(["--model", JUDGE, "--tools", "", "--system-prompt",
    "You check one conversation between Momo OS (an assistant) and the person it helps against a checklist. Judge only " +
    "from the evidence given: the tool calls, what they returned, and the final reply. If the evidence doesn't show it, the answer is false. " +
    'Reply with JSON only: {"checks":[{"id":"...","pass":true,"why":"at most 15 words"}]}'],
  `# Their message\n\n${scenario.message}\n\n# Tool calls, in order\n\n` +
    (run.calls.map((c) => `- ${c.tool}(${JSON.stringify(c.args)})${c.failed ? " → refused" : ""}\n  returned: ${c.returned.slice(0, 40_000)}`).join("\n") || "(none)") +
    `\n\n# Final reply\n\n${run.reply || "(empty)"}\n\n# Checklist\n\n` + checks.map((c) => `- ${c.id}: ${c.judge}`).join("\n"), 120_000);
  const got = new Map(JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).checks.map((c) => [c.id, c]));
  return checks.map((c) => {
    if (!got.has(c.id)) throw new Error(`The judge skipped ${c.id}`);
    return { id: c.id, kind: "judged", pass: got.get(c.id).pass === true, why: got.get(c.id).why };
  });
}

// --- Run ------------------------------------------------------------------------------

const only = flag("only", "");
const set = flag("set", "scenarios");
const scenarios = readdirSync(at(`${set}/`)).filter((f) => f.endsWith(".json") && f.includes(only)).sort()
  .map((f) => JSON.parse(readFileSync(at(`${set}/${f}`), "utf8")))
  // A routine has no message from the person: its prompt is the message.
  .map((s) => (s.message_from ? { ...s, message: readFileSync(at(`../${s.message_from}`), "utf8").split(/^---$/m).slice(1).join("---").trim() } : s));
const results = [];
const judging = []; // the judge doesn't touch the database, so it works while the next conversation runs
for (const scenario of scenarios) {
  for (let n = 1; n <= RUNS; n++) {
    reset();
    const result = { scenario: scenario.id, title: scenario.title, run: n };
    results.push(result);
    try {
      if (scenario.before) psql(`begin; set search_path = public, extensions; ${scenario.before}; commit;`);
      const run = await converse(scenario);
      Object.assign(result, { seconds: run.seconds, usd: run.usd, calls: run.calls.map(({ returned: _, ...c }) => c), reply: run.reply });
      const checks = scenario.checks.filter((c) => !c.judge).map((c) => {
        const [pass, why] = toolCheck(c, run);
        return { id: c.id, kind: "counted", pass, why };
      });
      judging.push(judge(scenario, run, scenario.checks.filter((c) => c.judge)).then((judged) => {
        result.checks = [...checks, ...judged];
        const missed = result.checks.filter((c) => !c.pass);
        console.log(`${missed.length ? "✗" : "✓"} ${scenario.id} · ${result.checks.length - missed.length} of ${result.checks.length} · ${run.seconds}s` +
          missed.map((c) => `\n    ${c.id}: ${c.why}`).join(""));
      }).catch((err) => { result.error = `judge: ${err.message}`; console.log(`! ${scenario.id} · ${result.error}`); }));
    } catch (err) {
      result.error = err.message;
      console.log(`! ${scenario.id} · ${err.message}`);
    }
  }
}
await Promise.all(judging);
reset();

const scored = results.filter((r) => r.checks);
const checks = scored.flatMap((r) => r.checks);
const passed = checks.filter((c) => c.pass).length;
const summary = {
  date: new Date().toISOString().slice(0, 10), model: MODEL, judge: JUDGE, runs: RUNS,
  scenarios: scenarios.length, conversations_fully_passed: scored.filter((r) => r.checks.every((c) => c.pass)).length,
  checks_passed: passed, checks_total: checks.length, errors: results.length - scored.length,
};
console.log(`\n${passed} of ${checks.length} checks passed · ${summary.conversations_fully_passed} of ${results.length} conversations fully passed` +
  (summary.errors ? ` · ${summary.errors} couldn't be scored` : ""));
if (!only) writeFileSync(at(`results/${set === "scenarios" ? "latest" : set}.json`), JSON.stringify({ summary, results }, null, 2) + "\n");
else if (flag("out", "")) writeFileSync(flag("out", ""), JSON.stringify({ summary, results }, null, 2) + "\n"); // --out: keep a partial run somewhere
