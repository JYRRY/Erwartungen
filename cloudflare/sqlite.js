// الجزء المستخدم من لغة sdk/db: قالب sql`...` وتعريف الجداول. يستخدمه Cloudflare والاختبارات المحلية.

class Sql {
  constructor(strings, values) { this.strings = strings; this.values = values; }
}
export const sql = (strings, ...values) => new Sql(strings, values);

/** sql`... ${v} ...` ← { text: "... ? ...", params: [v] } */
export function compile({ strings, values }) {
  const params = values.map((v) => {
    if (v === undefined) throw new TypeError(`undefined parameter in: ${strings.join('?')}`);
    return typeof v === 'boolean' ? Number(v) : v;
  });
  return { text: strings.join('?'), params };
}

class Column {
  constructor(name, type) { this.name = name; this.ddl = `${name} ${type}`; }
  #add(s) { this.ddl += s; return this; }
  primaryKey(o) { return this.#add(` PRIMARY KEY${o?.autoIncrement ? ' AUTOINCREMENT' : ''}`); }
  notNull() { return this.#add(' NOT NULL'); }
  unique() { return this.#add(' UNIQUE'); }
  default(v) {
    return this.#add(` DEFAULT ${v instanceof Sql ? v.strings.join('') : typeof v === 'string' ? `'${v}'` : v}`);
  }
}
export const integer = (name) => new Column(name, 'INTEGER');
export const text = (name) => new Column(name, 'TEXT');

const indexOf = (kind) => (name) => ({
  on: (...cols) => (table) => `CREATE ${kind} IF NOT EXISTS ${name} ON ${table} (${cols.map((c) => c.name).join(', ')})`,
});
export const index = indexOf('INDEX');
export const unique = indexOf('UNIQUE INDEX');

/** ddl: أوامر الإنشاء، ويمكن تكرارها بأمان. */
export const table = (name, columns, extras) => ({
  name,
  columns: Object.values(columns).map((c) => ({ name: c.name, ddl: c.ddl })),
  ddl: [
    `CREATE TABLE IF NOT EXISTS ${name} (${Object.values(columns).map((c) => c.ddl).join(', ')})`,
    ...Object.values(extras?.(columns) ?? {}).map((f) => f(name)),
  ],
});
