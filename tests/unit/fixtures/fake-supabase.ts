/**
 * A tiny in-memory stand-in for the Supabase client, for testing server actions.
 * Tables are arrays of rows; the query builder supports the filters these actions use (eq, is, in, gt, lt), order,
 * limit, single/maybeSingle, insert, update and delete, and counts. Each statement runs in one step, the way a
 * single SQL statement is atomic, so two concurrent callers can't both pass a guarded update.
 * Every write is recorded in `writes`, so a test can check what reached the database.
 */
type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;
export type RpcHandler = (args: Record<string, unknown>, db: FakeDb) => { data?: unknown; error?: { message: string } | null } | Promise<{ data?: unknown; error?: { message: string } | null }>;

export class FakeDb {
  tables: Record<string, Row[]> = {};
  writes: { table: string; op: string; value: unknown }[] = [];
  rpcs: Record<string, RpcHandler> = {};
  rpcCalls: { name: string; args: Record<string, unknown> }[] = [];

  table(name: string) {
    return (this.tables[name] ??= []);
  }

  client() {
    return {
      from: (t: string) => new Query(this, t),
      rpc: async (name: string, args: Record<string, unknown> = {}) => {
        this.rpcCalls.push({ name, args });
        const h = this.rpcs[name];
        if (!h) return { data: null, error: { message: `no rpc ${name}` } };
        const r = await h(args, this);
        return { data: r.data ?? null, error: r.error ?? null };
      },
    };
  }
}

const cmp = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

class Query implements PromiseLike<{ data: unknown; error: { message: string } | null; count: number | null }> {
  private filters: Filter[] = [];
  private op: "select" | "insert" | "update" | "delete" = "select";
  private value: unknown;
  private returning = false;
  private head = false;
  private counting = false;
  private orders: [string, boolean][] = [];
  private max = Infinity;
  private one: "single" | "maybe" | null = null;

  constructor(private db: FakeDb, private t: string) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") {
      this.counting = !!opts?.count;
      this.head = !!opts?.head;
    } else this.returning = true;
    return this;
  }
  insert(v: Row | Row[]) { this.op = "insert"; this.value = v; return this; }
  update(v: Row) { this.op = "update"; this.value = v; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
  is(c: string, v: null) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  not(c: string, _op: "is", v: null) { this.filters.push((r) => (r[c] ?? null) !== v); return this; }
  /** PostgREST or=(…): "col.op.value,col.op.value" with eq / is / lt / gt */
  or(expr: string) {
    const parts = expr.split(",").map((p) => {
      const [c, op, ...rest] = p.split(".");
      const v = rest.join(".");
      return (r: Row) => (op === "is" ? (v === "null" ? r[c] == null : String(r[c]) === v) : op === "eq" ? String(r[c]) === v : op === "lt" ? r[c] != null && String(r[c]) < v : op === "gt" ? r[c] != null && String(r[c]) > v : false);
    });
    this.filters.push((r) => parts.some((f) => f(r)));
    return this;
  }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  gt(c: string, v: string | number) { this.filters.push((r) => String(r[c]) > String(v)); return this; }
  lt(c: string, v: string | number) { this.filters.push((r) => String(r[c]) < String(v)); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending !== false]); return this; }
  limit(n: number) { this.max = n; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  private run() {
    const rows = this.db.table(this.t);
    const match = (r: Row) => this.filters.every((f) => f(r));
    let out: Row[] = [];
    if (this.op === "insert") {
      const list = (Array.isArray(this.value) ? this.value : [this.value]) as Row[];
      const made = list.map((r) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...r }));
      rows.push(...made);
      this.db.writes.push({ table: this.t, op: "insert", value: list });
      out = made;
    } else if (this.op === "update") {
      out = rows.filter(match);
      for (const r of out) Object.assign(r, this.value);
      this.db.writes.push({ table: this.t, op: "update", value: this.value });
    } else if (this.op === "delete") {
      out = rows.filter(match);
      this.db.tables[this.t] = rows.filter((r) => !match(r));
      this.db.writes.push({ table: this.t, op: "delete", value: null });
    } else {
      out = rows.filter(match);
      for (const [c, asc] of [...this.orders].reverse()) out = [...out].sort((a, b) => cmp(a[c], b[c]) * (asc ? 1 : -1));
      out = out.slice(0, this.max);
    }
    const count = this.counting ? out.length : null;
    let data: unknown = this.op === "select" ? (this.head ? null : out.map((r) => ({ ...r }))) : this.returning ? out.map((r) => ({ ...r })) : null;
    if (this.one) {
      const list = (data as Row[] | null) ?? [];
      if (this.one === "single" && list.length !== 1) return { data: null, error: { message: "not exactly one row" }, count };
      data = list[0] ?? null;
    }
    return { data, error: null, count };
  }

  then<A, B>(ok?: ((v: { data: unknown; error: { message: string } | null; count: number | null }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
}
