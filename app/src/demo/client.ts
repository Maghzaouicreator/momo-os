// A stand-in for supabase-js that talks to a Postgres running in this page.
//
// The public demo has no server. PGlite runs the real migrations in the visitor's browser, and
// this file answers the calls the app makes: table queries, database functions and nothing else.
// The app's own code doesn't know: vite.config.ts swaps this in for lib/supabase.ts.
//
// Only the query methods the app uses are here. An unknown one is a type error, not a wrong answer.

import type { PGlite } from "@electric-sql/pglite";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null };

const name = (s: string) => `"${s.replaceAll('"', '""')}"`;

class Query implements PromiseLike<Result> {
  private action: "select" | "insert" | "update" | "delete" = "select";
  private columns = "*";
  private returning = true;
  private values: Row = {};
  private where: string[] = [];
  private sort: string[] = [];
  private cap: number | null = null;
  private one: "no" | "maybe" | "yes" = "no";
  private params: unknown[] = [];
  private db: Db;
  private table: string;

  constructor(db: Db, table: string) {
    this.db = db;
    this.table = table;
  }

  select(columns = "*") {
    this.columns = columns === "*" ? "*" : columns.split(",").map((c) => name(c.trim())).join(", ");
    this.returning = true;
    return this;
  }
  private write(action: "insert" | "update" | "delete", values: Row = {}) {
    this.action = action;
    this.values = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
    this.returning = false;
    return this;
  }
  insert(values: Row) { return this.write("insert", values); }
  update(values: Row) { return this.write("update", values); }
  delete() { return this.write("delete"); }

  private param(v: unknown) { this.params.push(v); return `$${this.params.length}`; }
  private compare(column: string, op: string, v: unknown) {
    this.where.push(`${name(column)} ${op} ${this.param(v)}`);
    return this;
  }
  eq(c: string, v: unknown) { return this.compare(c, "=", v); }
  neq(c: string, v: unknown) { return this.compare(c, "<>", v); }
  gt(c: string, v: unknown) { return this.compare(c, ">", v); }
  gte(c: string, v: unknown) { return this.compare(c, ">=", v); }
  lt(c: string, v: unknown) { return this.compare(c, "<", v); }
  contains(c: string, v: unknown[]) { return this.compare(c, "@>", v); }
  is(c: string, v: null) { this.where.push(`${name(c)} is ${v}`); return this; }
  in(c: string, list: unknown[]) {
    this.where.push(list.length ? `${name(c)} in (${list.map((v) => this.param(v)).join(", ")})` : "false");
    return this;
  }
  not(c: string, _op: "in", list: string) {
    this.where.push(`${name(c)} not in (${listed(list).map((v) => this.param(v)).join(", ")})`);
    return this;
  }
  /** PostgREST's "a.eq.1,b.gte.2,c.in.(x,y)". */
  or(filter: string) {
    const ops: Record<string, string> = { eq: "=", neq: "<>", gte: ">=", lt: "<" };
    const parts = filter.match(/[^,(]+(\([^)]*\))?/g)!.map((f) => {
      const [, column, op, value] = f.match(/^(\w+)\.(\w+)\.(.*)$/)!;
      return op === "in"
        ? `${name(column)} in (${listed(value).map((v) => this.param(v)).join(", ")})`
        : `${name(column)} ${ops[op]} ${this.param(value)}`;
    });
    this.where.push(`(${parts.join(" or ")})`);
    return this;
  }
  order(c: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    const down = o.ascending === false;
    this.sort.push(`${name(c)} ${down ? "desc" : "asc"} nulls ${o.nullsFirst ?? down ? "first" : "last"}`);
    return this;
  }
  limit(n: number) { this.cap = n; return this; }
  single() { this.one = "yes"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  private sql(): string {
    const table = `public.${name(this.table)}`;
    const keys = Object.keys(this.values).map(name);
    // The row goes in as JSON and Postgres gives each value its column's type, as PostgREST does.
    const row = () => `json_populate_record(null::${table}, ${this.param(JSON.stringify(this.values))}::json)`;
    const where = () => (this.where.length ? ` where ${this.where.join(" and ")}` : "");
    const back = ` returning ${this.columns}`;
    if (this.action === "insert") return `insert into ${table} (${keys}) select ${keys} from ${row()}${back}`;
    if (this.action === "update") return `update ${table} set (${keys}) = (select ${keys} from ${row()})${where()}${back}`;
    if (this.action === "delete") return `delete from ${table}${where()}${back}`;
    return `select ${this.columns} from ${table}${where()}` +
      (this.sort.length ? ` order by ${this.sort.join(", ")}` : "") + (this.cap == null ? "" : ` limit ${this.cap}`);
  }

  async run(): Promise<Result> {
    const res = await this.db.rows(this.sql(), this.params);
    if (res.error) return res;
    const rows = res.data as Row[];
    if (!this.returning) return { data: null, error: null };
    if (this.one === "no") return { data: rows, error: null };
    if (rows.length === 1 || (this.one === "maybe" && !rows.length)) return { data: rows[0] ?? null, error: null };
    return { data: null, error: { message: `Expected one row, got ${rows.length}`, code: "PGRST116" } };
  }
  then<A = Result, B = never>(ok?: ((r: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(ok, bad);
  }
}

const listed = (s: string) => s.replace(/^\(|\)$/g, "").split(",");

class Db {
  private ready: Promise<PGlite>;

  constructor(ready: Promise<PGlite>) {
    this.ready = ready;
  }

  /** Rows exactly as PostgREST would send them: Postgres writes the JSON. */
  async rows(sql: string, params: unknown[]): Promise<Result> {
    const db = await this.ready;
    try {
      const { rows } = await db.query<{ j: unknown }>(`with q as (${sql}) select to_json(q) as j from q`, params);
      return { data: rows.map((r) => r.j), error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message, code: (e as { code?: string }).code } };
    }
  }

  async call(fn: string, args: Row = {}): Promise<Result> {
    const db = await this.ready;
    const given = Object.keys(args).filter((k) => args[k] !== undefined);
    // Find the version of the function that takes these arguments, and their types.
    const { rows } = await db.query<{ types: string[]; names: string[]; many: boolean }>(
      `select proargnames as names, proretset as many,
         array(select format_type(t, null) from unnest(proargtypes) with ordinality u(t, i) order by i) as types
       from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace
         and coalesce(proargnames, '{}') @> $2 and pronargs - pronargdefaults <= cardinality($2) limit 1`, [fn, given]);
    if (!rows[0]) return { data: null, error: { message: `No function ${fn}(${given.join(", ")})` } };
    const typeOf = (k: string) => rows[0].types[rows[0].names.indexOf(k)];
    const call = given.length
      ? `select public.${name(fn)}(${given.map((k) => `${name(k)} => a.${name(k)}`).join(", ")}) as v
         from json_to_record($1::json) as a(${given.map((k) => `${name(k)} ${typeOf(k)}`).join(", ")})`
      : `select public.${name(fn)}() as v`;
    const res = await this.rows(call, given.length ? [JSON.stringify(args)] : []);
    if (res.error) return res;
    const values = (res.data as { v: unknown }[]).map((r) => r.v);
    return { data: rows[0].many ? values : values[0] ?? null, error: null };
  }
}

export function clientFor(ready: Promise<PGlite>) {
  const db = new Db(ready);
  return {
    from: (table: string) => new Query(db, table),
    rpc: (fn: string, args?: Row) => db.call(fn, args),
  };
}

/** Supabase's surroundings, the real migrations, then Maya. From here on, the app's own limited role. */
export async function build(db: PGlite, sql: { platform: string; migrations: string[]; seed: string }) {
  await db.exec(sql.platform);
  for (const m of sql.migrations) await db.exec(m.replace(/create extension if not exists pg_(net|cron)[^;]*;/g, ""));
  // A pg_dump-style reset isn't needed: this database lives exactly as long as the page.
  await db.exec("set search_path = public, extensions");
  await db.exec(sql.seed);
  await db.exec("set timezone = 'UTC'; set request.role = 'authenticated'; set role authenticated");
}
