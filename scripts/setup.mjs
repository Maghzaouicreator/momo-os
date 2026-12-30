// Sets up your own Momo OS.
//
//   npm run setup         your Supabase project (run `supabase login` and `supabase link` first)
//   npm run setup:local   a copy on this computer, with sample data (run `supabase start` first)
//   npm run connector     prints the address to add to Claude as a connector
//   npm run claude-key    saves an Anthropic API key on your server, to talk inside the app
//
// Safe to run again: it keeps the secrets it already made.

import { execFileSync } from "node:child_process";
import { createECDH, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const LOCAL = join(root, "supabase/functions/.env");
const HOSTED = join(root, "supabase/functions/.env.hosted");
const APP = join(root, "app/.env.local");

const supabase = (args, opts = {}) => execFileSync("supabase", args, { cwd: root, encoding: "utf8", stdio: ["inherit", "pipe", "inherit"], ...opts });
const show = (args) => supabase(args, { stdio: "inherit" });
const stop = (message) => { console.error(`\n${message}`); process.exit(1); };

const read = (file) => Object.fromEntries((existsSync(file) ? readFileSync(file, "utf8") : "").split("\n")
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^"|"$/g, "")]));
const write = (file, values) => writeFileSync(file, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(""), { mode: 0o600 });

/** The secrets this copy already has, with any missing ones made up. */
function secrets(file) {
  const have = read(file);
  for (const name of ["MCP_SECRET", "CAPTURE_SECRET", "CRON_SECRET"]) have[name] ||= randomBytes(32).toString("hex");
  if (!have.VAPID_PUBLIC_KEY || !have.VAPID_PRIVATE_KEY) { // the key pair that signs phone notifications
    const pair = createECDH("prime256v1");
    have.VAPID_PUBLIC_KEY = pair.generateKeys("base64url");
    have.VAPID_PRIVATE_KEY = Buffer.from(pair.getPrivateKey("hex").padStart(64, "0"), "hex").toString("base64url");
  }
  write(file, have);
  return have;
}

function projectRef() {
  const file = join(root, "supabase/.temp/project-ref");
  if (!existsSync(file)) stop("No Supabase project linked yet. Run `supabase login`, then `supabase link`.");
  return readFileSync(file, "utf8").trim();
}

async function ask(question, { hidden = false } = {}) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(question); };
  const answer = (await rl.question(question)).trim();
  rl.close();
  if (hidden) console.log();
  return answer;
}

const tasks = {
  local() {
    let status;
    try { status = supabase(["status", "-o", "env"], { stdio: ["ignore", "pipe", "ignore"] }); } catch { stop("The local database isn't running. Run `supabase start` first."); }
    const get = (name) => status.match(new RegExp(`^${name}="?([^"\\n]+)`, "m"))?.[1];
    const own = secrets(LOCAL);
    write(APP, { VITE_SUPABASE_URL: get("API_URL"), VITE_SUPABASE_PUBLISHABLE_KEY: get("PUBLISHABLE_KEY"), VITE_VAPID_PUBLIC_KEY: own.VAPID_PUBLIC_KEY });
    console.log("\nReady. Restart the functions with `supabase stop && supabase start`, then:\n" +
      "  npm run dev   opens the app. Sign in as Maya: maya@momo.test / local-dev-password");
  },

  async hosted() {
    const ref = projectRef();
    const url = `https://${ref}.supabase.co`;
    console.log(`Setting up ${url}\n\n1. Tables`);
    show(["db", "push"]);

    console.log("\n2. Settings (sign-ups off: this copy is only for you)");
    show(["config", "push"]);

    console.log("\n3. Secrets");
    const own = secrets(HOSTED);
    show(["secrets", "set", "--env-file", HOSTED]);
    const work = mkdtempSync(join(tmpdir(), "momo-setup-"));
    try {
      const sql = join(work, "schedule.sql");
      writeFileSync(sql, [["momo_os_project_url", url], ["momo_os_cron_secret", own.CRON_SECRET]].map(([name, value]) =>
        `delete from vault.secrets where name = '${name}'; select vault.create_secret('${value}', '${name}') is not null;`).join("\n"), { mode: 0o600 });
      supabase(["db", "query", "--linked", "-f", sql]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }

    console.log("\n4. Functions");
    show(["functions", "deploy"]);

    console.log("\n5. Your sign-in");
    const keys = JSON.parse(supabase(["projects", "api-keys", "--project-ref", ref, "--reveal", "-o", "json"]));
    const key = (type, legacy) => (keys.find((k) => k.type === type) ?? keys.find((k) => k.name === legacy))?.api_key;
    write(APP, { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key("publishable", "anon"), VITE_VAPID_PUBLIC_KEY: own.VAPID_PUBLIC_KEY });
    const admin = key("secret", "service_role");
    const users = (method, body) => fetch(`${url}/auth/v1/admin/users`, {
      method, headers: { apikey: admin, authorization: `Bearer ${admin}`, "content-type": "application/json" }, body: body && JSON.stringify(body),
    }).then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => ({}))).msg ?? `HTTP ${r.status}`))));
    if ((await users("GET")).users.length) {
      console.log("You already have one.");
    } else {
      const email = await ask("Email: ");
      const password = await ask("Password (8 characters or more): ", { hidden: true });
      if (password.length < 8) stop("That password is too short. Run this again; everything before this step is done.");
      await users("POST", { email, password, email_confirm: true });
    }

    console.log("\nReady. Next:\n" +
      "  npm run dev          opens the app on this computer\n" +
      "  npm run build        makes app/dist, for any static host (see the README)\n" +
      "  npm run connector    connects your Claude subscription\n" +
      "  npm run claude-key   or an API key, to talk inside the app");
  },

  connector() {
    const own = read(HOSTED);
    if (!own.MCP_SECRET) stop("Run `npm run setup` first. (Claude can only reach a hosted copy, not one on this computer.)");
    console.log(`\nIn Claude: Settings, Connectors, Add custom connector. Name it "Momo OS" and paste this address:\n\n` +
      `  https://${projectRef()}.supabase.co/functions/v1/mcp/${own.MCP_SECRET}\n\n` +
      "The address is the key to your data, so treat it like a password.\n" +
      "Then make a Claude project called Momo OS, paste prompts/project-instructions.md as its instructions\n" +
      "and add the files in prompts/sessions as its knowledge.");
  },

  async "claude-key"() {
    const hosted = existsSync(HOSTED);
    console.log("Create a key at https://platform.claude.com, then paste it here. It goes to your own server and is not shown.");
    const key = await ask("API key: ", { hidden: true });
    if (!key.startsWith("sk-ant-")) stop("That doesn't look like an Anthropic API key (they start with sk-ant-).");
    const file = hosted ? HOSTED : LOCAL;
    write(file, { ...read(file), ANTHROPIC_API_KEY: key });
    if (hosted) show(["secrets", "set", "--env-file", HOSTED]);
    console.log(hosted ? "\nSaved. Open the app and tap Talk to Momo." : "\nSaved. Restart the functions with `supabase stop && supabase start`.");
  },
};

const task = tasks[process.argv[2] ?? "hosted"];
if (!task) stop(`Use one of: ${Object.keys(tasks).join(", ")}`);
try {
  await task();
} catch (err) {
  stop(err.code === "ENOENT" ? "The Supabase command line isn't installed: https://supabase.com/docs/guides/local-development/cli/getting-started" : `Stopped: ${err.message}`);
}
