import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const demo = (file: string) => fileURLToPath(new URL(`./src/demo/${file}.ts`, import.meta.url));

/**
 * The demo's empty Postgres is a 6 MB file that hosts don't compress because of its type.
 * This ships it already compressed (2 MB); src/demo/supabase.ts unpacks it.
 */
function smallDatabase(): Plugin {
  const ID = "virtual:pglite-data";
  let building = false;
  return {
    name: "small-database",
    configResolved(config) { building = config.command === "build"; },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load(id) {
      if (id !== `\0${ID}`) return null;
      if (!building) return "export default null";
      const data = readFileSync(fileURLToPath(new URL("./node_modules/@electric-sql/pglite/dist/pglite.data", import.meta.url)));
      const file = this.emitFile({ type: "asset", name: "pglite-data.bin", source: gzipSync(data, { level: 9 }) });
      return `export default import.meta.ROLLUP_FILE_URL_${file}`;
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === "demo" ? [smallDatabase()] : [])],
  server: { port: 5173, fs: { allow: [".."] } },
  // The public demo is this same app with its two doors to the outside swapped: the server for a
  // database in the page, and Claude for recorded conversations.
  resolve: mode === "demo"
    ? { alias: [
      { find: /^\.{1,2}\/(lib\/)?supabase$/, replacement: demo("supabase") },
      { find: /^\.{1,2}\/lib\/chat$/, replacement: demo("chat") },
    ] }
    : {},
  optimizeDeps: { exclude: ["@electric-sql/pglite", "@electric-sql/pglite-pgvector"] },
}));
